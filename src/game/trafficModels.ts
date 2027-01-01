import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { seatedPerson, type SeatPose } from './people';
import { FINISH, type Finish } from './trafficPaint';

/** Wheels are drawn apart from the bodies, all of one kind in a single call, so they can turn. */
export type WheelKind = 'car' | 'heavy' | 'scooter' | 'moto' | 'cycle';
export interface WheelPlace { kind: WheelKind; x: number; y: number; z: number; radius: number; width: number }
/** A tail lamp or indicator that can light up; `side` is -1 on the left. */
export interface LampPlace { turn: boolean; /** One half of a police light bar. */ beacon?: boolean; side: number; x: number; y: number; z: number; w: number; h: number }
export interface TrafficModel { body: THREE.BufferGeometry; windows?: THREE.BufferGeometry; wheels: WheelPlace[]; lamps: LampPlace[] }
type SitterExtras = Partial<SeatPose> & { woman?: boolean; beard?: boolean };
/** `null` is the colour the vehicle comes in. */
type Tint = THREE.ColorRepresentation | null;

const BLACK = 0x15171a;
const TRIM = 0x24272b;
const GLASS = 0x141d23;
const STEEL = 0x9aa1a6;
const AMBER = 0xff8a1c;
const RED = 0xd01218;
const HEAD = 0xfff4d8;
const PLATE = 0xe9ebe4;
const TYRE = 0x141414;
/** In a cab, where the doors hide the legs. */
const DRIVING: SitterExtras = { legless: true, hands: 0.32 };
const SKIN = [0x8d5a3b, 0x774a30, 0x9d6946];

/** Collects painted shapes for one vehicle. Vehicles face -Z with their wheels on y = 0. */
export class Coachwork {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly panes: THREE.BufferGeometry[] = [];
  readonly wheels: WheelPlace[] = [];
  readonly lamps: LampPlace[] = [];

  add(geometry: THREE.BufferGeometry, tint: Tint, finish: Finish = FINISH.matte): this {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.clearGroups();
    const { count } = flat.getAttribute('position');
    const color = new THREE.Color(tint ?? 0xffffff);
    const colors = new Float32Array(count * 3);
    const kind = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      color.toArray(colors, i * 3);
      kind[i * 2] = finish;
      kind[i * 2 + 1] = tint === null ? 1 : 0;
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    flat.setAttribute('uv', new THREE.BufferAttribute(kind, 2));
    this.parts.push(flat);
    return this;
  }

  box(tint: Tint, finish: Finish, w: number, h: number, d: number, x: number, y: number, z: number, pitch = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z), tint, finish);
  }

  /** A box with its corners rounded off. */
  slab(tint: Tint, finish: Finish, w: number, h: number, d: number, x: number, y: number, z: number, round = 0.03, pitch = 0): this {
    const r = Math.min(round, w * 0.45, h * 0.45, d * 0.45);
    const shape = new THREE.Shape();
    const [a, b] = [w / 2 - r, h / 2 - r];
    shape.moveTo(-a, -b).lineTo(a, -b).lineTo(a, b).lineTo(-a, b).closePath();
    return this.add(toCreasedNormals(new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelSize: r, bevelThickness: r, bevelSegments: 2, curveSegments: 1 })
      .translate(0, 0, -d / 2 + r).rotateX(pitch).translate(x, y, z), 0.9), tint, finish);
  }

  pair(tint: Tint, finish: Finish, w: number, h: number, d: number, x: number, y: number, z: number, pitch = 0): this {
    for (const side of [-1, 1]) this.box(tint, finish, w, h, d, side * x, y, z, pitch);
    return this;
  }

  /** A bent pipe through the given points. */
  tube(tint: Tint, finish: Finish, radius: number, ...points: [number, number, number][]): this {
    const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2);
    return this.add(new THREE.TubeGeometry(path, Math.max(1, (points.length - 1) * (points.length > 2 ? 4 : 1)), radius, 6, false), tint, finish);
  }

  /** A side outline of (z, y) points, extruded across `width`. */
  outline(tint: Tint, finish: Finish, points: [number, number][], width: number, x = 0, bevel = 0.02): this {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    return this.add(toCreasedNormals(new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6,
    }).translate(0, 0, -width / 2 + bevel).rotateY(-Math.PI / 2).translate(x, 0, 0), 0.7), tint, finish);
  }

  wheel(kind: WheelKind, x: number, z: number, radius: number, width: number): this {
    this.wheels.push({ kind, x, y: radius, z, radius, width });
    return this;
  }

  lamp(tint: THREE.ColorRepresentation, w: number, h: number, x: number, y: number, z: number, d = 0.05): this {
    for (const side of [-1, 1]) {
      this.slab(tint, FINISH.lamp, w, h, d, side * x, y, z, 0.02);
      if (tint === AMBER || (tint === RED && z > 0)) this.lamps.push({ turn: tint === AMBER, side, x: side * x, y, z: z + Math.sign(z) * (d / 2 + 0.004), w: w * 0.9, h: h * 0.9 });
    }
    return this;
  }

  /** A pair of headlamps: dark housing with a bright reflector and an indicator inside. */
  headlight(x: number, y: number, z: number, w: number, h: number): this {
    for (const side of [-1, 1]) {
      const yaw = -side * 0.3;
      const at = (geometry: THREE.BufferGeometry, tint: number, finish: Finish) => this.add(geometry.rotateY(yaw).translate(side * x, y, z), tint, finish);
      at(new THREE.BoxGeometry(w, h, 0.1), 0x59636a, FINISH.glass);
      at(new THREE.CylinderGeometry(h * 0.37, h * 0.37, 0.03, 14).rotateX(Math.PI / 2).translate(-side * w * 0.12, 0, -0.045), HEAD, FINISH.lamp);
      at(new THREE.BoxGeometry(w * 0.16, h * 0.8, 0.03).translate(side * w * 0.4, 0, -0.045), AMBER, FINISH.lamp);
    }
    return this;
  }

  /** Someone sitting on a seat at (x, y, z), hands forward by `reach`. */
  sitter(x: number, y: number, z: number, shirt: number, pants: number, skin = 0, reach = 0.42, lean = 0.08, more: SitterExtras = {}): this {
    seatedPerson({ shirt, pants, skin: SKIN[skin % 3], woman: more.woman, beard: more.beard }, { reach, lean, ...more },
      (geometry, tint) => this.add(geometry.translate(x, y, z), tint));
    return this;
  }

  /** Cushion, back and headrest. */
  seat(x: number, y: number, z: number, tint = 0x3a3d42, w = 0.48, head = true): this {
    this.box(tint, FINISH.matte, w, 0.15, 0.5, x, y - 0.1, z - 0.04).slab(tint, FINISH.matte, w, 0.6, 0.12, x, y + 0.24, z + 0.24, 0.05, -0.14);
    return head ? this.box(tint, FINISH.matte, 0.25, 0.14, 0.08, x, y + 0.64, z + 0.3) : this;
  }

  /** Dashboard with its instruments and the steering wheel, on the right as everywhere in Bangladesh. */
  dash(y: number, z: number, w: number, x: number, tilt = 0.45): this {
    this.slab(0x1b1d20, FINISH.matte, w, 0.18, 0.3, 0, y - 0.09, z, 0.05).box(0x0a0b0c, FINISH.matte, 0.34, 0.06, 0.12, x, y + 0.02, z + 0.04);
    return this.add(new THREE.TorusGeometry(0.175, 0.014, 5, 16).rotateX(-tilt).translate(x, y + 0.04, z + 0.27), 0x121314)
      .add(new THREE.BoxGeometry(0.32, 0.035, 0.02).rotateX(-tilt).translate(x, y + 0.04, z + 0.27), 0x121314);
  }

  /** Number plate: white for private cars, green for hire. The writing is two rows of Bangla-like strokes. */
  plate(w: number, h: number, y: number, z: number, pitch = 0, hire = false): this {
    const [board, ink] = hire ? [0x0c5c34, 0xf2f4ee] : [PLATE, 0x111315];
    const face = z < 0 ? Math.PI : 0;
    this.box(ink, FINISH.matte, w + 0.014, h + 0.014, 0.012, 0, y, z, pitch).box(board, FINISH.matte, w, h, 0.02, 0, y, z, pitch);
    const strokes: THREE.BufferGeometry[] = [];
    const stroke = (x: number, up: number, sw: number, sh: number, turn = 0) => strokes.push(new THREE.PlaneGeometry(sw, sh).rotateZ(turn).translate(x, up, 0.0125));
    const thick = h * 0.05;
    for (const [row, count] of [[0.24, 5], [-0.22, 6]] as const) for (let i = 0; i < count; i++) {
      const cell = (w * 0.84) / count;
      const x = (i - (count - 1) / 2) * cell;
      const up = row * h;
      const pick = (i * 5 + count * 3 + this.parts.length) % 4;
      if (row > 0) stroke(x, up + h * 0.13, cell * 0.96, thick);
      stroke(x + cell * (pick % 2 ? 0.24 : -0.22), up, thick * 1.2, h * 0.27);
      stroke(x, up + (pick < 2 ? -0.08 : 0.02) * h, cell * 0.52, thick, pick * 0.5 - 0.7);
      if (pick) stroke(x + cell * (pick % 2 ? -0.16 : 0.18), up - h * 0.03, thick, h * 0.17, 0.35);
    }
    return this.add(mergeGeometries(strokes)!.rotateY(face).rotateX(pitch).translate(0, y, z), ink);
  }

  /**
   * The bodywork of a car as one skin: rows of points run from the middle of the roof (or bonnet) down to the sill, at
   * stations along its length. The windows, pillars and door gaps are patches of that same skin.
   */
  skin(shape: BodyShape): this {
    const { wheels = [], arch = 0.4, belt, glass = [], gaps = [], lower } = shape;
    const zs = new Set<number>(shape.stations.map((s) => s.z));
    const first = shape.stations[0].z;
    const last = shape.stations[shape.stations.length - 1].z;
    for (const wheel of wheels) for (const k of [-1.03, -1, -0.9, -0.7, -0.4, 0, 0.4, 0.7, 0.9, 1, 1.03]) zs.add(wheel.z + k * arch);
    for (const [a, b] of [...glass, ...shape.screens]) { zs.add(a); zs.add(b); }
    // Rounded parts get an extra row between two stations
    shape.stations.forEach((s, i, all) => { if (i && s.z - all[i - 1].z > 0.09 && s.z - all[i - 1].z < 0.75) zs.add((s.z + all[i - 1].z) / 2); });
    for (const gap of gaps) { zs.add(gap - 0.007); zs.add(gap + 0.007); }
    const at = [...zs].filter((z) => z >= first && z <= last).sort((a, b) => a - b).filter((z, i, all) => !i || z - all[i - 1] > 0.004);
    const rows = at.map((z) => {
      const s = stationAt(shape.stations, z);
      const edge = s.top - s.crown - 0.025;
      const waist = Math.min(belt(z), edge - 0.02);
      const lerp = THREE.MathUtils.lerp;
      const ring: [number, number][] = [
        [0, s.top], [s.roof * 0.45, s.top - s.crown * 0.2], [s.roof * 0.84, s.top - s.crown * 0.62], [s.roof * 0.97, s.top - s.crown], [s.roof, edge],
        [lerp(s.roof, s.half, 0.12), lerp(edge, waist, 0.13)], [lerp(s.roof, s.half, 0.93), lerp(edge, waist, 0.95)],
        [s.half, waist - 0.03], [s.half + 0.018, lerp(waist, s.low, 0.35)], [s.half + 0.012, lerp(waist, s.low, 0.62)],
        [s.half - 0.01, lerp(waist, s.low, 0.82)], [s.half - 0.05, s.low],
      ];
      for (const wheel of wheels) {
        const off = Math.abs(z - wheel.z);
        if (off > arch + 1e-6) continue;
        const rim = wheel.y + Math.sqrt(Math.max(0, arch * arch - off * off));
        for (let j = 7; j < ring.length; j++) ring[j][1] = Math.max(ring[j][1], rim + (ring.length - 1 - j) * 0.004);
      }
      return ring;
    });
    const groups = new Map<string, { tint: Tint; finish: Finish; corners: number[] }>();
    const put = (tint: Tint, finish: Finish, ...corners: number[][]) => {
      const key = `${tint}:${finish}`;
      let group = groups.get(key);
      if (!group) groups.set(key, group = { tint, finish, corners: [] });
      for (const corner of corners) group.corners.push(...corner);
    };
    const quad = (tint: Tint, finish: Finish, a: number[], b: number[], c: number[], d: number[]) => put(tint, finish, a, b, c, a, c, d);
    const openings = [...glass, ...shape.screens];
    const cabin = shape.cabin ?? (openings.length ? [shape.front ? first : Math.min(...openings.map(([a]) => a)), shape.back ? last : Math.max(...openings.map(([, b]) => b))] : null);
    const inside = ([x, y]: [number, number], z: number) => [x * 0.965, y - 0.022, z];
    for (let i = 0; i + 1 < at.length; i++) {
      const middle = (at[i] + at[i + 1]) / 2;
      const seam = at[i + 1] - at[i] < 0.02 && gaps.some((gap) => Math.abs(gap - middle) < 0.008);
      const pane = glass.some(([a, b]) => middle > a && middle < b);
      const screen = shape.screens.some(([a, b]) => middle > a && middle < b);
      for (let j = 0; j + 1 < rows[i].length; j++) {
        let [tint, finish]: [Tint, Finish] = [null, FINISH.paint];
        if (screen && j < 3) [tint, finish] = [GLASS, FINISH.glass];
        else if (j === 5 && pane) [tint, finish] = [GLASS, FINISH.glass];
        else if (j === 5 && middle > glass[0]?.[0] && middle < glass[glass.length - 1]?.[1]) [tint, finish] = [BLACK, FINISH.matte];
        else if (seam && j >= 6) [tint, finish] = [0x0a0a0b, FINISH.matte];
        else if (j === rows[i].length - 2) [tint, finish] = [lower ?? TRIM, FINISH.matte];
        const [a, b, c, d] = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]];
        const [z0, z1] = [at[i], at[i + 1]];
        quad(tint, finish, [a[0], a[1], z0], [d[0], d[1], z1], [c[0], c[1], z1], [b[0], b[1], z0]);
        quad(tint, finish, [-a[0], a[1], z0], [-b[0], b[1], z0], [-c[0], c[1], z1], [-d[0], d[1], z1]);
        // The lining seen through the windows
        if (cabin && middle > cabin[0] && middle < cabin[1] && tint !== GLASS && j < rows[i].length - 2) {
          const lining = j < 3 ? 0x9b978d : 0x3b3e42;
          const [p, q, u, v] = [inside(a, z0), inside(b, z0), inside(c, z1), inside(d, z1)];
          const across = (k: number[]) => [-k[0], k[1], k[2]];
          quad(lining, FINISH.matte, p, q, u, v);
          quad(lining, FINISH.matte, across(p), across(v), across(u), across(q));
        }
      }
    }
    // Nose and tail
    for (const [i, out] of [[0, -1], [at.length - 1, 1]] as const) {
      const ring = rows[i];
      const z = at[i];
      for (let j = 0; j + 1 < ring.length; j++) {
        const [a, b] = [ring[j], ring[j + 1]];
        const strip = [[a[0], a[1], z], [-a[0], a[1], z], [-b[0], b[1], z], [b[0], b[1], z]];
        if (out > 0) strip.reverse();
        const open = j === 5 && (out < 0 ? shape.front : shape.back);
        quad(open ? GLASS : j === ring.length - 2 ? lower ?? TRIM : null, open ? FINISH.glass : j === ring.length - 2 ? FINISH.matte : FINISH.paint, strip[0], strip[3], strip[2], strip[1]);
      }
    }
    // Shading runs across the patches, so the whole skin is smoothed before it is split up
    const soup: number[] = [];
    for (const { corners } of groups.values()) soup.push(...corners);
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.Float32BufferAttribute(soup, 3));
    const smooth = toCreasedNormals(whole, 0.62);
    let from = 0;
    for (const { tint, finish, corners } of groups.values()) {
      const patch = new THREE.BufferGeometry();
      for (const name of ['position', 'normal']) {
        patch.setAttribute(name, new THREE.BufferAttribute((smooth.getAttribute(name).array as Float32Array).slice(from, from + corners.length), 3));
      }
      from += corners.length;
      if (tint === GLASS) this.panes.push(patch);
      else this.add(patch, tint, finish);
    }
    // Darkness behind the wheels and under the floor
    for (const wheel of wheels) {
      const s = stationAt(shape.stations, wheel.z);
      this.add(new THREE.CylinderGeometry(arch * 0.98, arch * 0.98, (s.half - 0.09) * 2, 14, 1, false).rotateZ(Math.PI / 2).translate(0, wheel.y, wheel.z), 0x08090a);
      for (const side of [-1, 1]) this.add(new THREE.TorusGeometry(arch + 0.012, 0.02, 4, 14, Math.PI).rotateY(Math.PI / 2).translate(side * (s.half - 0.002), wheel.y, wheel.z), null, FINISH.paint);
    }
    if (cabin) {
      const [from, to] = cabin;
      const half = stationAt(shape.stations, (from + to) / 2).half;
      const low = stationAt(shape.stations, (from + to) / 2).low;
      this.box(0x1c1d1f, FINISH.matte, half * 2 - 0.08, 0.02, to - from, 0, low + 0.05, (from + to) / 2);
      for (const z of [from + 0.03, to - 0.03]) {
        const s = stationAt(shape.stations, z);
        const wall = z > 0 || !shape.cabin ? Math.min(belt(z), s.top - 0.08) : belt(z);
        const top = shape.cabin && z > (from + to) / 2 ? s.top - 0.1 : wall;
        this.box(0x26282b, FINISH.matte, (top > belt(z) ? s.roof : s.half) * 2 - 0.1, top - low, 0.02, 0, (top + low) / 2, z);
      }
    }
    return this;
  }

  finish(): TrafficModel {
    const body = mergeGeometries(this.parts)!;
    body.computeBoundingSphere();
    const windows = this.panes.length ? mergeGeometries(this.panes)! : undefined;
    windows?.computeBoundingSphere();
    return { body, windows, wheels: this.wheels, lamps: this.lamps };
  }
}

/** Half widths and heights of the skin at one place along the car. */
interface Station { z: number; top: number; crown: number; roof: number; half: number; low: number }
interface BodyShape {
  stations: Station[];
  belt: (z: number) => number;
  /** Side windows, windscreens and the gaps around the doors, as places along the car. */
  glass?: [number, number][];
  screens: [number, number][];
  gaps?: number[];
  wheels?: { y: number; z: number }[];
  arch?: number;
  lower?: number;
  /** Whether the nose or the tail has a window in it. */
  front?: boolean;
  back?: boolean;
  /** Where the space inside starts and ends, if not at the outermost windows. */
  cabin?: [number, number];
}

/** Eases between two stations, so few of them make a rounded car. */
function stationAt(stations: Station[], z: number): Station {
  let i = 1;
  while (i < stations.length - 1 && stations[i].z < z) i++;
  const [a, b] = [stations[i - 1], stations[i]];
  const t = THREE.MathUtils.clamp((z - a.z) / (b.z - a.z || 1), 0, 1);
  const span = b.z - a.z || 1;
  const mix = (key: keyof Station) => {
    // A curve through the stations that never swings past them
    const slope = (k: number) => (k < 1 || k >= stations.length ? 0 : (stations[k][key] - stations[k - 1][key]) / (stations[k].z - stations[k - 1].z || 1));
    const tangent = (p: number, q: number) => (p * q <= 0 ? 0 : (2 * p * q) / (p + q));
    const own = slope(i);
    const from = i > 1 ? tangent(slope(i - 1), own) : own;
    const to = i < stations.length - 1 ? tangent(own, slope(i + 1)) : own;
    const [t2, t3] = [t * t, t * t * t];
    return a[key] * (2 * t3 - 3 * t2 + 1) + b[key] * (3 * t2 - 2 * t3) + span * (from * (t3 - 2 * t2 + t) + to * (t3 - t2));
  };
  return { z, top: mix('top'), crown: mix('crown'), roof: mix('roof'), half: mix('half'), low: mix('low') };
}

const st = (z: number, top: number, crown: number, roof: number, half: number, low: number): Station => ({ z, top, crown, roof, half, low });

/** A Japanese saloon of the kind most private cars and taxis here are. */
function saloon(): TrafficModel {
  const c = new Coachwork();
  const wheels = [{ y: 0.32, z: -1.32 }, { y: 0.32, z: 1.3 }];
  c.skin({
    stations: [
      st(-2.17, 0.62, 0.02, 0.5, 0.62, 0.3), st(-2.12, 0.68, 0.03, 0.62, 0.74, 0.24), st(-1.98, 0.75, 0.04, 0.68, 0.81, 0.2), st(-1.7, 0.83, 0.05, 0.71, 0.84, 0.2),
      st(-1.25, 0.9, 0.05, 0.72, 0.845, 0.19), st(-0.98, 0.945, 0.05, 0.71, 0.85, 0.19), st(-0.62, 1.19, 0.05, 0.64, 0.85, 0.19), st(-0.28, 1.4, 0.05, 0.575, 0.85, 0.19),
      st(0, 1.455, 0.04, 0.565, 0.85, 0.19), st(0.45, 1.465, 0.04, 0.56, 0.85, 0.19), st(0.9, 1.42, 0.045, 0.56, 0.85, 0.19), st(1.25, 1.24, 0.05, 0.6, 0.85, 0.2),
      st(1.55, 1.045, 0.05, 0.67, 0.845, 0.2), st(1.8, 1.01, 0.04, 0.68, 0.83, 0.21), st(2.02, 0.99, 0.04, 0.67, 0.8, 0.24), st(2.12, 0.93, 0.04, 0.63, 0.74, 0.28), st(2.16, 0.84, 0.04, 0.56, 0.64, 0.33),
    ],
    belt: (z) => (z < -0.9 ? 0.86 + (z + 0.9) * 0.1 : 0.9 + Math.min(0.06, (z + 0.9) * 0.02)),
    glass: [[-0.66, -0.24], [-0.2, 0.28], [0.35, 0.98], [1.03, 1.3]], screens: [[-0.98, -0.3], [0.88, 1.55]],
    gaps: [-0.92, 0.31, 1.12], wheels, arch: 0.385,
  });
  c.slab(TRIM, FINISH.matte, 1.24, 0.13, 0.06, 0, 0.36, -2.165).slab(BLACK, FINISH.matte, 0.78, 0.12, 0.05, 0, 0.6, -2.165);
  c.box(STEEL, FINISH.chrome, 0.8, 0.02, 0.06, 0, 0.665, -2.16).box(STEEL, FINISH.chrome, 0.72, 0.014, 0.06, 0, 0.6, -2.172);
  c.headlight(0.55, 0.62, -2.135, 0.3, 0.13).lamp(HEAD, 0.12, 0.06, 0.6, 0.36, -2.14);
  c.lamp(RED, 0.27, 0.15, 0.6, 0.83, 2.1, 0.12).lamp(AMBER, 0.08, 0.13, 0.43, 0.83, 2.135, 0.06).lamp(0xf5f5f5, 0.06, 0.1, 0.35, 0.83, 2.14, 0.05);
  c.slab(TRIM, FINISH.matte, 1.2, 0.14, 0.07, 0, 0.42, 2.14).box(STEEL, FINISH.chrome, 0.62, 0.03, 0.03, 0, 0.905, 2.155);
  c.plate(0.5, 0.12, 0.76, 2.175).plate(0.5, 0.11, 0.47, -2.19);
  for (const side of [-1, 1]) {
    c.slab(null, FINISH.paint, 0.17, 0.12, 0.09, side * 0.92, 1.0, -0.62, 0.035).box(BLACK, FINISH.matte, 0.12, 0.03, 0.05, side * 0.86, 0.95, -0.62);
    c.box(0xb8c6cf, FINISH.chrome, 0.135, 0.085, 0.01, side * 0.92, 1.0, -0.572);
    for (const z of [0.16, 0.98]) c.slab(STEEL, FINISH.chrome, 0.03, 0.03, 0.16, side * 0.875, 0.82, z, 0.012);
    c.box(TRIM, FINISH.matte, 0.02, 0.04, 2.2, side * 0.868, 0.5, 0.1);
    for (const { z } of wheels) c.wheel('car', side * 0.755, z, 0.32, 0.2);
  }
  c.box(BLACK, FINISH.matte, 0.03, 0.02, 0.5, 0.35, 0.965, -0.86, 0).tube(BLACK, FINISH.matte, 0.006, [0.3, 1.45, 0.9], [0.3, 1.62, 1.1]);
  c.dash(0.9, -0.66, 1.3, 0.36).seat(0.36, 0.52, 0).seat(-0.36, 0.52, 0).seat(-0.33, 0.52, 0.82, 0x3a3d42, 0.62).seat(0.33, 0.52, 0.82, 0x3a3d42, 0.62);
  c.sitter(0.36, 0.52, -0.02, 0xc9d3da, 0x23272f, 0, 0.44, -0.16, DRIVING).sitter(-0.34, 0.52, 0.8, 0x7b4a92, 0x2f3b4e, 2, 0.24, -0.16, { ...DRIVING, hands: 0.08, woman: true });
  c.tube(BLACK, FINISH.matte, 0.008, [-0.5, 0.975, -0.93], [0.02, 1.0, -0.88]).tube(BLACK, FINISH.matte, 0.008, [0.05, 0.975, -0.93], [0.55, 1.0, -0.86]);
  c.tube(STEEL, FINISH.chrome, 0.025, [0.5, 0.27, 2.0], [0.5, 0.27, 2.2]).box(0x101214, FINISH.matte, 0.2, 0.05, 0.03, 0, 1.36, -0.36);
  return c.finish();
}

/** Family off-roader, the other private car seen everywhere. */
function suv(): TrafficModel {
  const c = new Coachwork();
  const wheels = [{ y: 0.37, z: -1.3 }, { y: 0.37, z: 1.3 }];
  c.skin({
    stations: [
      st(-2.13, 0.84, 0.02, 0.56, 0.66, 0.36), st(-2.08, 0.93, 0.03, 0.66, 0.77, 0.3), st(-1.95, 1.0, 0.04, 0.71, 0.83, 0.27), st(-1.6, 1.06, 0.05, 0.73, 0.86, 0.27),
      st(-0.98, 1.13, 0.05, 0.73, 0.865, 0.26), st(-0.66, 1.37, 0.05, 0.68, 0.865, 0.26), st(-0.34, 1.6, 0.06, 0.635, 0.865, 0.26), st(-0.05, 1.68, 0.05, 0.63, 0.865, 0.26),
      st(0.6, 1.71, 0.05, 0.63, 0.865, 0.26), st(1.5, 1.67, 0.05, 0.62, 0.86, 0.27), st(1.82, 1.6, 0.06, 0.62, 0.85, 0.29), st(1.97, 1.35, 0.06, 0.66, 0.83, 0.31), st(2.07, 1.08, 0.06, 0.68, 0.79, 0.34), st(2.13, 0.92, 0.04, 0.6, 0.7, 0.4),
    ],
    belt: (z) => 1.05 + Math.max(0, z + 0.9) * 0.02,
    glass: [[-0.62, -0.28], [-0.23, 0.32], [0.38, 1.02], [1.08, 1.68]], screens: [[-0.98, -0.34], [1.8, 2.0]],
    gaps: [-0.9, 0.35, 1.05], wheels, arch: 0.445,
  });
  c.slab(BLACK, FINISH.matte, 0.7, 0.2, 0.05, 0, 0.76, -2.13);
  for (let i = 0; i < 3; i++) c.box(STEEL, FINISH.chrome, 0.68, 0.022, 0.05, 0, 0.7 + i * 0.06, -2.145);
  c.slab(TRIM, FINISH.matte, 1.3, 0.16, 0.08, 0, 0.42, -2.12).slab(STEEL, FINISH.chrome, 0.7, 0.05, 0.06, 0, 0.36, -2.15).headlight(0.55, 0.81, -2.1, 0.32, 0.16).lamp(HEAD, 0.1, 0.07, 0.56, 0.45, -2.13);
  c.lamp(RED, 0.13, 0.34, 0.73, 1.0, 2.06, 0.1).lamp(AMBER, 0.13, 0.08, 0.73, 0.79, 2.08, 0.08).slab(TRIM, FINISH.matte, 1.36, 0.18, 0.08, 0, 0.48, 2.11).box(STEEL, FINISH.chrome, 0.6, 0.035, 0.03, 0, 0.98, 2.125);
  c.plate(0.5, 0.12, 0.84, 2.145).plate(0.5, 0.11, 0.55, -2.17);
  for (const side of [-1, 1]) {
    c.slab(null, FINISH.paint, 0.16, 0.15, 0.09, side * 0.94, 1.17, -0.64, 0.035).box(BLACK, FINISH.matte, 0.12, 0.03, 0.05, side * 0.87, 1.1, -0.64);
    c.box(0xb8c6cf, FINISH.chrome, 0.125, 0.11, 0.01, side * 0.94, 1.17, -0.592);
    for (const z of [0.18, 0.92]) c.slab(STEEL, FINISH.chrome, 0.03, 0.03, 0.17, side * 0.888, 0.96, z, 0.012);
    c.box(TRIM, FINISH.matte, 0.025, 0.09, 1.7, side * 0.88, 0.52, 0).tube(STEEL, FINISH.chrome, 0.017, [side * 0.55, 1.68, -0.1], [side * 0.55, 1.75, 0.1], [side * 0.55, 1.75, 1.35], [side * 0.55, 1.66, 1.6]);
    for (const { z } of wheels) c.wheel('car', side * 0.765, z, 0.37, 0.22);
  }
  c.dash(1.06, -0.62, 1.34, 0.37).seat(0.37, 0.7, 0.04).seat(-0.37, 0.7, 0.04).seat(-0.34, 0.7, 0.9, 0x3a3d42, 0.64).seat(0.34, 0.7, 0.9, 0x3a3d42, 0.64);
  c.sitter(0.37, 0.7, 0.02, 0x37474f, 0x23272f, 1, 0.42, -0.12, DRIVING).sitter(-0.37, 0.7, 0.02, 0xe4e2da, 0x5d5a50, 0, 0.24, -0.12, { ...DRIVING, hands: 0.08, beard: true });
  c.tube(BLACK, FINISH.matte, 0.009, [-0.5, 1.15, -0.94], [0.02, 1.18, -0.88]).tube(BLACK, FINISH.matte, 0.009, [0.05, 1.15, -0.94], [0.55, 1.18, -0.87]);
  return c.finish();
}

/** High-roofed minibus: hire cars, school runs and, painted white, the ambulances. */
function microbus(ambulance = false): TrafficModel {
  const c = new Coachwork();
  const wheels = [{ y: 0.33, z: -1.5 }, { y: 0.33, z: 1.38 }];
  const h = ambulance ? 0.16 : 0;
  c.skin({
    stations: [
      st(-2.42, 0.86, 0.03, 0.6, 0.72, 0.34), st(-2.37, 0.95, 0.04, 0.72, 0.84, 0.27), st(-2.22, 1.04, 0.05, 0.78, 0.9, 0.23), st(-1.98, 1.16, 0.05, 0.79, 0.93, 0.22),
      st(-1.72, 1.48, 0.05, 0.77, 0.935, 0.22), st(-1.42, 1.83, 0.06, 0.74, 0.94, 0.22), st(-1.2, 1.96 + h * 0.5, 0.06, 0.73, 0.94, 0.22), st(-0.9, 2.0 + h, 0.06, 0.73, 0.94, 0.22),
      st(1.9, 2.0 + h, 0.06, 0.73, 0.94, 0.22), st(2.24, 1.96 + h, 0.07, 0.72, 0.93, 0.24), st(2.36, 1.86 + h, 0.08, 0.7, 0.9, 0.27), st(2.41, 1.7 + h, 0.08, 0.64, 0.82, 0.32),
    ],
    belt: (z) => (z < -1.9 ? 1.0 : 1.1),
    back: true, glass: ambulance ? [[-1.72, -1.22], [-1.16, -0.52], [1.2, 1.8]] : [[-1.72, -1.22], [-1.16, -0.52], [-0.42, 0.42], [0.48, 1.3], [1.36, 2.1]],
    screens: [[-1.98, -1.36]], gaps: ambulance ? [-1.2, -0.45, 0.5] : [-1.2, -0.45, 0.45], wheels, arch: 0.4,
  });
  c.slab(BLACK, FINISH.matte, 0.86, 0.15, 0.05, 0, 0.78, -2.41).box(STEEL, FINISH.chrome, 0.88, 0.025, 0.05, 0, 0.865, -2.415).box(STEEL, FINISH.chrome, 0.84, 0.018, 0.05, 0, 0.78, -2.425);
  c.slab(ambulance ? 0xe9ecec : TRIM, FINISH.matte, 1.66, 0.2, 0.14, 0, 0.42, -2.39, 0.05).headlight(0.62, 0.79, -2.4, 0.32, 0.2);
  c.lamp(HEAD, 0.14, 0.07, 0.62, 0.42, -2.45, 0.04).lamp(RED, 0.13, 0.42, 0.78, 1.05, 2.38, 0.1).lamp(AMBER, 0.13, 0.11, 0.78, 1.33, 2.38, 0.1);
  c.slab(TRIM, FINISH.matte, 1.7, 0.18, 0.13, 0, 0.42, 2.4, 0.04).box(BLACK, FINISH.matte, 0.9, 0.012, 0.012, 0.1, 1.2, 2.42, 0);
  c.plate(0.5, 0.13, 0.74, 2.425, 0, true).plate(0.5, 0.12, 0.42, -2.475, 0, true);
  c.box(0x0a0a0b, FINISH.matte, 0.012, 1.1, 0.01, 0, 1.0, 2.418).box(STEEL, FINISH.chrome, 0.2, 0.03, 0.03, 0, 1.12, 2.43);
  for (const side of [-1, 1]) {
    c.slab(BLACK, FINISH.matte, 0.1, 0.24, 0.12, side * 1.05, 1.3, -1.66, 0.03).box(BLACK, FINISH.matte, 0.14, 0.03, 0.03, side * 0.98, 1.2, -1.6);
    c.box(0xb8c6cf, FINISH.chrome, 0.08, 0.2, 0.01, side * 1.05, 1.3, -1.597);
    for (const z of [-0.6, 0.3]) c.slab(STEEL, FINISH.chrome, 0.03, 0.035, 0.18, side * 0.965, 0.98, z, 0.012);
    c.box(TRIM, FINISH.matte, 0.02, 0.05, 2.0, side * 0.962, 0.62, -0.05).box(BLACK, FINISH.matte, 0.015, 0.025, 1.5, side * 0.955, 1.02, 1.45);
    for (const { z } of wheels) c.wheel('car', side * 0.835, z, 0.33, 0.21);
  }
  c.pair(BLACK, FINISH.matte, 0.02, 0.025, 0.55, 0.3, 1.17, -1.93, 0.9);
  if (ambulance) {
    for (const side of [-1, 1]) {
      c.box(0xd21d24, FINISH.paint, 0.012, 0.17, 3.0, side * 0.958, 0.83, 0.62).box(0xd21d24, FINISH.paint, 0.012, 0.05, 3.0, side * 0.955, 0.69, 0.62);
      // Red crescent's plain cousin: a medical cross
      c.box(0xd21d24, FINISH.paint, 0.03, 0.4, 0.13, side * 0.92, 1.45, 0.8).box(0xd21d24, FINISH.paint, 0.03, 0.13, 0.4, side * 0.92, 1.45, 0.8);
    }
    c.box(0xd21d24, FINISH.paint, 1.3, 0.09, 0.015, 0, 0.94, 2.425).slab(0xe8ecee, FINISH.paint, 1.3, 0.07, 0.3, 0, 2.17, -0.86, 0.02);
  } else if (!ambulance) {
    c.pair(STEEL, FINISH.chrome, 0.03, 0.03, 2.4, 0.62, 2.04, 0.6);
  }
  c.dash(1.12, -1.58, 1.6, 0.42).seat(0.42, 0.88, -0.98).seat(-0.42, 0.88, -0.98);
  c.sitter(0.42, 0.88, -1.0, ambulance ? 0xf2f4f4 : 0x5f7f9b, 0x2b3038, 1, 0.4, -0.05, { ...DRIVING, beard: !ambulance });
  if (!ambulance) for (const z of [-0.1, 0.75, 1.6]) for (const x of [-0.5, 0, 0.5]) c.seat(x, 0.88, z, 0x6a5a48, 0.46, false);
  if (!ambulance) c.sitter(-0.5, 0.88, -0.12, 0xa5324a, 0x37589a, 2, 0.24, -0.08, { ...DRIVING, hands: 0.08, woman: true }).sitter(0.5, 0.88, 0.72, 0xb8ab8c, 0x24262b, 0, 0.24, -0.08, { ...DRIVING, hands: 0.08 });
  return c.finish();
}

/** Local bus: two-tone body, big windscreen, luggage on the roof. */
function coach(): TrafficModel {
  const c = new Coachwork();
  const [cream, red, blue] = [0xf3ead2, 0xc22a26, 0x1d4f94];
  const wheels = [{ y: 0.47, z: -2.06 }, { y: 0.47, z: 1.76 }];
  const panes: [number, number][] = [[-2.9, -2.4]];
  for (let i = 0; i < 6; i++) panes.push([-2.32 + i * 0.89 + (i ? 0 : 0.02), -1.5 + i * 0.89]);
  c.skin({
    stations: [
      st(-3.4, 2.52, 0.06, 0.88, 0.98, 0.46), st(-3.36, 2.62, 0.07, 0.95, 1.05, 0.4), st(-3.24, 2.72, 0.08, 0.98, 1.09, 0.36), st(-3.0, 2.78, 0.08, 0.99, 1.1, 0.36),
      st(3.1, 2.78, 0.08, 0.99, 1.1, 0.38), st(3.3, 2.72, 0.09, 0.97, 1.08, 0.42), st(3.4, 2.56, 0.09, 0.9, 1.0, 0.5),
    ],
    belt: () => 1.56, front: true, back: true, glass: panes, screens: [], gaps: [-3.02, -2.34], wheels, arch: 0.56, lower: blue,
  });
  c.box(BLACK, FINISH.matte, 0.04, 0.76, 0.04, 0, 1.96, -3.4).pair(BLACK, FINISH.matte, 0.07, 0.78, 0.04, 0.89, 1.96, -3.39).tube(BLACK, FINISH.matte, 0.01, [-0.7, 1.6, -3.43], [-0.25, 1.95, -3.43]).tube(BLACK, FINISH.matte, 0.01, [0.2, 1.6, -3.43], [0.65, 1.95, -3.43]);
  c.slab(0x111315, FINISH.matte, 1.5, 0.2, 0.05, 0, 2.5, -3.41, 0.02).slab(0xffc247, FINISH.lamp, 1.2, 0.1, 0.03, 0, 2.5, -3.43, 0.01);
  c.slab(BLACK, FINISH.matte, 1.0, 0.26, 0.05, 0, 1.12, -3.41, 0.03);
  for (let i = 0; i < 4; i++) c.box(STEEL, FINISH.chrome, 0.94, 0.02, 0.04, 0, 1.03 + i * 0.06, -3.44);
  c.slab(red, FINISH.paint, 2.1, 0.26, 0.16, 0, 0.6, -3.42, 0.05).headlight(0.78, 1.1, -3.37, 0.36, 0.22);
  c.plate(0.62, 0.15, 0.62, -3.51, 0, true);
  c.pair(cream, FINISH.paint, 0.16, 0.78, 0.04, 0.86, 1.96, 3.39).slab(red, FINISH.paint, 2.06, 0.24, 0.14, 0, 0.64, 3.4, 0.05);
  c.lamp(RED, 0.16, 0.3, 0.84, 1.16, 3.38, 0.08).lamp(AMBER, 0.16, 0.12, 0.84, 1.4, 3.38, 0.08).plate(0.6, 0.15, 0.92, 3.42, 0, true);
  for (const side of [-1, 1]) {
    c.box(cream, FINISH.paint, 0.012, 0.2, 5.9, side * 1.118, 1.38, 0.05).box(red, FINISH.paint, 0.012, 0.07, 5.9, side * 1.121, 1.22, 0.05).box(cream, FINISH.paint, 0.01, 0.08, 6.0, side * 1.004, 2.63, 0);
    c.tube(BLACK, FINISH.matte, 0.016, [side * 1.0, 2.46, -3.3], [side * 1.22, 2.44, -3.52], [side * 1.24, 2.2, -3.54]).slab(BLACK, FINISH.matte, 0.17, 0.36, 0.06, side * 1.25, 2.02, -3.54, 0.03);
    c.wheel('heavy', side * 0.98, -2.06, 0.47, 0.25).wheel('heavy', side * 0.92, 1.76, 0.47, 0.4);
    c.tube(STEEL, FINISH.chrome, 0.018, [side * 0.86, 2.96, -1.7], [side * 0.86, 2.98, 0.6], [side * 0.86, 2.96, 2.9]);
    for (let i = 0; i < 5; i++) c.box(STEEL, FINISH.chrome, 0.03, 0.22, 0.03, side * 0.86, 2.86, -1.7 + i * 1.15);
  }
  for (let i = 0; i < 5; i++) c.box(STEEL, FINISH.chrome, 1.72, 0.025, 0.03, 0, 2.8, -1.7 + i * 1.15);
  // Bundles and a crate tied down on the roof
  c.slab(0x9a7a48, FINISH.matte, 0.7, 0.3, 0.8, -0.35, 2.94, 0.3, 0.12).slab(0x3e6b8a, FINISH.matte, 0.8, 0.34, 0.6, 0.36, 2.96, 1.0, 0.14).slab(0xa3492f, FINISH.matte, 0.6, 0.26, 0.7, -0.3, 2.92, 1.4, 0.1);
  for (const z of [-2.65]) c.tube(STEEL, FINISH.chrome, 0.016, [-1.15, 0.9, z + 0.34], [-1.17, 1.4, z + 0.34], [-1.15, 1.7, z + 0.34]);
  c.dash(1.6, -3.1, 1.9, 0.58, 0.9).sitter(0.58, 1.3, -2.55, 0x7da3b5, 0x2b3038, 1, 0.34, 0.02, { ...DRIVING, hands: 0.3 }).seat(0.58, 1.3, -2.52);
  for (let row = 0; row < 6; row++) for (const x of [-0.72, -0.3, 0.3, 0.72]) {
    const z = -1.6 + row * 0.86;
    c.box([0x8a2f35, 0x2f5f8a][row % 2], FINISH.matte, 0.4, 0.62, 0.1, x, 1.5, z + 0.24, -0.12);
    const who = (row * 5 + Math.round(x * 10)) % 5;
    if (Math.abs(who) === 2) c.sitter(x, 1.24, z, [0xb8ab8c, 0xa5324a, 0x5c6e4a, 0xd9dde0][(row + (x > 0 ? 1 : 0)) % 4], 0x2c3440, row, 0.22, 0, { ...DRIVING, hands: 0.08, woman: (row + (x > 0 ? 1 : 0)) % 4 === 1 });
  }
  return c.finish();
}

/** Local lorry: a painted wooden body on a snub-nosed cab, loaded with sacks. */
function lorry(): TrafficModel {
  const c = new Coachwork();
  const [yellow, blue, red, cream] = [0xe9a91f, 0x1f5fa8, 0xb8261f, 0xf1e6c8];
  c.pair(0x202326, FINISH.matte, 0.1, 0.2, 5.8, 0.36, 0.72, 0.1);
  c.skin({
    stations: [
      st(-3.1, 1.62, 0.04, 0.86, 0.94, 0.56), st(-3.05, 1.7, 0.05, 0.94, 1.03, 0.5), st(-2.98, 1.76, 0.05, 0.95, 1.05, 0.48), st(-2.88, 2.38, 0.05, 0.9, 1.06, 0.48),
      st(-2.72, 2.5, 0.06, 0.89, 1.06, 0.48), st(-1.55, 2.54, 0.06, 0.89, 1.06, 0.5), st(-1.42, 2.5, 0.06, 0.87, 1.04, 0.52),
    ],
    belt: () => 1.62, glass: [[-2.8, -2.42], [-2.36, -1.75]], screens: [[-2.98, -2.87]], cabin: [-2.98, -1.44], gaps: [-2.84, -1.66], wheels: [{ y: 0.48, z: -2.02 }], arch: 0.56, lower: 0x2a2d30,
  });
  // The windscreen stands nearly upright, in a painted frame
  c.box(cream, FINISH.paint, 0.05, 0.62, 0.05, 0, 2.03, -3.0, 0.13);
  c.slab(BLACK, FINISH.matte, 1.2, 0.42, 0.06, 0, 1.18, -3.1, 0.03);
  for (let i = 0; i < 5; i++) c.box(STEEL, FINISH.chrome, 1.12, 0.025, 0.04, 0, 1.03 + i * 0.08, -3.135);
  c.slab(red, FINISH.paint, 2.12, 0.24, 0.16, 0, 0.62, -3.16, 0.04).lamp(HEAD, 0.24, 0.24, 0.78, 1.14, -3.1, 0.1).lamp(AMBER, 0.12, 0.09, 0.84, 1.36, -3.08, 0.08);
  c.plate(0.62, 0.16, 0.62, -3.25, 0, true);
  // Sun visor and forehead board
  c.outline(blue, FINISH.paint, [[-3.28, 2.34], [-2.86, 2.44], [-2.86, 2.5], [-3.28, 2.38]], 1.9).slab(yellow, FINISH.paint, 1.96, 0.36, 0.1, 0, 2.76, -2.6, 0.03);
  c.slab(red, FINISH.paint, 1.66, 0.2, 0.04, 0, 2.76, -2.66, 0.015);
  for (const side of [-1, 1]) {
    c.tube(BLACK, FINISH.matte, 0.014, [side * 1.04, 1.7, -2.94], [side * 1.24, 1.8, -3.0], [side * 1.24, 2.2, -3.0]).slab(BLACK, FINISH.matte, 0.16, 0.36, 0.05, side * 1.26, 2.0, -3.02);
    c.box(cream, FINISH.paint, 0.012, 0.1, 1.3, side * 1.085, 1.42, -2.2).box(red, FINISH.paint, 0.012, 0.05, 1.3, side * 1.082, 1.3, -2.2);
    c.slab(STEEL, FINISH.chrome, 0.03, 0.04, 0.17, side * 1.085, 1.5, -1.86, 0.012);
  }
  // Load bed: planks between upright posts, each panel painted
  const bed = { from: -1.24, to: 3.06 };
  const long = bed.to - bed.from;
  const middle = (bed.from + bed.to) / 2;
  c.box(0x5b3d26, FINISH.matte, 2.14, 0.12, long, 0, 1.0, middle);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 4; row++) c.slab([yellow, blue, yellow, red][row], FINISH.paint, 0.05, 0.27, long, side * 1.08, 1.2 + row * 0.29, middle, 0.012);
    for (let i = 0; i <= 5; i++) c.slab(i % 5 ? 0x6b4326 : red, FINISH.matte, 0.07, 1.42, 0.09, side * 1.13, 1.62, bed.from + 0.05 + i * (long - 0.1) / 5, 0.015);
    for (let i = 0; i < 5; i++) {
      const z = bed.from + 0.05 + (i + 0.5) * (long - 0.1) / 5;
      c.add(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 12).rotateZ(Math.PI / 2).translate(side * 1.112, 1.49, z), cream, FINISH.paint);
      c.add(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10).rotateZ(Math.PI / 2).translate(side * 1.114, 1.49, z), red, FINISH.paint);
    }
    c.box(0x2a2d30, FINISH.matte, 0.04, 0.3, 2.0, side * 0.95, 0.72, -0.1);
    c.wheel('heavy', side * 0.94, -2.02, 0.48, 0.26).wheel('heavy', side * 0.88, 1.7, 0.48, 0.42);
    c.box(0x131415, FINISH.matte, 0.42, 0.34, 0.03, side * 0.86, 0.46, 2.36);
  }
  for (const z of [bed.from, bed.to]) for (let row = 0; row < 4; row++) c.slab([blue, yellow, red, yellow][row], FINISH.paint, 2.12, 0.27, 0.05, 0, 1.2 + row * 0.29, z, 0.012);
  c.lamp(RED, 0.16, 0.12, 0.88, 0.94, 3.1, 0.05).lamp(AMBER, 0.1, 0.12, 0.72, 0.94, 3.1, 0.05).plate(0.56, 0.16, 0.92, 3.11, 0, true).box(0x202326, FINISH.matte, 2.0, 0.1, 0.1, 0, 0.7, 3.0);
  // Jute sacks under a net of rope
  for (let i = 0; i < 7; i++) for (let k = -1; k <= 1; k++) {
    const lift = 2.16 + ((i * 7 + k * 3) % 4) * 0.035;
    c.add(new THREE.SphereGeometry(0.36, 8, 6).scale(1.02, 0.52, 0.98).translate(k * 0.68, lift, bed.from + 0.42 + i * 0.58), [0xb89a68, 0xa98a59, 0xc4a878][(i + k + 3) % 3]);
  }
  c.box(0x8d7449, FINISH.matte, 1.95, 0.5, long - 0.2, 0, 2.0, middle);
  c.dash(1.7, -2.72, 1.8, 0.45, 0.8).seat(0.45, 1.4, -2.05, 0x6d2a2a).seat(-0.4, 1.4, -2.05, 0x6d2a2a, 0.8, false);
  c.sitter(0.45, 1.4, -2.1, 0x7da3b5, 0x3c4656, 0, 0.4, 0, { ...DRIVING, beard: true }).sitter(-0.42, 1.4, -2.1, 0xc9b9a6, 0x44566e, 1, 0.22, 0, { ...DRIVING, hands: 0.08 });
  return c.finish();
}

/** Green three-wheeler with a black canvas hood and wire-mesh doors. */
function autoRickshaw(): TrafficModel {
  const c = new Coachwork();
  const green: Tint = null;
  // Rounded nose, footwell, then the box around the back seat
  c.skin({
    stations: [
      st(-1.27, 0.68, 0.03, 0.2, 0.26, 0.42), st(-1.23, 0.78, 0.04, 0.28, 0.36, 0.36), st(-1.12, 0.9, 0.05, 0.4, 0.48, 0.32), st(-0.96, 0.99, 0.05, 0.5, 0.57, 0.3), st(-0.8, 1.02, 0.03, 0.54, 0.61, 0.29),
    ], belt: () => 0.8, screens: [], lower: TRIM,
  });
  c.outline(green, FINISH.paint, [[-0.82, 0.28], [1.16, 0.28], [1.24, 0.42], [1.24, 0.98], [0.34, 0.98], [0.26, 0.46], [-0.4, 0.42], [-0.5, 0.62], [-0.82, 1.0]], 1.26, 0, 0.035);
  c.box(0x0d0e0f, FINISH.matte, 1.1, 0.03, 1.0, 0, 0.47, -0.2).slab(0x6d1f22, FINISH.matte, 1.08, 0.15, 0.5, 0, 0.84, 0.66, 0.05).slab(0x6d1f22, FINISH.matte, 1.08, 0.5, 0.12, 0, 1.12, 0.98, 0.05, -0.12);
  c.slab(0x222427, FINISH.matte, 0.56, 0.12, 0.34, 0, 0.8, -0.16, 0.04).box(TRIM, FINISH.matte, 0.5, 0.36, 0.28, 0, 0.6, -0.16);
  // Windscreen in a steel frame
  c.tube(0x16181a, FINISH.matte, 0.014, [-0.55, 1.05, -0.79], [0, 1.04, -0.82], [0.55, 1.05, -0.79]);
  c.tube(0x16181a, FINISH.matte, 0.022, [-0.56, 1.0, -0.82], [-0.53, 1.36, -0.72], [-0.48, 1.64, -0.6], [0, 1.68, -0.58], [0.48, 1.64, -0.6], [0.53, 1.36, -0.72], [0.56, 1.0, -0.82]);
  c.box(BLACK, FINISH.matte, 0.02, 0.4, 0.02, 0.1, 1.24, -0.76, 0.5);
  // Canvas over hoops
  const hood = new THREE.Shape();
  hood.moveTo(-0.63, 0).lineTo(-0.63, 0.44).quadraticCurveTo(-0.6, 0.72, -0.34, 0.76).lineTo(0.34, 0.76).quadraticCurveTo(0.6, 0.72, 0.63, 0.44).lineTo(0.63, 0)
    .lineTo(0.6, 0).lineTo(0.6, 0.43).quadraticCurveTo(0.57, 0.69, 0.33, 0.73).lineTo(-0.33, 0.73).quadraticCurveTo(-0.57, 0.69, -0.6, 0.43).lineTo(-0.6, 0).closePath();
  const roof = new THREE.Shape(hood.getPoints(6).filter((p) => p.y > 0.4));
  c.add(toCreasedNormals(new THREE.ExtrudeGeometry(hood, { depth: 0.66, bevelEnabled: false, curveSegments: 5 }).translate(0, 0.97, 0.58), 0.7), 0x1b1c1d);
  c.add(toCreasedNormals(new THREE.ExtrudeGeometry(roof, { depth: 1.24, bevelEnabled: false, curveSegments: 1 }).translate(0, 0.97, -0.65), 0.7), 0x1b1c1d);
  c.slab(0x1b1c1d, FINISH.matte, 1.2, 0.72, 0.03, 0, 1.32, 1.23, 0.012).slab(0x2b3a42, FINISH.glass, 0.6, 0.24, 0.02, 0, 1.42, 1.25, 0.008);
  for (const z of [-0.56, 0.58, 1.18]) c.tube(0x303336, FINISH.matte, 0.014, [-0.635, 1.36, z], [-0.58, 1.63, z], [-0.34, 1.735, z], [0.34, 1.735, z], [0.58, 1.63, z], [0.635, 1.36, z]);
  for (const side of [-1, 1]) {
    c.tube(0x1d2022, FINISH.matte, 0.016, [side * 0.6, 0.98, 0.32], [side * 0.61, 1.4, 0.3]).tube(0x1d2022, FINISH.matte, 0.016, [side * 0.57, 1.0, -0.42], [side * 0.6, 1.4, -0.36]);
    // Mesh door
    for (let i = 0; i < 6; i++) c.box(0x34383b, FINISH.matte, 0.008, 0.46, 0.008, side * 0.612, 0.74, -0.32 + i * 0.12);
    for (let i = 0; i < 5; i++) c.box(0x34383b, FINISH.matte, 0.008, 0.008, 0.62, side * 0.612, 0.54 + i * 0.105, -0.02);
    c.tube(STEEL, FINISH.chrome, 0.01, [side * 0.55, 1.06, -0.8], [side * 0.72, 1.16, -0.86]).slab(BLACK, FINISH.matte, 0.11, 0.09, 0.03, side * 0.75, 1.2, -0.87, 0.012);
    c.lamp(RED, 0.1, 0.12, 0.5, 0.74, 1.26, 0.03).wheel('scooter', side * 0.55, 0.82, 0.25, 0.13);
    c.outline(green, FINISH.paint, [[0.5, 0.42], [0.58, 0.58], [0.82, 0.64], [1.06, 0.58], [1.14, 0.42], [1.2, 0.42], [1.1, 0.64], [0.82, 0.71], [0.54, 0.64], [0.44, 0.42]], 0.16, side * 0.6, 0.012);
  }
  c.lamp(AMBER, 0.08, 0.08, 0.36, 0.76, -1.16, 0.08).add(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.76, -1.22), HEAD, FINISH.lamp);
  c.add(new THREE.TorusGeometry(0.104, 0.014, 6, 14).translate(0, 0.76, -1.235), STEEL, FINISH.chrome);
  // Mudguard and fork over the front wheel
  c.outline(green, FINISH.paint, [[-1.3, 0.36], [-1.22, 0.5], [-1.02, 0.56], [-0.8, 0.5], [-0.72, 0.36], [-0.78, 0.36], [-0.84, 0.46], [-1.02, 0.51], [-1.18, 0.46], [-1.24, 0.36]], 0.2, 0, 0.01);
  c.box(STEEL, FINISH.chrome, 1.2, 0.04, 0.04, 0, 0.3, 1.32).pair(STEEL, FINISH.chrome, 0.03, 0.03, 0.12, 0.4, 0.33, 1.27);
  c.plate(0.4, 0.14, 0.6, 1.285, 0, true).plate(0.32, 0.1, 0.58, -1.29, 0, true);
  c.tube(0x1a1c1e, FINISH.matte, 0.018, [-0.3, 1.02, -0.56], [0, 0.98, -0.62], [0.3, 1.02, -0.56]);
  c.wheel('scooter', 0, -1.0, 0.25, 0.12);
  c.sitter(0, 0.79, -0.14, 0x5f7f9b, 0x4a3b32, 1, 0.4, 0.05, { size: 0.9, spread: 0.28, hands: 0.3, beard: true }).sitter(0.27, 0.84, 0.7, 0xb5523d, 0x2f3b4e, 2, 0.24, -0.08, { size: 0.86, hands: 0.08, woman: true });
  return c.finish();
}

/** Battery "easy bike": open sides, a row of seats facing each other, a thin roof on posts. */
function easyBike(): TrafficModel {
  const c = new Coachwork();
  c.skin({
    stations: [st(-1.33, 0.66, 0.02, 0.34, 0.42, 0.34), st(-1.28, 0.78, 0.04, 0.46, 0.54, 0.28), st(-1.14, 0.93, 0.05, 0.55, 0.61, 0.25), st(-0.98, 1.0, 0.04, 0.58, 0.64, 0.25), st(-0.88, 1.01, 0.03, 0.58, 0.65, 0.25)],
    belt: () => 0.82, screens: [], lower: TRIM,
  });
  c.outline(null, FINISH.paint, [[-0.9, 0.26], [1.2, 0.26], [1.3, 0.38], [1.3, 0.92], [1.22, 0.92], [1.16, 0.5], [-0.78, 0.42], [-0.86, 1.0], [-0.9, 1.0]], 1.3, 0, 0.025);
  c.box(0x3a3d40, FINISH.chrome, 1.24, 0.03, 1.94, 0, 0.44, 0.18);
  c.slab(0x9c1f3f, FINISH.matte, 1.14, 0.12, 0.42, 0, 0.8, 0.94, 0.05).slab(0x9c1f3f, FINISH.matte, 1.14, 0.42, 0.1, 0, 1.06, 1.2, 0.05, -0.08).box(null, FINISH.paint, 1.14, 0.32, 0.38, 0, 0.6, 0.96);
  c.slab(0x9c1f3f, FINISH.matte, 1.14, 0.12, 0.34, 0, 0.8, -0.12, 0.05).box(null, FINISH.paint, 1.14, 0.32, 0.3, 0, 0.6, -0.12).slab(0x26292c, FINISH.matte, 0.7, 0.12, 0.34, 0, 0.8, -0.5, 0.05);
  c.tube(STEEL, FINISH.chrome, 0.014, [-0.57, 1.04, -0.88], [0.57, 1.04, -0.88]);
  c.tube(STEEL, FINISH.chrome, 0.02, [-0.58, 1.0, -0.9], [-0.56, 1.4, -0.8], [-0.55, 1.68, -0.74]).tube(STEEL, FINISH.chrome, 0.02, [0.58, 1.0, -0.9], [0.56, 1.4, -0.8], [0.55, 1.68, -0.74]);
  const roof = new THREE.Shape();
  roof.moveTo(-0.68, 0).quadraticCurveTo(-0.66, 0.1, -0.42, 0.12).lineTo(0.42, 0.12).quadraticCurveTo(0.66, 0.1, 0.68, 0).lineTo(0.64, -0.02).lineTo(-0.64, -0.02).closePath();
  c.add(toCreasedNormals(new THREE.ExtrudeGeometry(roof, { depth: 2.18, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 5 }).translate(0, 1.7, -0.9), 0.7), null, FINISH.paint);
  c.box(0xf2c437, FINISH.paint, 1.36, 0.035, 2.2, 0, 1.675, 0.2);
  for (const side of [-1, 1]) {
    for (const z of [-0.3, 0.42, 1.24]) c.tube(STEEL, FINISH.chrome, 0.016, [side * 0.62, 0.6, z], [side * 0.61, 1.68, z]);
    c.tube(STEEL, FINISH.chrome, 0.013, [side * 0.62, 1.05, 0.44], [side * 0.62, 1.05, 1.22]).tube(STEEL, FINISH.chrome, 0.01, [side * 0.56, 1.1, -0.88], [side * 0.74, 1.24, -0.94]);
    c.slab(BLACK, FINISH.matte, 0.12, 0.1, 0.03, side * 0.77, 1.28, -0.95, 0.012).box(0xf2c437, FINISH.paint, 0.012, 0.05, 1.9, side * 0.662, 0.52, 0.2);
    // Fringe of tassels along the roof
    for (let i = 0; i < 9; i++) c.box([0xe23d5b, 0x2fb5c9, 0xf2c437, 0x4fae52][i % 4], FINISH.matte, 0.012, 0.07, 0.1, side * 0.68, 1.63, -0.72 + i * 0.22);
    c.wheel('scooter', side * 0.6, 0.84, 0.25, 0.12);
  }
  c.lamp(HEAD, 0.17, 0.12, 0.34, 0.76, -1.27, 0.08).lamp(AMBER, 0.06, 0.1, 0.49, 0.76, -1.22, 0.08).lamp(RED, 0.1, 0.12, 0.54, 0.76, 1.32, 0.03);
  c.plate(0.42, 0.14, 0.62, 1.335).box(STEEL, FINISH.chrome, 1.1, 0.04, 0.05, 0, 0.36, -1.36);
  c.tube(0x1a1c1e, FINISH.matte, 0.016, [-0.32, 1.06, -0.72], [0, 1.0, -0.78], [0.32, 1.06, -0.72]).wheel('scooter', 0, -1.02, 0.25, 0.11);
  c.sitter(0, 0.86, -0.42, 0xf0eee6, 0x3d7a57, 0, 0.32, 0.04, { size: 0.88, spread: 0.28, hands: 0.3 });
  c.sitter(-0.3, 0.86, 0.94, 0x3f6ea0, 0x2c2f38, 1, 0.22, -0.06, { size: 0.88, hands: 0.08, beard: true }).sitter(0.28, 0.86, 0.94, 0xc25b86, 0x8d3560, 2, 0.2, -0.06, { size: 0.86, hands: 0.08, woman: true });
  return c.finish();
}

/** Cycle rickshaw with its painted hood folded up. */
function cycleRickshaw(): TrafficModel {
  const c = new Coachwork();
  const frame = 0x23282d;
  c.tube(frame, FINISH.paint, 0.022, [0, 0.86, -0.82], [0, 0.45, -0.3], [0, 0.4, 0.14]).tube(frame, FINISH.paint, 0.022, [0, 0.8, -0.78], [0, 0.84, -0.24]).tube(frame, FINISH.paint, 0.02, [0, 0.38, -0.2], [0, 0.92, -0.24]);
  c.tube(STEEL, FINISH.chrome, 0.016, [-0.045, 0.34, -1.05], [-0.045, 0.72, -0.9], [0, 0.96, -0.8]).tube(STEEL, FINISH.chrome, 0.016, [0.045, 0.34, -1.05], [0.045, 0.72, -0.9], [0, 0.96, -0.8]);
  c.tube(STEEL, FINISH.chrome, 0.014, [-0.27, 1.02, -0.62], [-0.18, 1.06, -0.76], [0, 1.0, -0.8], [0.18, 1.06, -0.76], [0.27, 1.02, -0.62]).slab(0x3a2a22, FINISH.matte, 0.2, 0.07, 0.26, 0, 0.95, -0.24, 0.03);
  c.add(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 14).rotateZ(Math.PI / 2).translate(0.07, 0.38, -0.2), STEEL, FINISH.chrome).box(STEEL, FINISH.chrome, 0.3, 0.02, 0.09, 0, 0.36, -0.28);
  for (const side of [-1, 1]) {
    c.tube(frame, FINISH.paint, 0.018, [side * 0.42, 0.46, 0.0], [side * 0.42, 0.44, 1.0]);
    // Curved mudguards with a coloured rim
    c.outline(0xc7282f, FINISH.paint, [[0.1, 0.62], [0.2, 0.75], [0.42, 0.84], [0.66, 0.82], [0.88, 0.7], [0.98, 0.54], [0.94, 0.53], [0.84, 0.66], [0.64, 0.77], [0.43, 0.79], [0.23, 0.71], [0.14, 0.6]], 0.12, side * 0.54, 0.01);
    c.tube(0xf3c43a, FINISH.paint, 0.012, [side * 0.61, 0.62, 0.1], [side * 0.61, 0.84, 0.42], [side * 0.61, 0.7, 0.88], [side * 0.61, 0.54, 0.98]);
    c.tube(STEEL, FINISH.chrome, 0.013, [side * 0.44, 0.78, 0.2], [side * 0.48, 1.04, 0.26], [side * 0.48, 1.06, 0.72]).wheel('cycle', side * 0.55, 0.53, 0.4, 0.05);
  }
  c.slab(0x1c6fa3, FINISH.paint, 0.92, 0.3, 0.6, 0, 0.62, 0.52, 0.04).box(0xf3c43a, FINISH.paint, 0.94, 0.03, 0.62, 0, 0.75, 0.52).slab(0x1c6fa3, FINISH.paint, 0.86, 0.04, 0.5, 0, 0.42, -0.02, 0.015);
  c.slab(0xb0243c, FINISH.matte, 0.84, 0.1, 0.44, 0, 0.82, 0.48, 0.04).slab(0xb0243c, FINISH.matte, 0.84, 0.44, 0.09, 0, 1.06, 0.76, 0.04, -0.14);
  // Hood: ribs with the painted canvas stretched over them
  const hood = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI);
  const arc = (a: number, r = 1): [number, number, number][] => [-1, -0.72, 0, 0.72, 1].map((k) => {
    const rise = Math.sqrt(1 - Math.min(1, Math.abs(k)) ** 2.6);
    return [k * 0.49 * r, 1.04 + rise * 0.72 * Math.cos(a) * r, 0.62 - rise * 0.72 * Math.sin(a) * r];
  });
  hood.dispose();
  const ribs = [-0.62, -0.3, 0.05, 0.42, 0.78].map((a) => arc(a));
  const cloth: number[] = [];
  for (let i = 0; i + 1 < ribs.length; i++) for (let k = 0; k < 4; k++) {
    const [p, q, r, s] = [ribs[i][k], ribs[i][k + 1], ribs[i + 1][k + 1], ribs[i + 1][k]];
    for (const tri of [[p, q, r], [p, r, s], [r, q, p], [s, r, p]]) for (const corner of tri) cloth.push(...corner);
  }
  const canvas = new THREE.BufferGeometry();
  canvas.setAttribute('position', new THREE.Float32BufferAttribute(cloth, 3));
  canvas.computeVertexNormals();
  c.add(canvas, null, FINISH.matte);
  ribs.forEach((rib, i) => c.tube([0xf3c43a, 0xe23d5b][i % 2], FINISH.paint, 0.012, ...rib));
  // Painted tin plate at the back
  c.slab(0xf0e3bd, FINISH.paint, 0.8, 0.26, 0.02, 0, 0.56, 0.84, 0.008).slab(0xc7282f, FINISH.paint, 0.66, 0.16, 0.02, 0, 0.56, 0.852, 0.006).slab(0x2c9a63, FINISH.paint, 0.3, 0.08, 0.02, 0, 0.56, 0.862, 0.004);
  c.wheel('cycle', 0, -1.05, 0.36, 0.045);
  c.sitter(0, 0.96, -0.24, 0x7e9c8d, 0x5a6b87, 0, 0.42, 0.26, { spread: 0.25, hands: 0.14, shin: -1.1 }).sitter(0, 0.8, 0.52, 0xd8c64a, 0x36506b, 2, 0.22, -0.06, { hands: 0.08, woman: true });
  return c.finish();
}

/** 125 cc commuter motorcycle with a helmeted rider. */
function motorcycle(): TrafficModel {
  const c = new Coachwork();
  c.tube(0x1a1c1f, FINISH.paint, 0.022, [0, 0.86, -0.46], [0, 0.5, -0.32], [0, 0.32, -0.05], [0, 0.34, 0.24], [0, 0.72, 0.42]).tube(0x1a1c1f, FINISH.paint, 0.022, [0, 0.84, -0.44], [0, 0.76, 0.1], [0, 0.78, 0.72]);
  c.add(new THREE.CapsuleGeometry(0.135, 0.28, 4, 12).scale(1, 0.86, 1).rotateX(Math.PI / 2).translate(0, 0.86, -0.18), null, FINISH.paint);
  c.slab(0x17181a, FINISH.matte, 0.25, 0.09, 0.66, 0, 0.86, 0.38, 0.04).outline(null, FINISH.paint, [[0.1, 0.66], [0.72, 0.76], [0.78, 0.86], [0.12, 0.82]], 0.24, 0, 0.03).outline(null, FINISH.paint, [[-0.12, 0.6], [0.2, 0.58], [0.16, 0.74], [-0.1, 0.76]], 0.26, 0, 0.02);
  c.slab(0x3b3e42, FINISH.chrome, 0.24, 0.24, 0.28, 0, 0.42, -0.04, 0.04);
  for (let i = 0; i < 5; i++) c.box(0x6d7278, FINISH.chrome, 0.2, 0.014, 0.2, 0, 0.57 + i * 0.03, -0.12);
  c.tube(STEEL, FINISH.chrome, 0.02, [0.06, 0.6, -0.24], [0.09, 0.36, -0.3], [0.13, 0.26, -0.05], [0.14, 0.27, 0.3]).tube(0x2a2c2f, FINISH.chrome, 0.045, [0.15, 0.28, 0.28], [0.17, 0.36, 0.86]);
  for (const side of [-1, 1]) {
    c.tube(STEEL, FINISH.chrome, 0.02, [side * 0.09, 0.3, -0.74], [side * 0.09, 0.94, -0.5]).tube(0x23262a, FINISH.matte, 0.016, [side * 0.09, 0.3, 0.68], [side * 0.1, 0.36, 0.2]).tube(STEEL, FINISH.chrome, 0.026, [side * 0.12, 0.32, 0.62], [side * 0.12, 0.72, 0.5]);
    c.tube(BLACK, FINISH.matte, 0.007, [side * 0.22, 1.04, -0.42], [side * 0.29, 1.2, -0.46]).slab(BLACK, FINISH.matte, 0.1, 0.07, 0.02, side * 0.3, 1.23, -0.46, 0.01).lamp(AMBER, 0.05, 0.05, 0.16, 0.82, -0.6, 0.05).lamp(AMBER, 0.05, 0.05, 0.13, 0.76, 0.86, 0.05);
  }
  c.tube(0x1a1c1f, FINISH.matte, 0.014, [-0.34, 1.0, -0.36], [-0.12, 1.02, -0.5], [0.12, 1.02, -0.5], [0.34, 1.0, -0.36]);
  c.outline(null, FINISH.paint, [[-0.99, 0.5], [-0.86, 0.62], [-0.68, 0.64], [-0.5, 0.56], [-0.52, 0.53], [-0.68, 0.6], [-0.84, 0.58], [-0.96, 0.48]], 0.13, 0, 0.008).outline(0x17181a, FINISH.matte, [[0.5, 0.64], [0.72, 0.66], [0.94, 0.58], [0.92, 0.55], [0.72, 0.62], [0.52, 0.6]], 0.14, 0, 0.008);
  c.slab(null, FINISH.paint, 0.24, 0.24, 0.12, 0, 0.9, -0.62, 0.05, -0.2).slab(HEAD, FINISH.lamp, 0.17, 0.14, 0.05, 0, 0.88, -0.69, 0.03, -0.2).slab(RED, FINISH.lamp, 0.14, 0.08, 0.05, 0, 0.82, 0.8, 0.02);
  c.plate(0.2, 0.14, 0.62, 0.95, -0.3).wheel('moto', 0, -0.74, 0.3, 0.1).wheel('moto', 0, 0.68, 0.3, 0.12);
  c.sitter(0, 0.92, 0.2, 0x35506e, 0x2a2e36, 1, 0.54, 0.22, { spread: 0.31, hands: 0.15, shin: -1.7 });
  c.add(new THREE.SphereGeometry(0.143, 14, 10).scale(0.95, 1.05, 1.06).translate(0, 1.695, 0.03), null, FINISH.paint).slab(GLASS, FINISH.glass, 0.22, 0.12, 0.06, 0, 1.685, -0.095, 0.03);
  c.lamps.push({ turn: false, side: 0, x: 0, y: 0.82, z: 0.83, w: 0.13, h: 0.07 });
  return c.finish();
}

/** Thana patrol: a dark blue single-cab pickup with a black tarpaulin over the officers in the back. */
function policePickup(): TrafficModel {
  const c = new Coachwork();
  const [NAVY, KHAKI, CANVAS] = [0x141d36, 0x9c8455, 0x17191c];
  const wheels = [{ y: 0.35, z: -1.42 }];
  c.skin({
    stations: [
      st(-2.3, 0.84, 0.02, 0.62, 0.7, 0.4), st(-2.25, 0.93, 0.03, 0.7, 0.79, 0.34), st(-2.05, 0.98, 0.03, 0.73, 0.82, 0.31), st(-1.6, 1.02, 0.03, 0.74, 0.83, 0.3),
      st(-1.1, 1.06, 0.03, 0.74, 0.835, 0.3), st(-0.82, 1.32, 0.04, 0.69, 0.835, 0.3), st(-0.52, 1.58, 0.05, 0.64, 0.835, 0.3), st(-0.25, 1.64, 0.05, 0.635, 0.835, 0.3),
      st(0.12, 1.64, 0.05, 0.635, 0.835, 0.3), st(0.2, 1.58, 0.05, 0.63, 0.83, 0.3),
    ],
    belt: () => 1.02, back: true, glass: [[-0.8, -0.5], [-0.46, 0.06]], screens: [[-1.1, -0.52]], gaps: [-0.98, 0.1], wheels, arch: 0.42,
  });
  c.slab(BLACK, FINISH.matte, 1.02, 0.17, 0.05, 0, 0.77, -2.3).headlight(0.61, 0.77, -2.27, 0.24, 0.16);
  for (let i = 0; i < 4; i++) c.box(0x3a3e42, FINISH.matte, 1.0, 0.012, 0.05, 0, 0.71 + i * 0.04, -2.31);
  c.slab(STEEL, FINISH.chrome, 1.62, 0.13, 0.1, 0, 0.48, -2.34, 0.04).plate(0.5, 0.11, 0.48, -2.4);
  // Wire guard over the windscreen
  for (let i = 0; i <= 6; i++) c.tube(BLACK, FINISH.matte, 0.006, [-0.66 + i * 0.22, 1.12, -1.1], [-0.62 + i * 0.207, 1.64, -0.55]);
  for (let i = 0; i <= 4; i++) c.tube(BLACK, FINISH.matte, 0.006, [-0.66, 1.12 + i * 0.13, -1.1 + i * 0.1375], [0.66, 1.12 + i * 0.13, -1.1 + i * 0.1375]);
  // Load bed
  c.box(TRIM, FINISH.matte, 1.5, 0.1, 2.3, 0, 0.6, 1.4).box(0x2b2d30, FINISH.matte, 1.6, 0.03, 2.2, 0, 0.7, 1.4).box(0x08090a, FINISH.matte, 1.2, 0.3, 1.0, 0, 0.42, 1.4);
  c.slab(null, FINISH.paint, 1.66, 0.42, 0.06, 0, 0.86, 0.29).slab(null, FINISH.paint, 1.66, 0.42, 0.06, 0, 0.86, 2.5);
  for (const side of [-1, 1]) {
    c.slab(null, FINISH.paint, 0.06, 0.42, 2.26, side * 0.83, 0.86, 1.4).box(BLACK, FINISH.matte, 0.03, 0.03, 2.2, side * 0.865, 0.72, 1.4);
    c.slab(null, FINISH.paint, 0.2, 0.05, 0.86, side * 0.79, 0.75, 1.42, 0.02).box(BLACK, FINISH.matte, 0.16, 0.24, 0.03, side * 0.76, 0.42, 1.95);
    c.box(0x4a3a2a, FINISH.matte, 0.34, 0.05, 1.9, side * 0.6, 1.0, 1.42);
    c.slab(null, FINISH.paint, 0.15, 0.14, 0.08, side * 0.95, 1.13, -0.84, 0.03).box(0xb8c6cf, FINISH.chrome, 0.12, 0.1, 0.01, side * 0.95, 1.13, -0.795);
    c.slab(BLACK, FINISH.matte, 0.03, 0.035, 0.15, side * 0.858, 0.94, -0.02, 0.012);
    for (const z of [-1.42, 1.42]) c.wheel('car', side * 0.74, z, 0.35, 0.21);
    for (const z of [0.34, 1.4, 2.46]) c.tube(0x3a3e42, FINISH.matte, 0.016, [side * 0.8, 1.05, z], [side * 0.8, 1.82, z], [side * 0.5, 1.95, z], [0, 1.99, z]);
  }
  // Tarpaulin over three hoops, sagging between them, rolled up at the back
  const sheet = new THREE.PlaneGeometry(1, 1, 14, 8);
  const p = sheet.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [p.getX(i) + 0.5, p.getY(i) + 0.5];
    const a = (u - 0.5) * 2;
    const sag = Math.abs(Math.sin(v * Math.PI * 2)) * 0.025;
    const over = THREE.MathUtils.smoothstep(Math.abs(a), 0.35, 0.62);
    const x = Math.sign(a) * Math.min(0.85, Math.abs(a) * 1.5);
    const y = Math.abs(a) < 0.6 ? 2.02 - 0.16 * over - sag : 1.84 - (Math.abs(a) - 0.6) / 0.4 * 0.84;
    p.setXYZ(i, x - Math.sign(a) * sag * over, y, 0.24 + v * 2.26);
  }
  sheet.computeVertexNormals();
  const under = sheet.clone();
  under.index!.array.reverse();
  under.computeVertexNormals();
  c.add(sheet, CANVAS).add(under.translate(0, -0.012, 0), 0x0c0d0f);
  c.tube(CANVAS, FINISH.matte, 0.045, [-0.78, 1.84, 2.5], [-0.45, 1.95, 2.5], [0.45, 1.95, 2.5], [0.78, 1.84, 2.5]);
  // Four officers on the benches, facing each other
  for (const side of [-1, 1]) for (const [i, z] of [0.95, 1.95].entries()) {
    seatedPerson({ shirt: NAVY, pants: KHAKI, skin: SKIN[(i + (side > 0 ? 1 : 0)) % 3], helmet: true }, { reach: 0.34, lean: -0.05, hands: 0.12, seat: 1.3, shin: -1.3, size: 0.92 },
      (geometry, tint) => c.add(geometry.rotateY(side * Math.PI / 2).translate(side * 0.62, 1.08, z), tint));
  }
  c.dash(1.02, -0.72, 1.3, 0.36).seat(0.36, 0.68, -0.18).seat(-0.36, 0.68, -0.18);
  c.sitter(0.36, 0.68, -0.2, NAVY, KHAKI, 1, 0.36, -0.06, DRIVING).sitter(-0.36, 0.68, -0.2, NAVY, KHAKI, 0, 0.24, -0.06, { ...DRIVING, hands: 0.08 });
  c.slab(STEEL, FINISH.chrome, 1.1, 0.03, 0.2, 0, 1.69, -0.2, 0.01).slab(0x15306e, FINISH.glass, 0.5, 0.11, 0.2, -0.28, 1.76, -0.2, 0.04).slab(0x6e1519, FINISH.glass, 0.5, 0.11, 0.2, 0.28, 1.76, -0.2, 0.04);
  for (const side of [-1, 1]) c.lamps.push({ turn: false, beacon: true, side, x: side * 0.28, y: 1.76, z: -0.2, w: 0.52, h: 0.125 });
  c.lamp(RED, 0.1, 0.16, 0.74, 0.62, 2.53, 0.05).lamp(AMBER, 0.1, 0.07, 0.62, 0.62, 2.53, 0.05).lamp(AMBER, 0.1, 0.06, 0.66, 0.6, -2.29, 0.06).plate(0.46, 0.11, 0.6, 2.545);
  return c.finish();
}

const signMaterial = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
let signs: THREE.BufferGeometry | undefined;

/** The white lettering of the patrol pickup. */
export function policeSigns(): THREE.Mesh {
  if (!signs) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [512, 256];
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f2f4f2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 62px "Noto Sans Bengali", "Nirmala UI", Vrinda, sans-serif';
    ctx.fillText('কোতোয়ালি থানা, যশোর', 256, 64, 490);
    ctx.font = '700 92px "Noto Sans Bengali", "Nirmala UI", Vrinda, sans-serif';
    ctx.fillText('পুলিশ', 128, 192, 240);
    ctx.font = '800 76px Arial, sans-serif';
    ctx.fillText('POLICE', 384, 192, 244);
    signMaterial.map = new THREE.CanvasTexture(canvas);
    signMaterial.map.colorSpace = THREE.SRGBColorSpace;
    signMaterial.map.anisotropy = 4;
    const sign = (w: number, h: number, [u0, v0, u1, v1]: [number, number, number, number], yaw: number, x: number, y: number, z: number) => {
      const plane = new THREE.PlaneGeometry(w, h);
      const uv = plane.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
      return plane.rotateY(yaw).translate(x, y, z);
    };
    const [thana, bangla, english] = [[0, 0.5, 1, 1], [0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5]] as [number, number, number, number][];
    signs = mergeGeometries([
      ...[-1, 1].flatMap((side) => [
        sign(0.86, 0.215, thana, side * Math.PI / 2, side * 0.862, 0.72, -0.44), sign(0.9, 0.45, english, side * Math.PI / 2, side * 0.865, 0.9, 1.4),
        sign(1.1, 0.55, bangla, side * Math.PI / 2, side * 0.858, 1.42, 1.4),
      ]),
      sign(0.9, 0.45, english, 0, 0, 0.87, 2.535),
    ])!;
  }
  const mesh = new THREE.Mesh(signs, signMaterial);
  mesh.userData.sign = true;
  return mesh;
}

export const HAND_BUILT = {
  police: policePickup, sedan: saloon, suv, van: () => microbus(), ambulance: () => microbus(true), truck: lorry, bus: coach, cng: autoRickshaw, easybike: easyBike, rickshaw: cycleRickshaw, bike: motorcycle,
};

/** One wheel of radius 1 and width 1 around the X axis. */
export function wheelGeometry(kind: WheelKind): THREE.BufferGeometry {
  const c = new Coachwork();
  const lathe = (points: [number, number][], tint: number, finish: Finish, segments = 22) =>
    c.add(new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(r, x)), segments).rotateZ(-Math.PI / 2), tint, finish);
  const cycle = kind === 'cycle';
  const rim = cycle ? 0.9 : kind === 'moto' ? 0.76 : kind === 'heavy' ? 0.62 : kind === 'scooter' ? 0.55 : 0.68;
  lathe([[rim, 0.46], [rim + (1 - rim) * 0.6, 0.5], [0.975, 0.4], [1, 0.22], [1, -0.22], [0.975, -0.4], [rim + (1 - rim) * 0.6, -0.5], [rim, -0.46]].reverse() as [number, number][], TYRE, FINISH.matte, cycle ? 28 : 22);
  if (cycle || kind === 'moto') {
    lathe([[rim - 0.05, 0.36], [rim, 0.42], [rim, -0.42], [rim - 0.05, -0.36], [rim - 0.05, 0.36]].reverse() as [number, number][], STEEL, FINISH.chrome, 28);
    const spokes = cycle ? 14 : 5;
    for (let i = 0; i < spokes; i++) {
      const spoke = cycle ? new THREE.BoxGeometry(0.16, rim, 0.012) : new THREE.BoxGeometry(0.4, rim, 0.13);
      c.add(spoke.translate(cycle ? (i % 2 ? 0.14 : -0.14) : 0, rim / 2, 0).rotateX((i / spokes) * Math.PI * 2), cycle ? 0xc3c8cb : 0x2b2d30, FINISH.chrome);
    }
    c.add(new THREE.CylinderGeometry(cycle ? 0.07 : 0.2, cycle ? 0.07 : 0.2, 0.9, 10).rotateZ(Math.PI / 2), STEEL, FINISH.chrome);
  } else {
    for (const side of [-1, 1]) {
      const flip = (points: [number, number][]) => (side > 0 ? points.map(([r, x]) => [r, x] as [number, number]).reverse() : points.map(([r, x]) => [r, -x] as [number, number]));
      if (kind === 'car') {
        lathe(flip([[0, 0.2], [rim * 0.94, 0.2]]), 0x0e0f10, FINISH.matte);
        lathe(flip([[rim * 0.9, 0.3], [rim * 0.93, 0.44], [rim, 0.47]]), 0xb9bec2, FINISH.chrome);
        for (let i = 0; i < 5; i++) for (const lean of [-0.13, 0.13]) {
          c.add(new THREE.BoxGeometry(0.12, rim * 0.92, 0.1).translate(side * 0.38, rim * 0.48, 0).rotateX((i / 5) * Math.PI * 2 + lean), 0xb9bec2, FINISH.chrome);
        }
        lathe(flip([[0, 0.47], [0.13, 0.46], [0.17, 0.36]]), 0x8b9094, FINISH.chrome, 12);
      } else {
        const dish = kind === 'heavy' ? 0xd8b23a : 0xaeb4b8;
        lathe(flip([[0, 0.3], [0.2, 0.3], [0.26, 0.12], [rim * 0.8, 0.16], [rim * 0.92, 0.4], [rim, 0.46]]), dish, FINISH.paint);
        lathe(flip([[0, 0.46], [0.13, 0.44], [0.16, 0.28]]), 0x55595d, FINISH.chrome, 10);
        for (let i = 0; i < 8; i++) {
          c.add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 7).rotateZ(Math.PI / 2).translate(side * 0.17, rim * 0.66, 0).rotateX((i / 8) * Math.PI * 2), 0x0d0e0f, FINISH.matte);
        }
      }
    }
  }
  return c.finish().body;
}
