import map from './introMap.json';

export interface IntroText {
  /** Names of the places passed on the way, in the order of STOPS. */
  stops: string[];
  unit: string;
  /** BCP 47 tag for the digits. */
  digits: string;
}

/** Share of the route at which each named place lies. */
const STOPS = [0, 0.3, 0.664, 0.8, 1];
const ROUTE_KM = 5.86;
const NEAR = 12;
const FAR = 1500;
const INK = '#0a1114';
const TEAL = '47, 224, 194';
const GOLD = '255, 198, 92';
const DISPLAY = "Anek, Bahnschrift, 'Nirmala UI', 'Noto Sans Bengali', system-ui, sans-serif";
/** Seconds the opening takes to come down from the whole city to the car. */
const DIVE = 3.6;
/** Metres of map the opening shows from side to side. */
const OVERVIEW = 6000;

interface Shape { points: number[]; x: number; z: number; reach: number }
interface Block extends Shape { height: number; seed: number }
/** Another vehicle out in the city, seen only by its lights. */
interface Mover { points: number[]; walked: number[]; offset: number; speed: number; away: boolean }

const shape = (points: number[]): Shape => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    minX = Math.min(minX, points[i]);
    maxX = Math.max(maxX, points[i]);
    minZ = Math.min(minZ, points[i + 1]);
    maxZ = Math.max(maxZ, points[i + 1]);
  }
  return { points, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, reach: Math.hypot(maxX - minX, maxZ - minZ) / 2 };
};
/** Distance from the start of a line to each of its points. */
const measure = (points: number[]) => {
  const walked = [0];
  for (let i = 2; i < points.length; i += 2) {
    walked.push(walked[walked.length - 1] + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  }
  return walked;
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

/**
 * The loading screen: a night flight over the real roads of Jashore, from the airport to Doratana. How far the car
 * has got is how far loading has got. Plain canvas 2D, so it can run in a worker while the main thread builds the city.
 */
export class IntroFlight {
  private readonly major = map.major.map(shape);
  private readonly minor = map.minor.map(shape);
  private readonly water = map.water.map(shape);
  private readonly blocks: Block[] = map.blocks.map(([height, ...points], i) => {
    // One winding for every outline, so walls facing away can be skipped
    let area = 0;
    for (let k = 0; k < points.length; k += 2) {
      const n = (k + 2) % points.length;
      area += points[k] * points[n + 1] - points[n] * points[k + 1];
    }
    const ordered = area > 0 ? points : points.reduceRight<number[]>((list, _, k) => (k % 2 ? list : [...list, points[k], points[k + 1]]), []);
    return { ...shape(ordered), height, seed: (i * 2654435761) >>> 0 };
  });
  private readonly movers: Mover[] = Array.from({ length: 150 }, (_, i) => {
    const seed = (i * 2654435761) >>> 0;
    const points = map.major[seed % map.major.length];
    return { points, walked: measure(points), offset: seed % 5000, speed: 13 + seed % 11, away: i % 2 === 0 };
  });
  private readonly route: number[] = map.route;
  private readonly walked = measure(map.route);
  private readonly length: number;

  private width = 1;
  private height = 1;
  private density = 1;
  private goal = 0;
  private share = 0;
  private speed = 0;
  private done = false;
  private time = 0;
  private heading = 0;
  private started = false;
  /** Wording waits for its typeface. */
  lettering = true;

  // Camera
  private camX = 0;
  private camZ = 0;
  private camY = 100;
  private fx = 0;
  private fz = -1;
  private sin = 0;
  private cos = 1;
  private focal = 1;
  private midY = 0;
  /** 0 while the whole city is in view, 1 once behind the car. */
  private dive = 0;
  private near = 60;
  private far = FAR;
  // Last projected point
  private sx = 0;
  private sy = 0;
  private depth = 0;

  constructor(
    private readonly ctx: CanvasRenderingContext2D, private readonly text: IntroText, private readonly calm: boolean,
  ) {
    this.length = this.walked[this.walked.length - 1];
  }

  resize(width: number, height: number, density: number): void {
    this.width = width;
    this.height = height;
    this.density = density;
  }

  progress(value: number): void {
    this.goal = Math.max(this.goal, value);
    if (value >= 1) this.done = true;
  }

  get arrived(): boolean {
    return this.done && this.share >= 0.999;
  }

  private along(share: number): { x: number; z: number; index: number } {
    const target = clamp(share) * this.length;
    let i = 1;
    while (i < this.walked.length - 1 && this.walked[i] < target) i++;
    const t = clamp((target - this.walked[i - 1]) / (this.walked[i] - this.walked[i - 1] || 1));
    const k = i * 2;
    return {
      x: this.route[k - 2] + (this.route[k] - this.route[k - 2]) * t,
      z: this.route[k - 1] + (this.route[k + 1] - this.route[k - 1]) * t, index: i,
    };
  }

  private toView(x: number, y: number, z: number): [number, number, number] {
    const dx = x - this.camX;
    const dz = z - this.camZ;
    const ahead = dx * this.fx + dz * this.fz;
    const rise = y - this.camY;
    return [-dx * this.fz + dz * this.fx, ahead * this.sin + rise * this.cos, ahead * this.cos - rise * this.sin];
  }

  private spot(x: number, y: number, z: number): boolean {
    const [right, up, depth] = this.toView(x, y, z);
    this.depth = depth;
    if (depth < NEAR) return false;
    this.sx = this.width / 2 + right / depth * this.focal;
    this.sy = this.midY - up / depth * this.focal;
    return true;
  }

  private visible(s: Shape, range = this.far): boolean {
    if (this.calm) return true;
    const dx = s.x - this.camX;
    const dz = s.z - this.camZ;
    const ahead = dx * this.fx + dz * this.fz;
    const across = Math.abs(-dx * this.fz + dz * this.fx);
    return ahead > -s.reach && ahead < range + s.reach && across < s.reach + 140 + Math.max(0, ahead) * (this.width / 2 / this.focal) * 1.1;
  }

  /** Strokes ground lines `metres` wide, in bands of distance so that width and brightness fall away together. */
  private lines(list: Shape[], metres: number, color: string, strength: number, least = 0.6): void {
    const bands = 7;
    const paths = Array.from({ length: bands }, () => new Path2D());
    const used = new Array<number>(bands).fill(0);
    for (const item of list) {
      if (!this.visible(item)) continue;
      const p = item.points;
      let a = this.toView(p[0], 0, p[1]);
      for (let i = 2; i < p.length; i += 2) {
        const b = this.toView(p[i], 0, p[i + 1]);
        const from = a;
        a = b;
        if (from[2] < NEAR && b[2] < NEAR) continue;
        // Cut the part behind the lens
        const cut = (inside: number[], outside: number[]) => {
          const t = (inside[2] - NEAR) / (inside[2] - outside[2]);
          return [inside[0] + (outside[0] - inside[0]) * t, inside[1] + (outside[1] - inside[1]) * t, NEAR];
        };
        const s = from[2] < NEAR ? cut(b, from) : from;
        const e = b[2] < NEAR ? cut(from, b) : b;
        const middle = (s[2] + e[2]) / 2;
        const band = this.calm ? 0 : Math.floor(clamp(Math.log2(middle / this.near) / Math.log2(this.far / this.near)) * (bands - 1) + 0.5);
        used[band]++;
        paths[band].moveTo(this.width / 2 + s[0] / s[2] * this.focal, this.midY - s[1] / s[2] * this.focal);
        paths[band].lineTo(this.width / 2 + e[0] / e[2] * this.focal, this.midY - e[1] / e[2] * this.focal);
      }
    }
    const { ctx } = this;
    for (let band = bands - 1; band >= 0; band--) {
      if (!used[band]) continue;
      const middle = this.calm ? this.camY : this.near * (this.far / this.near) ** (band / (bands - 1));
      ctx.lineWidth = Math.max(least, metres / middle * this.focal);
      ctx.strokeStyle = `rgba(${color}, ${strength * (this.calm ? 1 : 1 - 0.86 * (band / (bands - 1)))})`;
      ctx.stroke(paths[band]);
    }
  }

  /** Fills roads of true width, so they narrow smoothly towards the horizon. One path, so crossings do not add up. */
  private ribbon(roads: number[][], metres: number, color: string | CanvasGradient, least: number): void {
    this.ctx.beginPath();
    for (const points of roads) this.trace(points, metres, least);
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  private trace(points: number[], metres: number, least: number): void {
    const { ctx } = this;
    let last: [number, number, number] | null = null;
    let previous = this.toView(points[0], 0, points[1]);
    for (let i = 0; i < points.length; i += 2) {
      let view = this.toView(points[i], 0, points[i + 1]);
      const actual = view;
      if (i) {
        const behind = view[2] < NEAR;
        if (behind !== previous[2] < NEAR) {
          const t = (NEAR - previous[2]) / (view[2] - previous[2]);
          const edge: [number, number, number] = [previous[0] + (view[0] - previous[0]) * t, previous[1] + (view[1] - previous[1]) * t, NEAR];
          if (behind) view = edge;
          else last = this.flatten(edge, metres, least);
        } else if (behind) {
          previous = actual;
          continue;
        }
      } else if (view[2] < NEAR) continue;
      const next = this.flatten(view, metres, least);
      ctx.moveTo(next[0] + next[2], next[1]);
      ctx.arc(next[0], next[1], next[2], 0, Math.PI * 2);
      if (last) {
        const length = Math.hypot(next[0] - last[0], next[1] - last[1]) || 1;
        const nx = -(next[1] - last[1]) / length;
        const ny = (next[0] - last[0]) / length;
        // Same winding as the arcs, so overlaps merge instead of cutting holes
        ctx.moveTo(last[0] - nx * last[2], last[1] - ny * last[2]);
        ctx.lineTo(next[0] - nx * next[2], next[1] - ny * next[2]);
        ctx.lineTo(next[0] + nx * next[2], next[1] + ny * next[2]);
        ctx.lineTo(last[0] + nx * last[2], last[1] + ny * last[2]);
        ctx.closePath();
      }
      last = actual[2] < NEAR ? null : next;
      previous = actual;
    }
  }

  /** Screen position and half width of a road point. */
  private flatten([right, up, depth]: [number, number, number], metres: number, least: number): [number, number, number] {
    return [this.width / 2 + right / depth * this.focal, this.midY - up / depth * this.focal, Math.max(least, metres / depth * this.focal) / 2];
  }

  private face(points: number[], y: number): boolean {
    const { ctx } = this;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) {
      if (!this.spot(points[i], y, points[i + 1])) return false;
      if (i) ctx.lineTo(this.sx, this.sy);
      else ctx.moveTo(this.sx, this.sy);
    }
    ctx.closePath();
    return true;
  }

  private building(block: Block, distance: number, carDistance: number): void {
    const { ctx } = this;
    const { points, seed } = block;
    // Buildings come up out of the ground as the car approaches
    const height = block.height * smooth((820 - distance) / 330) * smooth((this.dive - 0.72) / 0.28);
    if (height < 0.3) return;
    const haze = clamp(1 - distance / 900);
    // Anything between the lens and the car stays see-through
    const solid = smooth((distance - carDistance + 30) / 90) * 0.82 + 0.1;
    for (let i = 0; i < points.length; i += 2) {
      const n = (i + 2) % points.length;
      const ax = points[i];
      const az = points[i + 1];
      const bx = points[n];
      const bz = points[n + 1];
      if ((bz - az) * (this.camX - ax) - (bx - ax) * (this.camZ - az) <= 0) continue;
      if (!this.spot(ax, 0, az)) return;
      const x0 = this.sx;
      const y0 = this.sy;
      if (!this.spot(bx, 0, bz)) return;
      const x1 = this.sx;
      const y1 = this.sy;
      if (!this.spot(bx, height, bz)) return;
      const x2 = this.sx;
      const y2 = this.sy;
      if (!this.spot(ax, height, az)) return;
      const x3 = this.sx;
      const y3 = this.sy;
      const light = 0.5 + 0.5 * Math.abs(bx - ax) / (Math.hypot(bx - ax, bz - az) || 1);
      const wall = `rgba(${13 + 15 * light}, ${34 + 28 * light}, ${44 + 30 * light}, ${solid})`;
      if (distance < 330) {
        // Street light climbs the lower floors
        const shade = ctx.createLinearGradient(0, Math.min(y2, y3), 0, Math.max(y0, y1));
        shade.addColorStop(0.35, wall);
        shade.addColorStop(1, `rgba(${72 + 26 * light}, ${62 + 20 * light}, ${46 + 14 * light}, ${solid})`);
        ctx.fillStyle = shade;
      } else ctx.fillStyle = wall;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.closePath();
      ctx.fill();
      // Rows of lit windows on the closer walls
      if (distance < 430 && (seed >> (i & 15)) % 5 > 1 && Math.abs(x1 - x0) > 7) {
        ctx.strokeStyle = `rgba(${GOLD}, ${0.62 * haze * solid})`;
        ctx.lineWidth = Math.max(0.7, 1.3 / distance * this.focal);
        const gap = 3.2 / distance * this.focal;
        ctx.setLineDash([gap * 0.5, gap * (0.7 + (seed % 3) * 0.5)]);
        ctx.lineDashOffset = seed % 7;
        const floors = Math.floor(height / 3.4);
        ctx.beginPath();
        for (let floor = 0; floor < floors; floor++) {
          const t = (floor + 0.55) * 3.4 / height;
          ctx.moveTo(x0 + (x3 - x0) * t, y0 + (y3 - y0) * t);
          ctx.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (!this.face(points, height)) return;
    ctx.fillStyle = `rgba(22, 52, 62, ${solid})`;
    ctx.fill();
    if (distance > 620) return;
    ctx.strokeStyle = `rgba(${TEAL}, ${0.5 * haze * (0.35 + solid * 0.65)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private car(x: number, z: number): void {
    const { ctx } = this;
    const fx = Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    // From high up the car is drawn larger than life so it can be found on the map
    const size = this.calm ? 9 : 1.15 + 11 * (1 - this.dive) ** 2;
    const at = (along: number, side: number): [number, number] => [x + (fx * along - fz * side) * size, z + (fz * along + fx * side) * size];
    const box = (list: [number, number][]) => list.flatMap(([a, s]) => at(a, s));

    // Headlights on the road
    const beam = box([[8, -3], [95, -26], [108, 0], [95, 26], [8, 3]]);
    if (this.face(beam, 0)) {
      this.spot(...ground(at(8, 0)));
      const nearX = this.sx;
      const nearY = this.sy;
      this.spot(...ground(at(100, 0)));
      const glow = ctx.createLinearGradient(nearX, nearY, this.sx, this.sy);
      glow.addColorStop(0, 'rgba(255, 240, 205, 0.6)');
      glow.addColorStop(1, 'rgba(255, 240, 205, 0)');
      this.face(beam, 0);
      ctx.fillStyle = glow;
      ctx.fill();
    }
    const body = box([[9.6, -2.2], [10.2, 0], [9.6, 2.2], [8, 3.6], [2, 3.9], [-7, 4], [-9, 3.2], [-9, -3.2], [-7, -4], [2, -3.9], [8, -3.6]]);
    const glass = box([[4, -2.7], [4.6, 0], [4, 2.7], [-6, 3], [-7, 0], [-6, -3]]);
    const roof = box([[1, -2.4], [1, 2.4], [-4.4, 2.5], [-4.4, -2.5]]);
    for (const [outline, low, high, side, top] of [
      [body, 0.8, 3, '#9a6a10', '#ffc65c'], [glass, 3, 4.8, '#0e1b20', '#16282e'], [roof, 4.8, 5.3, '#c08a22', '#ffd277'],
    ] as const) {
      for (let y = low; y < high; y += 0.6) {
        if (!this.face(outline, y * size)) return;
        ctx.fillStyle = side;
        ctx.fill();
      }
      this.face(outline, high * size);
      ctx.fillStyle = top;
      ctx.fill();
    }
    for (const side of [-3, 3]) {
      const [tx, tz] = at(-9.2, side);
      if (!this.spot(tx, 2.4 * size, tz)) continue;
      const r = 1.1 * size / this.depth * this.focal;
      ctx.fillStyle = 'rgba(255, 74, 52, 0.28)';
      dot(ctx, this.sx, this.sy, r * 2.6);
      ctx.fillStyle = '#ff5a40';
      dot(ctx, this.sx, this.sy, r);
    }
  }

  /** Lights of the evening traffic on the main roads around the route. */
  private traffic(): void {
    const lamps: [Shape[], Shape[]] = [[], []];
    for (const { points, walked, offset, speed, away } of this.movers) {
      const length = walked[walked.length - 1];
      if (length < 60) continue;
      const rolled = (offset + this.time * speed) % (length - 16);
      const at = away ? rolled : length - 16 - rolled;
      let i = 1;
      while (i < walked.length - 1 && walked[i] < at) i++;
      const t = (at - walked[i - 1]) / (walked[i] - walked[i - 1] || 1);
      const dx = (points[i * 2] - points[i * 2 - 2]) / (walked[i] - walked[i - 1] || 1);
      const dz = (points[i * 2 + 1] - points[i * 2 - 1]) / (walked[i] - walked[i - 1] || 1);
      const side = away ? 3 : -3;
      const x = points[i * 2 - 2] + (points[i * 2] - points[i * 2 - 2]) * t + dz * side;
      const z = points[i * 2 - 1] + (points[i * 2 + 1] - points[i * 2 - 1]) * t - dx * side;
      const line = shape([x, z, x + dx * 13, z + dz * 13]);
      // Heading our way shows headlights, the rest tail lights
      const facing = (dx * this.fx + dz * this.fz) * (away ? 1 : -1) < 0;
      lamps[facing ? 0 : 1].push(line);
    }
    this.lines(lamps[0], 3, '255, 238, 206', 1, 1.6);
    this.lines(lamps[1], 3, '255, 92, 70', 1, 1.6);
  }

  private pins(): void {
    const { ctx } = this;
    ctx.textAlign = 'center';
    STOPS.forEach((share, i) => {
      const { x, z } = this.along(share);
      if (!this.spot(x, 0, z)) return;
      const range = this.depth;
      const alpha = this.calm ? 0.9 : smooth((range - 120) / 120) * smooth((this.far * 1.13 - range) / (this.far / 3));
      if (alpha < 0.02) return;
      const baseX = this.sx;
      const baseY = this.sy;
      this.spot(x, this.calm ? 0 : 46, z);
      const y = (this.calm ? baseY - 24 : Math.min(this.sy, baseY - 24)) - (i === STOPS.length - 1 ? 30 * (1 - this.dive) : 0);
      // Keep the headline corner clear
      if (this.dive > 0.5 && y < 175 && baseX < Math.min(520, this.width * 0.72)) return;
      const last = i === STOPS.length - 1;
      const color = last ? GOLD : TEAL;
      const px = clamp(5200 / Math.max(1, range), 15, 21);
      ctx.strokeStyle = `rgba(${color}, ${alpha * 0.8})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(baseX, y);
      ctx.stroke();
      ctx.fillStyle = `rgba(${color}, ${alpha})`;
      dot(ctx, baseX, y, 4);
      ctx.font = `600 ${px}px ${DISPLAY}`;
      ctx.fillStyle = `rgba(241, 245, 243, ${alpha})`;
      const half = ctx.measureText(this.text.stops[i]).width / 2 + 10;
      if (this.lettering) ctx.fillText(this.text.stops[i], clamp(baseX, half, Math.max(half, this.width - half)), y - 11);
    });
  }

  /** Kilometres left, and the trip as one bar per stretch between two places. */
  private journey(): void {
    const { ctx, width, height } = this;
    const small = width < 700;
    const margin = small ? 20 : Math.min(58, Math.max(20, width * 0.04));
    const y = height - (small ? 46 : 58);
    const span = width - margin * 2;
    const gap = small ? 5 : 7;
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    for (let i = 1; i < STOPS.length; i++) {
      const from = margin + span * STOPS[i - 1] + (i > 1 ? gap : 2.5);
      const to = margin + span * STOPS[i] - (i < STOPS.length - 1 ? gap : 2.5);
      const filled = clamp((this.share - STOPS[i - 1]) / (STOPS[i] - STOPS[i - 1]));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.17)';
      ctx.beginPath();
      ctx.moveTo(from, y);
      ctx.lineTo(to, y);
      ctx.stroke();
      if (filled <= 0) continue;
      ctx.strokeStyle = `rgb(${GOLD})`;
      ctx.beginPath();
      ctx.moveTo(from, y);
      ctx.lineTo(from + (to - from) * filled, y);
      ctx.stroke();
    }
    if (!this.lettering) return;
    ctx.font = `500 ${small ? 15 : 17}px ${DISPLAY}`;
    STOPS.forEach((share, i) => {
      const last = i === STOPS.length - 1;
      if (small && i && !last) return;
      ctx.textAlign = i === 0 ? 'left' : last ? 'right' : 'center';
      ctx.fillStyle = this.share >= share - 0.002 ? '#f1f5f3' : 'rgba(214, 226, 223, 0.66)';
      ctx.fillText(this.text.stops[i], margin + span * share, y + 30);
    });

    const left = Math.max(0, ROUTE_KM * (1 - this.share));
    const number = left.toLocaleString(this.text.digits, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const end = width - margin;
    ctx.textAlign = 'right';
    ctx.font = `500 ${small ? 17 : 22}px ${DISPLAY}`;
    const unit = ctx.measureText(this.text.unit).width;
    ctx.fillStyle = 'rgba(214, 226, 223, 0.9)';
    ctx.fillText(this.text.unit, end, y - 28);
    ctx.font = `700 expanded ${small ? 58 : clamp(width * 0.085, 72, 132)}px ${DISPLAY}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(number, end - unit - 10, y - 28);
  }

  frame(dt: number): void {
    dt = Math.min(dt, 0.25);
    this.time += dt;
    // Loading comes in jumps; the car takes them at road speed and keeps rolling a little while it waits
    const room = this.done ? 1 - this.share : Math.min(0.97, this.goal + 0.08) - this.share;
    const wanted = this.done ? Math.max(0.3, room * 3) : clamp(room * 0.7, 0, 0.13);
    this.speed += (Math.min(wanted, this.done ? 0.9 : 0.42) - this.speed) * (1 - Math.exp((this.done ? -6 : -3) * dt));
    this.share = clamp(this.share + this.speed * dt);

    const { ctx, width, height } = this;
    const here = this.along(this.share);
    const ahead = this.along(this.share + 0.016);
    if (this.share < 0.98 || !this.started) {
      const goal = Math.atan2(ahead.x - here.x, -(ahead.z - here.z));
      const turn = Math.atan2(Math.sin(goal - this.heading), Math.cos(goal - this.heading));
      this.heading += this.started ? turn * (1 - Math.exp(-3.2 * dt)) : goal;
      this.started = true;
    }
    let distance = 0;
    if (this.calm) {
      // Reduced motion: the whole trip on a still map
      const box = shape(this.route);
      this.camX = box.x;
      this.camZ = box.z;
      this.fx = 0;
      this.fz = -1;
      this.sin = 1;
      this.cos = 0;
      this.focal = 1000;
      this.camY = this.focal * 5600 / (width * 0.82);
      this.midY = height * 0.46;
    } else {
      // Opens on the whole city from above, then comes down behind the car
      this.dive = smooth(this.time / DIVE);
      const k = this.dive;
      this.focal = Math.max(height * 0.95, width * 0.62);
      const box = shape(this.route);
      const turn = Math.atan2(Math.sin(this.heading), Math.cos(this.heading)) * k + Math.sin(this.time * 0.35) * 0.16 * k;
      this.fx = Math.sin(turn);
      this.fz = -Math.cos(turn);
      const arrival = smooth((this.share - 0.955) / 0.045);
      const reach = OVERVIEW * this.focal / (width * 0.86) * (230 / (OVERVIEW * this.focal / (width * 0.86))) ** k * (1 - 0.34 * arrival);
      const lift = mix(1.5, 0.54, k) - 0.1 * arrival;
      const pitch = lift - 0.1 * k;
      distance = Math.cos(lift) * reach;
      this.sin = Math.sin(pitch);
      this.cos = Math.cos(pitch);
      this.camX = mix(box.x, here.x, Math.min(1, k * 1.25)) - this.fx * distance;
      this.camZ = mix(box.z, here.z, Math.min(1, k * 1.25)) - this.fz * distance;
      this.camY = Math.sin(lift) * reach;
      this.near = Math.max(60, reach * 0.6);
      this.far = Math.max(FAR, reach * 1.9);
      this.midY = height * (width < 700 ? 0.42 : 0.44);
    }

    ctx.setTransform(this.density, 0, 0, this.density, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, width, height);
    const horizon = this.midY - this.sin / this.cos * this.focal;
    if (!this.calm) {
      const sky = ctx.createLinearGradient(0, horizon - height * 0.3, 0, horizon + height * 0.45);
      sky.addColorStop(0, 'rgba(18, 40, 66, 0)');
      sky.addColorStop(0.4, 'rgba(34, 92, 112, 0.85)');
      sky.addColorStop(1, 'rgba(12, 28, 36, 0)');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
    }

    for (const pond of this.water) {
      if (!this.visible(pond) || !this.face(pond.points, 0)) continue;
      ctx.fillStyle = 'rgba(20, 92, 122, 0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(84, 190, 222, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    this.lines(this.minor, 5, '120, 160, 162', 0.36);
    const main = this.major.filter((road) => this.visible(road)).map((road) => road.points);
    const fade = ctx.createLinearGradient(0, Math.max(0, horizon), 0, height * 0.75);
    fade.addColorStop(0, `rgba(120, 165, 170, ${mix(0.34, 0.12, this.dive)})`);
    fade.addColorStop(1, 'rgba(120, 165, 170, 0.34)');
    this.ribbon(main, 10, fade, 1.4);
    if (!this.calm) this.traffic();
    const travelled = this.route.slice(0, here.index * 2).concat(here.x, here.z);
    const remaining = [here.x, here.z, ...this.route.slice(here.index * 2)];
    this.ribbon([remaining], 6, `rgba(${TEAL}, 0.62)`, 1.4);
    this.ribbon([travelled], 17, `rgba(${GOLD}, 0.18)`, 6);
    this.ribbon([travelled], 7, `rgb(${GOLD})`, 2);
    if (!this.calm) {
      const shown = (this.dive < 0.72 ? [] : this.blocks).filter((b) => this.visible(b, 780)).map((block) => ({
        block, range: (block.x - this.camX) * this.fx + (block.z - this.camZ) * this.fz,
      })).filter((b) => b.range > 25).sort((a, b) => b.range - a.range);
      let parked = false;
      for (const { block, range } of shown) {
        if (!parked && range < distance) {
          parked = true;
          this.car(here.x, here.z);
        }
        this.building(block, range, distance);
      }
      if (!parked) this.car(here.x, here.z);
      // The town centre glows ahead and distance softens towards it
      const goal = this.along(1);
      if (this.spot(goal.x, 30, goal.z) && this.dive > 0.72) {
        const size = height * clamp(400 / this.depth, 0.3, 0.5);
        const glow = ctx.createRadialGradient(this.sx, this.sy, 0, this.sx, this.sy, size);
        glow.addColorStop(0, `rgba(${GOLD}, ${0.3 * smooth((this.dive - 0.72) / 0.28) * (1 - 0.6 * smooth((this.share - 0.85) / 0.15))})`);
        glow.addColorStop(1, `rgba(${GOLD}, 0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(this.sx - size, this.sy - size, size * 2, size * 2);
      }
    } else this.car(here.x, here.z);
    this.pins();

    // Quiet corners for the wording
    const low = ctx.createLinearGradient(0, height * 0.55, 0, height);
    low.addColorStop(0, 'rgba(8, 14, 16, 0)');
    low.addColorStop(0.7, 'rgba(8, 14, 16, 0.88)');
    ctx.fillStyle = low;
    ctx.fillRect(0, height * 0.55, width, height * 0.45);
    this.journey();
  }
}

const ground = ([x, z]: [number, number]): [number, number, number] => [x, 0, z];

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}
