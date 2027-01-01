import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { encodePeople, RIG, type PackBody } from '../src/game/peoplePack';

/**
 * Turns the character pack into the walking people of the game: arms down, every point told which limb it belongs to, far
 * fewer triangles, and pictures in which skin, top and trousers are kept as plain shading so each person gets own colours.
 */
const log = (line: string) => { document.getElementById('log')!.textContent += `${line}\n`; };
const CELL = 512;
const [COLUMNS, ROWS] = [4, 3];

interface Texel { x: number; y: number; z: number; u: number; v: number; hue: number; sat: number; val: number; lum: number; r: number; g: number; b: number }
/** What a texel shows. An array is a colour of its own, multiplied with the shading. */
type Surface = 'skin' | 'shirt' | 'pants' | 'hair' | 'keep' | [number, number, number];
interface Character {
  index: number; name: string; triangles: number; paint: (t: Texel) => Surface;
  /** Where printing or other cloth has to disappear: no shading at all. */
  plain?: (t: Texel) => boolean;
  /** How much of the cloth's own pattern stays, 0.62 by default. */
  relief?: number;
  /** Lifts a face that came out too dark. */
  glow?: number;
  /** Nothing on top of the head comes out further than this, which takes the peak off a cap. */
  front?: number;
  /** Left out, because cloth is over it. */
  without?: (x: number, y: number, u: number, v: number) => boolean;
}

const BLACK: [number, number, number] = [0.016, 0.014, 0.013];
const isSkin = ({ hue, sat }: Texel) => sat > 0.2 && (hue < 42 || hue > 345);
const inside = (t: Texel, u0: number, v0: number, u1: number, v1: number) => t.u > u0 && t.u < u1 && t.v > v0 && t.v < v1;

/** Uniform cloth of the officers is a dark violet; belt, radio and shoes are greyer. */
const officer = (t: Texel): Surface => {
  if ((t.y > 1.47 && t.y < 1.72 || Math.abs(t.x) > 0.3) && isSkin(t) && t.val > 0.25) return 'skin';
  if (t.y < 0.1 || (t.y > 0.93 && t.y < 1.035) || (t.y > 0.75 && t.y < 1.05 && Math.abs(t.x) > 0.185)) return 'keep';
  if (t.y < 0.93) return 'pants';
  if (t.y > 1.73 || t.y < 1.5) return t.val < 0.3 ? 'shirt' : 'keep';
  return t.sat > 0.25 && t.val < 0.45 ? 'hair' : 'keep';
};
const VEST: [number, number, number] = [0.05, 0.05, 0.055];
const BLAZER: [number, number, number] = [0.075, 0.062, 0.052];

const CHARACTERS: Character[] = [
  { index: 0, name: 'cap', triangles: 2300, plain: (t) => t.y > 1.62, front: -0.108, paint: (t) => {
    if (t.y > 1.7 || (t.y > 1.62 && t.val < 0.3 && t.sat > 0.1 && (t.hue > 335 || t.hue < 12))) return [0.72, 0.71, 0.67]; // the beanie becomes a prayer cap
    if (t.y > 1.48 || Math.abs(t.x) > 0.66) return isSkin(t) ? 'skin' : t.y > 1.58 ? 'keep' : 'shirt';
    if (t.y < 0.1) return 'keep';
    return t.y > 0.97 || (t.y > 0.82 && t.val > 0.42) ? 'shirt' : 'pants';
  } },
  { index: 2, name: 'vest', triangles: 2400, paint: (t) => {
    const collar = t.y > 1.42 && Math.abs(t.x) > 0.045 && Math.abs(t.x) < 0.17;
    if (!collar && t.hue > 60 && t.hue < 200 && t.sat > 0.15 && t.y > 0.83 && t.y < 1.58) return 'shirt';
    if (t.y > 1.56 || Math.abs(t.x) > 0.68) return 'skin';
    if (t.y > 1.44 && Math.abs(t.x) < 0.14) return isSkin(t) && t.val > 0.42 ? 'skin' : VEST;
    if (t.y < 0.11) return 'keep';
    if (t.y > 0.83 && t.val > 0.36) return VEST;
    return t.y > 0.95 ? (t.val > 0.25 ? VEST : 'shirt') : 'pants';
  } },
  { index: 3, name: 'jacket', triangles: 2300, relief: 0.3, paint: (t) => {
    if (Math.abs(t.x) > 0.66) return isSkin(t) && t.val > 0.4 ? 'skin' : 'shirt';
    if (t.y > 1.5 && Math.abs(t.x) < 0.12 && t.sat > 0.28 && isSkin(t)) return t.val < 0.3 ? 'hair' : 'skin';
    if (t.y > 1.6) return 'hair';
    if (t.y < 0.1) return 'keep';
    if (t.y > 0.98) return t.val < 0.36 || Math.abs(t.x) > 0.12 ? 'shirt' : 'keep';
    return t.y > 0.9 && t.val < 0.27 ? 'shirt' : 'pants';
  } },
  { index: 4, name: 'blazer', triangles: 2400, plain: (t) => t.y > 0.9 && t.y < 1.05 && Math.abs(t.x) < 0.13, paint: (t) => {
    if (Math.abs(t.x) > 0.68) return t.sat > 0.22 ? 'skin' : 'shirt';
    if (t.y > 1.54) return 'skin';
    if (t.y > 1.46 && Math.abs(t.x) < 0.12) return t.sat > 0.3 && t.val > 0.5 ? 'skin' : t.val > 0.4 && t.sat < 0.2 ? 'shirt' : BLAZER;
    if (t.y < 0.1) return 'keep';
    if (t.hue < 45 && t.sat > 0.25 && t.val > 0.38) return BLAZER;
    if (t.y > 0.9) return t.val > 0.4 || (t.y < 1.05 && Math.abs(t.x) < 0.13) ? 'shirt' : BLAZER;
    return 'pants';
  } },
  { index: 14, name: 'hoodie', triangles: 2400, paint: (t) => {
    if (Math.abs(t.x) > 0.7 && (t.hue < 45 || t.hue > 330) && t.sat > 0.1) return 'skin';
    if (t.y > 1.52 && Math.abs(t.x) < 0.11 && (t.hue < 45 || t.hue > 330) && t.sat > 0.14 && t.val > 0.18) return 'skin';
    if (t.y > 1.6) return 'hair';
    if (t.y < 0.1) return 'keep';
    return t.y > 0.92 ? 'shirt' : 'pants';
  } },
  { index: 5, name: 'kameez', triangles: 2400, glow: 1.4, plain: (t) => t.y < 0.5, paint: (t) => {
    if (inside(t, 0.25, 0.5, 0.5, 1)) return 'hair';
    if (t.y < 0.06) return 'keep';
    if (t.y < 0.5) return 'pants'; // rolled-up jeans become full trousers
    if (t.u < 0.25) return t.y < 1.35 || t.val > 0.32 ? 'skin' : 'hair';
    if (t.y > 1.36 && t.val > 0.33 && Math.abs(t.x) < 0.14) return 'pants'; // scarf as an orna
    return t.y > 0.78 && !(t.hue > 190 && t.hue < 235 && t.sat > 0.45) ? 'shirt' : 'pants';
  } },
  { index: 6, name: 'saree', triangles: 2400, without: (x, y, u, v) => u < 0.5 && v < 0.5 && y > 0.4 && y < 1.42 && Math.abs(x) < 0.19, plain: (t) => t.y > 1.0 && t.y < 1.45 && Math.abs(t.x) < 0.15, paint: (t) => {
    if (inside(t, 0.5, 0, 1, 0.45) && t.y > 1.3 && t.hue < 45) return 'hair';
    if (t.u < 0.5 && isSkin(t)) return 'skin';
    if (t.y < 0.06) return 'keep';
    if (t.y < 0.9) return 'pants';
    // The end of the saree runs from the right hip over the left shoulder, front and back
    const edge = 0.15 - (t.y - 1.05) * 0.4 - t.x;
    if (Math.abs(t.x) > 0.24 || edge < 0) return 'shirt';
    return edge < 0.022 ? [0.46, 0.3, 0.07] : 'pants';
  } },
  { index: 7, name: 'orna', triangles: 2500, glow: 1.3, without: (x, y, u, v) => u < 0.5 && v > 0.25 && y > 0.12 && y < 1.4 && Math.abs(x) < 0.5, plain: (t) => inside(t, 0, 0, 0.25, 0.25) && t.y > 1.25, paint: (t) => {
    if (t.y > 1.25 && inside(t, 0, 0, 0.25, 0.25)) return 'pants'; // long hair becomes an orna over the head
    if (t.u < 0.5 && t.v > 0.25) return 'skin';
    if (t.y < 0.09) return 'keep';
    return (t.u > 0.5 && t.v > 0.5) || t.y > 0.9 ? 'shirt' : 'pants';
  } },
  { index: 17, name: 'officer', triangles: 2600, paint: officer },
  { index: 19, name: 'policewoman', triangles: 2600, paint: officer },
];

const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toScreen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

const canvasOf = (w: number, h: number) => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  return canvas;
};
const colours = canvasOf(CELL * COLUMNS, CELL * ROWS);
const masks = canvasOf(CELL * COLUMNS, CELL * ROWS);

function put(cell: number, colour: Float32Array, mask: Float32Array): void {
  const [x, y] = [(cell % COLUMNS) * CELL, Math.floor(cell / COLUMNS) * CELL];
  for (const [canvas, values, screen] of [[colours, colour, true], [masks, mask, false]] as const) {
    const image = new ImageData(CELL, CELL);
    for (let i = 0; i < CELL * CELL; i++) {
      for (let k = 0; k < 3; k++) image.data[i * 4 + k] = Math.round(clamp(screen ? toScreen(values[i * 3 + k]) : values[i * 3 + k], 0, 1) * 255);
      image.data[i * 4 + 3] = 255;
    }
    canvas.getContext('2d')!.putImageData(image, x, y);
  }
}

/** Sorts every texel of the picture into skin, top, trousers or itself, and keeps only the shading of the first three. */
function paintCell(cell: number, character: Character, image: CanvasImageSource, p: Float32Array, uv: Float32Array, index: ArrayLike<number>): void {
  const canvas = canvasOf(CELL, CELL);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, CELL, CELL);
  const { data } = ctx.getImageData(0, 0, CELL, CELL);
  const surface: (Surface | undefined)[] = new Array(CELL * CELL);
  const light = new Float32Array(CELL * CELL * 3);
  const plain = new Uint8Array(CELL * CELL);
  const head = new Uint8Array(CELL * CELL);
  for (let i = 0; i < CELL * CELL; i++) for (let k = 0; k < 3; k++) light[i * 3 + k] = toLinear(data[i * 4 + k] / 255);
  const hsl = { h: 0, s: 0, l: 0 };
  const colour = new THREE.Color();
  for (let i = 0; i < index.length; i += 3) {
    const corner = [index[i], index[i + 1], index[i + 2]];
    const [[ax, ay], [bx, by], [cx, cy]] = corner.map((c) => [uv[c * 2] * CELL - 0.5, uv[c * 2 + 1] * CELL - 0.5]);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(CELL - 1, Math.ceil(Math.max(ay, by, cy))); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(CELL - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
        const b = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
        const c = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
        const a = 1 - b - c;
        const slack = -0.02;
        if (a < slack || b < slack || c < slack) continue;
        const at = y * CELL + x;
        const [r, g, bl] = [data[at * 4] / 255, data[at * 4 + 1] / 255, data[at * 4 + 2] / 255];
        colour.setRGB(r, g, bl, THREE.LinearSRGBColorSpace).getHSL(hsl, THREE.LinearSRGBColorSpace);
        const [max, min] = [Math.max(r, g, bl), Math.min(r, g, bl)];
        const place = (k: number) => p[corner[0] * 3 + k] * a + p[corner[1] * 3 + k] * b + p[corner[2] * 3 + k] * c;
        const texel: Texel = {
          x: place(0), y: place(1), z: place(2), u: (x + 0.5) / CELL, v: (y + 0.5) / CELL, r, g, b: bl,
          hue: hsl.h * 360, sat: max ? (max - min) / max : 0, val: max, lum: r * 0.3 + g * 0.59 + bl * 0.11,
        };
        surface[at] = character.paint(texel);
        plain[at] = character.plain?.(texel) ? 1 : 0;
        head[at] = texel.y > 1.5 ? 1 : 0;
      }
    }
  }
  const brightness = (i: number) => light[i * 3] * 0.2126 + light[i * 3 + 1] * 0.7152 + light[i * 3 + 2] * 0.0722;
  // The middle of each surface counts as its plain colour
  const middle = (kind: Surface, value: (i: number) => number) => {
    const all: number[] = [];
    for (let i = 0; i < surface.length; i++) if (surface[i] === kind && (kind !== 'skin' || head[i])) all.push(value(i));
    return all.sort((a, b) => a - b)[Math.floor(all.length * (kind === 'skin' ? 0.6 : 0.5))] || 0.1;
  };
  const own = new Map<Surface, number>();
  for (const kind of ['shirt', 'pants', 'hair'] as const) own.set(kind, middle(kind, brightness));
  const skin = [0, 1, 2].map((k) => middle('skin', (i) => light[i * 3 + k]));
  const skinLight = middle('skin', brightness);
  const custom = new Map<string, number>();
  for (const kind of new Set(surface.filter((s): s is [number, number, number] => Array.isArray(s)).map((s) => s.join()))) {
    const all: number[] = [];
    surface.forEach((s, i) => { if (Array.isArray(s) && s.join() === kind) all.push(brightness(i)); });
    custom.set(kind, all.sort((a, b) => a - b)[all.length >> 1]);
  }
  const out = new Float32Array(CELL * CELL * 3);
  const mask = new Float32Array(CELL * CELL * 3);
  for (let i = 0; i < surface.length; i++) {
    const kind = surface[i];
    if (!kind) continue;
    const write = (rgb: number[]) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = rgb[k]; };
    const lum = brightness(i);
    if (kind === 'shirt' || kind === 'pants') {
      const shade = plain[i] ? 0.5 : clamp((lum / own.get(kind)!) ** (character.relief ?? 0.62), 0.3, 1.4) * 0.5; // dark cloth exaggerates its folds
      write([shade, shade, shade]);
      mask[i * 3 + (kind === 'shirt' ? 0 : 1)] = 1;
    } else if (kind === 'skin') {
      // Beard, brows and stubble are dark against the skin and stay dark whatever the skin
      const dark = 1 - smooth(lum / skinLight * (character.glow ? 2 : 1), 0.16, 0.42);
      const grey = clamp(lum / skinLight, 0, 2);
      const glow = character.glow ?? 1;
      const tinted = skin.map((level, k) => clamp((light[i * 3 + k] / level * 0.4 + lum / skinLight * 0.6) * glow, 0, 1.9) * 0.5);
      write(tinted.map((value, k) => value * (1 - dark) + BLACK[k] * (0.6 + grey) * dark));
      mask[i * 3 + 2] = 1 - dark;
    } else if (kind === 'hair') {
      const shade = clamp(lum / own.get('hair')!, 0.3, 2.6);
      write(BLACK.map((value) => value * shade));
    } else if (kind === 'keep') write([light[i * 3], light[i * 3 + 1], light[i * 3 + 2]]);
    else {
      const shade = plain[i] ? 1 : clamp((lum / custom.get(kind.join())!) ** 0.6, 0.35, 1.3);
      write(kind.map((value) => value * shade));
    }
  }
  // Spread the edges outwards, so smaller sizes of the picture do not mix in the empty space
  const filled = Uint8Array.from(surface, (s) => (s ? 1 : 0));
  for (let pass = 0; pass < 10; pass++) {
    const before = filled.slice();
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const i = y * CELL + x;
      if (before[i]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, ny] = [x + dx, y + dy];
        const from = ny * CELL + nx;
        if (nx < 0 || ny < 0 || nx >= CELL || ny >= CELL || !before[from]) continue;
        for (let k = 0; k < 3; k++) { out[i * 3 + k] = out[from * 3 + k]; mask[i * 3 + k] = mask[from * 3 + k]; }
        filled[i] = 1;
        break;
      }
    }
  }
  put(cell, out, mask);
}

/** Cloth for the loose clothes, a quarter of a cell each: lungi, saree, kameez, panjabi. */
function paintCloth(cell: number): void {
  const out = new Float32Array(CELL * CELL * 3);
  const mask = new Float32Array(CELL * CELL * 3);
  const half = CELL / 2;
  const line = (value: number, from: number, to: number) => smooth(Math.abs((((value % 1) + 1) % 1) - 0.5), from, to);
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const i = (y * CELL + x) * 3;
    const which = (x < half ? 0 : 1) + (y < half ? 0 : 2);
    const u = (x % half) / half; // once round the body, the front in the middle
    const v = (y % half) / half; // from the waist down
    const front = Math.abs(u - 0.5);
    const fold = 1 + 0.1 * Math.sin(u * 62 + Math.sin(v * 5 + u * 9) * 1.3) * (0.35 + v * 0.65) + 0.05 * Math.sin(u * 23 + v * 7);
    let shade = 0.5 * fold;
    let [shirt, pants] = [0, 1];
    if (which > 1) shade *= 1.14; // upright cloth gets less light than the chest above it
    let own: [number, number, number] | null = null;
    if (which === 0) {
      const check = line(u * 14, 0.34, 0.46) + line(v * 11, 0.34, 0.46);
      shade *= 1 - 0.3 * Math.min(1.6, check);
      shade *= 1 - 0.25 * smooth(0.035 - front, 0, 0.035); // gathered in front
    } else if (which === 1) {
      shade *= 1 + 0.16 * Math.sin(u * 190) * smooth(0.14 - front, 0, 0.08); // pleats
      const stripe = smooth(v, 0.885, 0.895);
      if (stripe > 0.5) own = [0.46, 0.3, 0.07];
      if (v > 0.925 && v < 0.94) own = null;
      const sprig = Math.hypot(((u * 16 + (Math.floor(v * 14) % 2) * 0.5) % 1) - 0.5, (v * 14) % 1 - 0.5);
      if (v < 0.86 && sprig < 0.13) own = [0.5, 0.36, 0.12];
    } else if (which === 2) {
      [shirt, pants] = [1, 0];
      if (v > 0.9) [shirt, pants, own] = [0, 1, v > 0.95 && v < 0.965 ? [0.5, 0.36, 0.12] : null];
    } else {
      [shirt, pants] = [1, 0];
      if (v > 0.965) shade *= 0.82;
    }
    if (own) [shirt, pants] = [0, 0];
    for (let k = 0; k < 3; k++) out[i + k] = own ? own[k] * fold : shade;
    mask[i] = shirt;
    mask[i + 1] = pants;
  }
  put(cell, out, mask);
}

interface Mesh { position: number[]; normal: number[]; uv: number[]; rig: number[]; index: number[] }

const AROUND = 18;

/** A skirt with the given radius at each height and angle. */
function skirt(mesh: Mesh, kind: number, heights: number[], radius: (y: number, i: number) => number, cell: number, quarter: number): void {
  const base = mesh.position.length / 3;
  const [cx, cy] = [(cell % COLUMNS) + (quarter % 2) * 0.5, Math.floor(cell / COLUMNS) + (quarter >> 1) * 0.5];
  const normal = new THREE.Vector3();
  heights.forEach((y, j) => {
    for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2; // starts at the back
      const at = (k: number) => { const t = (k / AROUND) * Math.PI * 2; const r = radius(y, (k + AROUND) % AROUND); return [-Math.sin(t) * r, Math.cos(t) * r]; };
      const [x, z] = at(i);
      const [[x0, z0], [x1, z1]] = [at(i - 1), at(i + 1)];
      mesh.position.push(x, y, z);
      normal.set(z1 - z0, 0, x0 - x1).normalize();
      if (normal.x * -Math.sin(a) + normal.z * Math.cos(a) < 0) normal.negate();
      normal.y = 0.18;
      normal.normalize();
      mesh.normal.push(normal.x, normal.y, normal.z);
      mesh.uv.push((cx + 0.008 + (i / AROUND) * 0.484) / COLUMNS, (cy + 0.008 + (j / (heights.length - 1)) * 0.484) / ROWS);
      mesh.rig.push(kind, 0, 1);
    }
  });
  for (let j = 0; j + 1 < heights.length; j++) for (let i = 0; i < AROUND; i++) {
    const a = base + j * (AROUND + 1) + i;
    const b = a + AROUND + 1;
    mesh.index.push(a, a + 1, b, b, a + 1, b + 1);
  }
}

function build(mesh: THREE.Mesh, character: Character, cell: number): PackBody {
  const geometry = mesh.geometry;
  const source = { p: geometry.getAttribute('position'), n: geometry.getAttribute('normal'), t: geometry.getAttribute('uv') };
  const count = source.p.count;
  const index = Array.from(geometry.index!.array);
  const rest = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    // Standing up and facing -Z
    rest.set([-source.p.getX(i), source.p.getZ(i), source.p.getY(i)], i * 3);
    uv.set([clamp(source.t.getX(i), 0, 1), clamp(source.t.getY(i), 0, 1)], i * 2);
  }
  const shown: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const three = [index[i], index[i + 1], index[i + 2]];
    const mean = (values: Float32Array, size: number, k: number) => three.reduce((sum, c) => sum + values[c * size + k], 0) / 3;
    if (!character.without?.(mean(rest, 3, 0), mean(rest, 3, 1), mean(uv, 2, 0), mean(uv, 2, 1))) shown.push(...three);
  }
  paintCell(cell, character, (mesh.material as THREE.MeshStandardMaterial).map!.image as CanvasImageSource, rest, uv, shown);

  const out: Mesh = { position: [], normal: [], uv: [], rig: [], index: [] };
  const dense = new Float32Array(count * 3);
  const looks = new Float32Array(count * 5);
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 0, 1);
  const joint = new THREE.Vector3();
  const centre = (character.index >= 5 && character.index <= 7) || character.index === 19 ? 0.145 : 0.165;
  const scale = 1.77 / (character.index === 17 ? 1.8 : Math.max(1.7, geometry.boundingBox?.max.z ?? 1.8));
  for (let i = 0; i < count; i++) {
    point.fromArray(rest, i * 3).multiplyScalar(scale);
    if (character.front && rest[i * 3 + 1] > 1.67) point.z = Math.max(point.z, character.front);
    normal.set(-source.n.getX(i), source.n.getZ(i), source.n.getY(i));
    const side = Math.sign(point.x) || 1;
    // Shoulders hang lower than in the pose with the arms out
    point.y -= 0.032 * smooth(Math.abs(point.x), 0.06, 0.19) * smooth(point.y, 1.3, 1.42);
    const out1 = Math.abs(point.x);
    const arm = out1 > 0.3 ? 1 : smooth(out1, centre - 0.02, centre + 0.085) * smooth(point.y, 1.17, 1.29);
    if (arm > 0) {
      joint.set(side * centre, 1.395, 0);
      const angle = -side * arm * 1.36;
      point.sub(joint).applyAxisAngle(axis, angle).add(joint);
      normal.applyAxisAngle(axis, angle);
    }
    const leg = arm > 0.02 ? 0 : 1 - smooth(point.y, 0.8, 0.99);
    const swing = side * clamp(out1 / 0.05, 0, 1) * smooth(point.y, 0.74, 0.88) + side * (1 - smooth(point.y, 0.74, 0.88));
    out.position.push(point.x, point.y, point.z);
    out.normal.push(normal.x, normal.y, normal.z);
    out.uv.push(((cell % COLUMNS) + uv[i * 2]) / COLUMNS, (Math.floor(cell / COLUMNS) + uv[i * 2 + 1]) / ROWS);
    if (arm > 0.02) out.rig.push(RIG.arm, -side, arm);
    else if (leg > 0) out.rig.push(RIG.leg, swing * leg, leg);
    else out.rig.push(RIG.body, 0, 0);
    // Faces matter more than backs, hands and shoes less
    const weight = 1 + 1.4 * smooth(point.y, 1.42, 1.56);
    dense.set([point.x * weight, 1.5 + (point.y - 1.5) * weight, point.z * weight], i * 3);
    looks.set([normal.x, normal.y, normal.z, uv[i * 2], uv[i * 2 + 1]], i * 5);
  }
  const reduce = (from: number[], triangles: number) => Array.from(MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(from), dense, 3, looks, 5, [0.12, 0.12, 0.12, 0.6, 0.6], null, triangles * 3, 0.5)[0]);
  const near = reduce(shown, character.triangles);

  // Loose clothes are cut to fit over the body inside them
  const reach = (y: number): number[] => {
    // How far the body comes out in each direction, as a tight string round it would run
    const radii = new Array<number>(AROUND).fill(0.07);
    for (let i = 0; i < count; i++) {
      if (out.rig[i * 3] === RIG.arm || Math.abs(out.position[i * 3 + 1] - y) > 0.03) continue;
      const [x, z] = [out.position[i * 3], out.position[i * 3 + 2]];
      for (let k = 0; k < AROUND; k++) {
        const a = (k / AROUND) * Math.PI * 2;
        radii[k] = Math.max(radii[k], x * -Math.sin(a) + z * Math.cos(a));
      }
    }
    // From distances of the tangents to the points where the string touches
    return radii.map((_, k) => {
      let r = Infinity;
      for (let j = -4; j <= 4; j++) r = Math.min(r, radii[(k + j + AROUND) % AROUND] / Math.cos((j / AROUND) * Math.PI * 2));
      return r;
    });
  };
  const fit = (margin: number, flare: number, top: number, bottom: number) => {
    let widest = new Array<number>(AROUND).fill(0);
    const rows = new Map<number, number[]>();
    for (let y = top; y >= bottom - 0.001; y -= 0.01) {
      if (y > 0.7) {
        const here = reach(y);
        widest = widest.map((r, k) => Math.max(r, here[k]));
      }
      // Close at the top, so it seems to go on from what is above it
      const open = margin * smooth(top - y, -0.03, 0.08) + flare * (top - y);
      rows.set(Math.round(y * 100), widest.map((r) => r + open));
    }
    return (y: number, i: number) => rows.get(Math.round(y * 100))![i];
  };
  const dress = (kind: number, heights: number[], radius: (y: number, i: number) => number, quarter: number) => skirt(out, kind, heights, radius, CHARACTERS.length, quarter);
  const police = character.paint === officer;
  const woman = ['kameez', 'saree', 'orna'].includes(character.name);
  if (!police) {
    if (woman ? character.name === 'saree' : true) dress(RIG.wrap, [0.98, 0.9, 0.8, 0.62, 0.44, 0.26, 0.08], fit(0.008, woman ? 0.045 : 0.025, 0.98, 0.08), woman ? 1 : 0);
    // A waistcoat hangs over the panjabi, anything else turns into it
    if (character.name === 'vest') dress(RIG.tunic, [0.96, 0.9, 0.82, 0.72, 0.6, 0.5], fit(-0.022, 0.06, 0.96, 0.5), 3);
    else if (character.name !== 'saree') dress(RIG.tunic, [1.06, 1, 0.9, 0.76, 0.62, 0.5], fit(0.008, 0.025, 1.06, 0.5), woman ? 2 : 3);
  }
  const cloth = out.index;
  const body: PackBody = { name: character.name, position: [], normal: [], uv: [], rig: [], index: [] };
  // Number the corners in the order they are used
  const place = new Map<number, number>();
  const take = (corner: number) => {
    let at = place.get(corner);
    if (at === undefined) {
      place.set(corner, at = place.size);
      for (const name of ['position', 'normal', 'rig'] as const) for (let k = 0; k < 3; k++) body[name].push(out[name][corner * 3 + k]);
      body.uv.push(out.uv[corner * 2], out.uv[corner * 2 + 1]);
    }
    return at;
  };
  body.index = [...near, ...cloth].map(take);
  log(`${character.name}: ${index.length / 3} -> ${near.length / 3} + ${cloth.length / 3} cloth, ${place.size} corners`);
  return body;
}

await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures = true;
const pack = await new GLTFLoader().loadAsync('/assets/models/npc_pack.glb');
const meshes: THREE.Mesh[] = [];
pack.scene.traverse((node) => { if (node instanceof THREE.Mesh) { node.geometry.computeBoundingBox(); meshes.push(node); } });
const bodies = CHARACTERS.map((character, cell) => build(meshes[character.index], character, cell));
paintCloth(CHARACTERS.length);
document.body.append(colours, masks);
colours.style.width = masks.style.width = '49%';
const small = canvasOf(masks.width / 2, masks.height / 2);
const ctx = small.getContext('2d')!;
ctx.imageSmoothingQuality = 'high';
ctx.drawImage(masks, 0, 0, small.width, small.height);
const picture = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/webp', quality));
const file = await encodePeople(bodies, await picture(colours, 0.88), await picture(small, 0.9));
const response = await fetch('/__bake?id=people', { method: 'POST', body: file });
log(`${(file.size / 1e6).toFixed(2)} MB ${response.ok ? 'saved' : 'NOT SAVED'}\nDone`);
