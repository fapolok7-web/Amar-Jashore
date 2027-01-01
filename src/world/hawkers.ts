import * as THREE from 'three';
import type { Point2D } from './projection';
import type { RoadSpatialGrid, TrafficRoad } from './roads';
import type { BuildingSpatialGrid } from './buildings';
import type { ObstacleIndex } from './obstacles';
import type { WorldPlace } from './places';
import type { GraphicsQuality } from '../store/save';
import { NearbyModels, type Placed } from './instances';

/** Food carts and street sellers on the pavements: thick around Daratana, a few along every other busy street. */

/** Somebody who belongs to a stall: the seller, or a customer waiting at it. */
export interface StallPost { x: number; y: number; z: number; yaw: number; seller: boolean }

export interface Stall extends Point2D {
  kind: StallKind;
  y: number;
  /** Local -Z looks at the road. */
  yaw: number;
  posts: StallPost[];
}

const CELL = { white: 0, fuchka: 1, jhal: 2, tea: 3, juice: 4, pitha: 5, burger: 6, daab: 7, fruit: 8, clothes: 9, shoes: 10, menu: 11, veg: 12 } as const;
type Cell = keyof typeof CELL;
const COLUMNS = 2;
const ROWS = 8;

/** A lamp: brighter than any paint, which is how the shader tells it apart. */
export const LAMP = -1;

/** Glues coloured solids together into one geometry. */
export class Shape {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  /** The first corner of every solid, for when it all comes apart. */
  private readonly parts: number[] = [];
  private small = 0;

  /** A `plain` one is for far away: small things are left out and round ones get few sides. */
  constructor(readonly plain = false) {}

  add(source: THREE.BufferGeometry, color: number, x: number, y: number, z: number, turn: [number, number, number] = [0, 0, 0], cell: Cell = 'white'): this {
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z));
    const { position, normal, uv } = geometry.attributes;
    const tone = color === LAMP ? [2, 1.8, 1.4] : new THREE.Color(color).toArray();
    const n = CELL[cell];
    this.parts.push(this.positions.length / 3);
    const [left, top] = [(n % COLUMNS) / COLUMNS, Math.floor(n / COLUMNS) / ROWS];
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.colors.push(...tone);
      // Everything that is not a sign samples the middle of the white cell
      const [u, v] = cell === 'white' ? [0.5, 0.5] : [uv.getX(i), 1 - uv.getY(i)];
      this.uvs.push(left + u / COLUMNS, 1 - top - v / ROWS);
    }
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, turn?: [number, number, number]): this {
    // From afar a row of small things needs only every third one
    if (this.plain && Math.max(w, h, d) <= 0.3 && this.small++ % 3) return this;
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, turn);
  }

  can(r: number, h: number, x: number, y: number, z: number, color: number, top = r, sides = 8, turn?: [number, number, number]): this {
    if (this.plain && (r < 0.03 || h < 0.06)) return this;
    return this.add(new THREE.CylinderGeometry(top, r, h, this.plain ? 4 : sides, 1, Boolean(this.plain)), color, x, y, z, turn);
  }

  ball(r: number, x: number, y: number, z: number, color: number, squash = 1, detail = 0): this {
    if (this.plain && r < 0.1 && color !== LAMP) return this;
    return this.add((this.plain ? new THREE.OctahedronGeometry(r) : new THREE.IcosahedronGeometry(r, detail)).scale(1, squash, 1), color, x, y, z);
  }

  /** Lettering that looks at the road, and with `back` also the other way. */
  sign(cell: Cell, w: number, h: number, x: number, y: number, z: number, back = false): this {
    this.add(new THREE.PlaneGeometry(w, h), 0xffffff, x, y, z, [0, Math.PI, 0], cell);
    return back ? this.add(new THREE.PlaneGeometry(w, h), 0xffffff, x, y, z + 0.03, [0, 0, 0], cell) : this;
  }

  /** A spoked wheel standing in the plane across the cart. */
  wheel(r: number, x: number, z: number): this {
    if (this.plain) return this.add(new THREE.RingGeometry(r * 0.8, r, 8, 1), 0x1b1b1b, x, r, z, [0, z > 0 ? 0 : Math.PI, 0]);
    this.add(new THREE.TorusGeometry(r - 0.025, 0.025, 4, 14), 0x1b1b1b, x, r, z);
    for (let k = 0; k < 4; k++) this.box(0.012, r * 1.9, 0.012, x, r, z, 0x9a9a92, [0, 0, k * Math.PI / 4]);
    return this.can(0.04, 0.08, x, r, z, 0x6b6b66, 0.04, 6, [Math.PI / 2, 0, 0]);
  }

  posts(w: number, d: number, from: number, to: number, color: number, thick = 0.035): this {
    for (const x of [-1, 1]) for (const z of [-1, 1]) this.box(thick, to - from, thick, x * w / 2, (from + to) / 2, z * d / 2, color);
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.userData.parts = this.parts;
    return geometry;
  }
}

export const WOOD = 0x8a6238;
const DARK_WOOD = 0x5b3f26;
export const STEEL = 0xb9bec0;
const BLACK = 0x1f1e1c;

/** Rows of round things, each layer resting in the gaps of the one below. */
export function heap(shape: Shape, x: number, y: number, z: number, across: number, deep: number, layers: number, r: number, colors: number[]): void {
  if (shape.plain) {
    shape.box(across * r * 1.8, layers * r * 1.5, deep * r * 1.8, x, y + layers * r * 0.75, z, colors[0]);
    return;
  }
  let n = 0;
  for (let layer = 0; layer < layers; layer++) {
    for (let i = 0; i < across - layer; i++) for (let k = 0; k < deep - layer; k++) {
      // Nobody sees the ones buried under the next layer
      if (layer < layers - 1 && i > 0 && k > 0 && i < across - layer - 1 && k < deep - layer - 1) continue;
      shape.ball(r, x + (i - (across - layer - 1) / 2) * r * 2, y + r + layer * r * 1.5, z + (k - (deep - layer - 1) / 2) * r * 2, colors[n++ % colors.length]);
    }
  }
}

/** The flat bed of a rickshaw van, pedals and all. */
function van(shape: Shape): void {
  shape.box(1.75, 0.06, 0.95, 0.1, 0.66, 0, WOOD).box(1.75, 0.1, 0.04, 0.1, 0.72, -0.47, 0x2f6fa5).box(1.75, 0.1, 0.04, 0.1, 0.72, 0.47, 0x2f6fa5);
  shape.wheel(0.32, 0.45, -0.5).wheel(0.32, 0.45, 0.5).wheel(0.32, -1.25, 0);
  shape.box(0.6, 0.04, 0.04, -1.0, 0.6, 0, 0xa3302a).box(0.04, 0.5, 0.04, -1.22, 0.75, 0, 0xa3302a, [0, 0, 0.2]).box(0.04, 0.04, 0.5, -1.15, 1.0, 0, STEEL).box(0.24, 0.06, 0.16, -0.86, 0.86, 0, BLACK);
}

const KINDS = {
  fuchka: { length: 1.7, depth: 0.9, canopy: 'umbrella', shape: (s: Shape) => {
    s.box(1.6, 0.5, 0.8, 0, 0.72, 0, 0xa32a26).box(1.66, 0.05, 0.86, 0, 0.99, 0, 0xe0b53a).wheel(0.36, -0.45, -0.44).wheel(0.36, -0.45, 0.44).box(0.06, 0.48, 0.06, 0.7, 0.24, 0, WOOD);
    s.sign('fuchka', 1.5, 0.375, 0, 0.72, -0.405);
    // The case full of shells
    s.posts(0.95, 0.55, 1.0, 1.62, STEEL, 0.025).box(1.0, 0.03, 0.6, -0.27, 1.63, 0, 0xa32a26);
    heap(s, -0.27, 1.02, 0, 9, 5, 3, 0.05, [0xd29a4a, 0xe0ad5c, 0xc4883a]);
    s.can(0.16, 0.14, 0.38, 1.08, -0.12, STEEL, 0.2).can(0.17, 0.02, 0.38, 1.14, -0.12, 0x8a6a2c).can(0.1, 0.24, 0.66, 1.13, -0.2, 0xb04a24, 0.1).can(0.1, 0.2, 0.62, 1.11, 0.18, 0x5a7d36, 0.1);
    for (let i = 0; i < 4; i++) s.can(0.1, 0.02, 0.32, 1.03 + i * 0.022, 0.2, i % 2 ? 0xeeeeea : 0x3f7fb0, 0.11);
    s.ball(0.04, 0.3, 1.58, 0.1, LAMP);
  } },
  burger: { length: 2.3, depth: 1.15, canopy: 'none', shape: (s: Shape) => {
    s.box(2.2, 0.85, 1.05, 0, 0.72, 0, 0xd9482b).box(2.24, 0.06, 1.3, 0, 1.17, -0.08, STEEL).wheel(0.28, -0.75, -0.54).wheel(0.28, 0.75, -0.54).wheel(0.28, -0.75, 0.54).wheel(0.28, 0.75, 0.54);
    s.posts(2.1, 0.95, 1.2, 2.1, 0xf0e6cf, 0.07).box(2.3, 0.07, 1.2, 0, 2.12, 0, 0x2b2b2b).box(2.1, 0.9, 0.04, 0, 1.65, 0.5, 0xf0c53a);
    for (let i = 0; i < 8; i++) s.box(0.285, 0.03, 0.5, -1 + i * 0.285, 2.02, -0.75, i % 2 ? 0xf6f0e2 : 0xd9482b, [0.35, 0, 0]);
    s.box(2.1, 0.5, 0.05, 0, 2.4, -0.5, 0x2b2b2b).sign('burger', 1.96, 0.47, 0, 2.4, -0.53).sign('menu', 1.5, 0.375, 0, 0.78, -0.535);
    s.box(0.6, 0.1, 0.45, -0.6, 1.25, 0.1, BLACK);
    for (let i = 0; i < 6; i++) s.can(0.055, 0.035, -0.8 + (i % 3) * 0.2, 1.32, (i > 2 ? 0.2 : 0), 0x7a4526, 0.055);
    for (let i = 0; i < 5; i++) s.ball(0.07, 0.05 + i * 0.16, 1.25, -0.42, 0xcf8a3c, 0.75).can(0.068, 0.02, 0.05 + i * 0.16, 1.215, -0.42, 0x6fa83c);
    s.can(0.035, 0.2, 0.92, 1.3, -0.4, 0xc2281f, 0.025).can(0.035, 0.2, 0.82, 1.3, -0.4, 0xe3b02a, 0.025);
    for (const x of [-0.7, 0, 0.7]) s.ball(0.045, x, 1.98, -0.35, LAMP);
  } },
  tea: { length: 1.9, depth: 0.95, canopy: 'tarp', shape: (s: Shape) => {
    s.box(1.3, 0.78, 0.6, -0.25, 0.39, 0.1, 0x3d7f86).box(1.4, 0.05, 0.75, -0.25, 0.8, 0.05, WOOD).sign('tea', 1.2, 0.3, -0.25, 0.5, -0.205);
    s.can(0.16, 0.16, -0.68, 0.9, 0.1, BLACK).can(0.13, 0.16, -0.68, 1.06, 0.1, 0xa9adad, 0.09).can(0.02, 0.18, -0.54, 1.1, 0.1, 0xa9adad, 0.015, 5, [0, 0, -0.9]).can(0.1, 0.14, -0.4, 0.9, 0.22, STEEL, 0.07);
    for (let i = 0; i < 6; i++) s.can(0.025, 0.06, -0.3 + (i % 3) * 0.08, 0.855, -0.18 + (i > 2 ? 0.09 : 0), 0xa65a2a, 0.03, 6);
    for (let i = 0; i < 4; i++) s.can(0.075, 0.2, 0.0 + i * 0.16, 0.92, 0.25, [0xd6a552, 0xc98b3c, 0xe8d7a4, 0x9b5a34][i]).can(0.078, 0.03, i * 0.16, 1.03, 0.25, 0xb82b24);
    // Crisps and sachets in strings, bananas on a hook
    s.box(1.5, 0.03, 0.03, -0.25, 1.75, 0.3, DARK_WOOD);
    for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) s.box(0.13, 0.16, 0.03, -0.85 + i * 0.2, 1.64 - k * 0.17, 0.3, [0xc8322b, 0xe2b02c, 0x2f7f4f, 0x2f63a8, 0xd9702a][(i + k * 2) % 5]);
    for (let i = 0; i < 6; i++) s.can(0.02, 0.17, 0.62 + (i % 3) * 0.045, 1.5 - (i > 2 ? 0.14 : 0), -0.1, 0xe3c02f, 0.016, 5, [0, 0, (i % 3 - 1) * 0.3]);
    s.box(0.36, 0.05, 0.95, 0.78, 0.45, 0, WOOD);
    for (const z of [-0.4, 0.4]) s.box(0.3, 0.44, 0.05, 0.78, 0.22, z, DARK_WOOD);
    s.ball(0.04, -0.25, 1.7, 0, LAMP);
  } },
  jhalmuri: { length: 1.0, depth: 0.75, canopy: 'umbrella', shape: (s: Shape) => {
    s.box(0.85, 0.04, 0.6, 0, 0.78, 0, WOOD).sign('jhal', 0.8, 0.2, 0, 0.62, -0.31).box(0.85, 0.24, 0.02, 0, 0.62, -0.29, 0xb5651d);
    for (const x of [-1, 1]) for (const turn of [-0.4, 0.4]) s.box(0.04, 0.84, 0.04, x * 0.36, 0.39, 0, DARK_WOOD, [turn, 0, 0]);
    s.can(0.2, 0.34, -0.15, 0.97, 0.08, 0xc9ccca, 0.2, 12).ball(0.19, -0.15, 1.13, 0.08, 0xefe4c6, 0.5, 1);
    for (let i = 0; i < 6; i++) s.can(0.05, 0.13, 0.14 + (i % 3) * 0.12, 0.865, (i > 2 ? 0.16 : 0) - 0.02, [0x6d9a3a, 0xb2352c, 0xd6a552, 0x8a4f2a, 0xe0d9c2, 0x3f6f3a][i], 0.055, 6);
    for (let i = 0; i < 5; i++) s.can(0.03, 0.14, -0.3 + i * 0.07, 0.87, -0.22, 0xece4cf, 0.005, 5);
    s.ball(0.035, 0.1, 1.5, 0.1, LAMP);
  } },
  juice: { length: 1.7, depth: 0.95, canopy: 'umbrella', shape: (s: Shape) => {
    s.box(1.5, 0.5, 0.75, 0, 0.7, 0, 0x2f7d46).box(1.56, 0.04, 0.82, 0, 0.97, 0, STEEL).wheel(0.34, -0.4, -0.42).wheel(0.34, -0.4, 0.42).box(0.06, 0.45, 0.06, 0.65, 0.23, 0, DARK_WOOD).sign('juice', 1.4, 0.35, 0, 0.7, -0.38);
    // The press and its big hand wheel
    s.box(0.34, 0.55, 0.4, -0.3, 1.26, 0.05, 0x356f9a).can(0.07, 0.46, -0.3, 1.3, 0.05, STEEL, 0.07, 10, [Math.PI / 2, 0, 0]).can(0.07, 0.46, -0.3, 1.45, 0.05, STEEL, 0.07, 10, [Math.PI / 2, 0, 0]);
    s.add(new THREE.TorusGeometry(0.33, 0.025, 5, 18), 0xc23a2d, -0.3, 1.35, -0.24);
    for (let k = 0; k < 3; k++) s.box(0.02, 0.64, 0.02, -0.3, 1.35, -0.24, 0xc23a2d, [0, 0, k * Math.PI / 3]);
    for (let i = 0; i < 14; i++) s.can(0.022, 1.7, 0.42 + (i % 5) * 0.06, 1.55 + (i % 3) * 0.05, 0.16 + Math.floor(i / 5) * 0.06, [0x7d8a3a, 0x94a04a, 0x6b6a35][i % 3], 0.018, 5, [0.05, 0, -0.12 + (i % 5) * 0.03]);
    for (let i = 0; i < 4; i++) s.can(0.035, 0.12, 0.15 + i * 0.1, 1.05, -0.25, 0xc5c77a, 0.042, 7);
    s.can(0.12, 0.2, 0.15, 1.09, 0.1, 0xd8dcda, 0.14);
    s.ball(0.04, 0.1, 1.75, 0, LAMP);
  } },
  pitha: { length: 1.7, depth: 0.95, canopy: 'tarp', shape: (s: Shape) => {
    s.box(1.5, 0.5, 0.6, 0, 0.25, 0, 0x8a5a3c).box(1.6, 0.05, 0.75, 0, 0.52, 0, WOOD).sign('pitha', 1.3, 0.325, 0, 0.3, -0.31);
    for (const x of [-0.5, 0, 0.5]) s.can(0.15, 0.14, x, 0.61, 0.08, 0x5d3322, 0.17).can(0.11, 0.02, x, 0.67, 0.08, 0xe0641f, 0.11).ball(0.15, x, 0.76, 0.08, x ? 0x3a3531 : 0xa9adad, 0.7, 1).can(0.1, 0.05, x, 0.88, 0.08, 0xefe9dc, 0.06);
    s.can(0.2, 0.04, -0.35, 0.57, -0.24, 0xc9a25c, 0.22, 10);
    for (let i = 0; i < 7; i++) s.can(0.055, 0.04, -0.35 + Math.cos(i) * (i ? 0.12 : 0), 0.61, -0.24 + Math.sin(i) * (i ? 0.1 : 0), 0xf3efe4, 0.04, 7);
    for (let i = 0; i < 4; i++) s.can(0.06, 0.05, 0.15 + i * 0.15, 0.57, -0.25, 0xd8d4ca, 0.085, 8).can(0.065, 0.01, 0.15 + i * 0.15, 0.597, -0.25, [0x6f8f3a, 0xa3402a, 0xc8a13c, 0x5d3a24][i], 0.07, 8);
    s.ball(0.04, 0, 1.7, 0, LAMP);
  } },
  fruit: { length: 2.1, depth: 1.05, canopy: 'umbrella', shape: (s: Shape) => {
    van(s);
    s.sign('fruit', 0.9, 0.225, 0.3, 0.55, -0.49, false);
    heap(s, -0.45, 0.69, -0.02, 4, 6, 3, 0.055, [0xe58a24, 0xef9a33]);
    heap(s, 0.02, 0.69, -0.02, 4, 6, 3, 0.055, [0xb3261e, 0xc8402c, 0x9d2a1f]);
    heap(s, 0.48, 0.69, -0.02, 4, 6, 2, 0.055, [0x86a93c, 0x9ab84a]);
    for (let bunch = 0; bunch < 3; bunch++) for (let i = 0; i < 6; i++) s.can(0.022, 0.18, 0.84, 0.76 + (i % 2) * 0.06, -0.38 + bunch * 0.3 + i * 0.035, 0xe3c02f, 0.016, 5, [0.15 * (i - 2.5), 0, 1.1]);
    s.box(0.2, 0.02, 0.2, 0.84, 0.98, 0.0, STEEL).box(0.02, 0.28, 0.02, 0.84, 0.84, 0.0, STEEL);
    s.ball(0.04, 0.1, 1.7, 0, LAMP);
  } },
  daab: { length: 2.1, depth: 1.05, canopy: 'none', shape: (s: Shape) => {
    van(s);
    s.sign('daab', 0.9, 0.225, 0.3, 0.55, -0.49, false);
    const green = [0x5f8a34, 0x6f9a3c, 0x4f7a2e, 0x86a24a];
    let n = 0;
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 7 - layer * 2; i++) for (let k = 0; k < 4 - layer; k++) {
      s.ball(0.115, -0.58 + layer * 0.22 + i * 0.22, 0.79 + layer * 0.17, (k - (3 - layer) / 2) * 0.22, green[n++ % 4], 1.15, 1);
    }
    s.box(0.34, 0.07, 0.03, 0.72, 1.02, -0.2, STEEL, [0, 0.4, 0.1]);
  } },
  vegetables: { length: 2.0, depth: 1.0, canopy: 'tarp', shape: (s: Shape) => {
    s.box(1.95, 0.02, 0.95, 0, 0.015, 0, 0x2d62a0);
    const basket = (x: number, z: number, y = 0) => s.can(0.18, 0.15, x, y + 0.1, z, 0xa67c43, 0.23, 9);
    const goods: [number, number, number, number][] = [[-0.72, -0.2, 0xc8321f, 0.05], [-0.24, -0.2, 0x4b2453, 0.055], [0.24, -0.2, 0xb08a52, 0.05], [0.72, -0.2, 0xd8622a, 0.045], [-0.72, 0.27, 0x3f7a30, 0.055], [-0.24, 0.27, 0xe9e5d2, 0.085], [0.24, 0.27, 0x8d2f3f, 0.045], [0.72, 0.27, 0x6fa23a, 0.08]];
    for (const [x, z, color, r] of goods) {
      basket(x, z);
      for (let i = 0; i < 9; i++) s.ball(r, x + Math.cos(i * 2.4) * (i ? 0.13 : 0), 0.2 + (i ? 0 : 0.05), z + Math.sin(i * 2.4) * (i ? 0.13 : 0), color, 0.9);
    }
    for (let i = 0; i < 7; i++) s.box(0.05, 0.03, 0.26, -0.3 + i * 0.1, 0.05, -0.46 + (i % 2) * 0.03, 0x3f8a34);
    s.box(0.7, 0.24, 0.02, -0.5, 0.95, 0.47, 0x2f7f4f).sign('veg', 0.9, 0.225, 0, 1.55, 0.42);
    s.ball(0.04, 0, 1.7, 0.1, LAMP);
  } },
  clothes: { length: 2.2, depth: 0.95, canopy: 'tarp', shape: (s: Shape) => {
    const cloth = [0xa5324a, 0x2f5f93, 0xd0a53a, 0x2f7f73, 0xe2ddd0, 0x7b4a92, 0x33383f, 0xc9772f, 0xb23a6b, 0x4b7a3c];
    s.box(1.9, 0.05, 0.6, 0, 0.62, -0.12, WOOD);
    for (const x of [-0.85, 0.85]) s.box(0.05, 0.6, 0.5, x, 0.3, -0.12, DARK_WOOD);
    for (let i = 0; i < 7; i++) for (let k = 0; k < 3 + i % 3; k++) s.box(0.23, 0.045, 0.3, -0.8 + i * 0.265, 0.67 + k * 0.048, -0.18 + (k % 2) * 0.02, cloth[(i * 3 + k) % cloth.length]);
    s.box(2.0, 0.035, 0.035, 0, 1.72, 0.36, STEEL);
    for (const x of [-1, 1]) s.box(0.035, 1.72, 0.035, x, 0.86, 0.36, STEEL);
    for (let i = 0; i < 12; i++) {
      const [x, color, long] = [-0.9 + i * 0.164, cloth[(i * 7 + 2) % cloth.length], 0.5 + (i % 3) * 0.12];
      s.box(0.07, long, 0.34, x, 1.68 - long / 2, 0.36, color, [0, 0.25, 0]).box(0.06, 0.18, 0.5, x, 1.56, 0.36, color, [0, 0.25, 0]);
    }
    s.sign('clothes', 1.3, 0.325, 0, 0.4, -0.43).box(1.34, 0.35, 0.015, 0, 0.4, -0.415, 0x1f4f8f);
    for (const x of [-0.5, 0.5]) s.ball(0.045, x, 1.85, 0, LAMP);
  } },
  shoes: { length: 2.0, depth: 0.95, canopy: 'none', shape: (s: Shape) => {
    s.box(1.95, 0.03, 0.92, 0, 0.02, 0, 0x9a8f6a).box(1.95, 0.04, 0.4, 0, 0.3, 0.26, WOOD).box(1.9, 0.28, 0.05, 0, 0.15, 0.08, DARK_WOOD);
    const colors = [0x33241b, 0xb0302a, 0x1f1e1c, 0x2f5f93, 0xd9c9a4, 0x8a5a34, 0xd76a9a];
    for (let row = 0; row < 4; row++) for (let i = 0; i < 8; i++) for (const foot of [-0.04, 0.04]) {
      const [x, y, z] = [-0.84 + i * 0.24 + foot, row > 1 ? 0.34 : 0.05, [-0.34, -0.1, 0.16, 0.36][row]];
      const color = colors[(i * 3 + row * 2) % colors.length];
      s.box(0.065, 0.025, 0.2, x, y, z, 0x2a2624).box(0.065, 0.045, 0.08, x, y + 0.03, z - 0.04, color);
    }
    s.box(0.03, 0.8, 0.03, 0.9, 0.7, 0.42, STEEL).box(0.03, 0.8, 0.03, -0.1, 0.7, 0.42, STEEL).sign('shoes', 1.1, 0.275, 0.4, 1.05, 0.39);
  } },
} satisfies Record<string, { length: number; depth: number; canopy: 'umbrella' | 'tarp' | 'none'; shape: (s: Shape) => void }>;

export type StallKind = keyof typeof KINDS;

/** What is sold where: mostly food around the crossing and in the evening streets, goods between it. */
const DARATANA_MIX: StallKind[] = ['fuchka', 'tea', 'clothes', 'burger', 'fruit', 'pitha', 'jhalmuri', 'shoes', 'juice', 'fuchka', 'daab', 'clothes', 'burger', 'tea', 'vegetables', 'fruit'];
const TOWN_MIX: StallKind[] = ['tea', 'fruit', 'fuchka', 'vegetables', 'jhalmuri', 'daab', 'pitha', 'juice', 'clothes', 'burger', 'shoes'];

const CLOTH = [0x2f6fa5, 0xb3352c, 0x2f7f55, 0xd98a2b, 0x6a4a92, 0xd6c9a0];
const SLAB = 0x968a7a;

function umbrella(): THREE.BufferGeometry {
  const shape = new Shape().can(0.02, 2.2, 0, 1.1, 0, 0xcfd2d0, 0.02, 6);
  const wedge = Math.PI / 4;
  for (let i = 0; i < 8; i++) {
    for (const [side, dim] of [[THREE.FrontSide, 1], [THREE.BackSide, 0.55]] as const) {
      const cone = new THREE.ConeGeometry(1.15, 0.42, 1, 1, true, i * wedge, wedge).toNonIndexed();
      if (side === THREE.BackSide) flip(cone);
      shape.add(cone, new THREE.Color(i % 2 ? 0xffffff : 0x9a9a9a).multiplyScalar(dim).getHex(), 0, 2.28, 0);
    }
  }
  return shape.build();
}

/** Turns a surface to face the other way. */
function flip(geometry: THREE.BufferGeometry): void {
  for (const name of ['position', 'normal', 'uv']) {
    const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
    const { array, itemSize } = attribute;
    for (let i = 0; i < array.length; i += itemSize * 3) for (let k = 0; k < itemSize; k++) {
      [array[i + k], array[i + itemSize + k]] = [array[i + itemSize + k], array[i + k]];
    }
    if (name === 'normal') for (let i = 0; i < array.length; i++) array[i] *= -1;
  }
}

/** Plastic sheet on bamboo, one metre square until it is stretched over a stall. */
function tarpaulin(): THREE.BufferGeometry {
  const shape = new Shape();
  for (const x of [-0.5, 0.5]) shape.box(0.025, 2.02, 0.04, x, 1.01, -0.5, 0xb09060).box(0.025, 2.35, 0.04, x, 1.17, 0.5, 0xb09060);
  return shape.box(1.08, 0.02, 1.25, 0, 2.17, 0, 0xffffff, [-0.28, 0, 0]).box(1.08, 0.14, 0.012, 0, 1.94, -0.6, 0xd8d8d8).build();
}

let sheetOfSigns: THREE.CanvasTexture | undefined;

function signSheet(): THREE.CanvasTexture {
  if (sheetOfSigns) return sheetOfSigns;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const signs: [Cell, string, string, string, string][] = [
    ['fuchka', 'ফুচকা • চটপটি', 'দইফুচকা • বেলপুরি', '#b01f1a', '#ffe14d'], ['jhal', 'ঝাল মুড়ি', '', '#f2c230', '#a01818'],
    ['tea', 'চা • বিস্কুট', 'দুধ চা • রং চা', '#f4ead0', '#8c1d18'], ['juice', 'আখের রস', 'ঠান্ডা ঠান্ডা', '#1f6a38', '#fff3b0'],
    ['pitha', 'গরম ভাপা পিঠা', 'চিতই • ভর্তা', '#f3e2bd', '#7a2e12'], ['burger', 'যশোর ফুড কার্ট', 'BURGER • ROLL • FRIED CHICKEN', '#1d1d1d', '#ffc62e'],
    ['daab', 'কচি ডাব', '', '#2d7a3a', '#ffffff'], ['fruit', 'তাজা ফল', '', '#c04a1c', '#fff2c4'], ['clothes', 'যেটা নেন ১৫০ টাকা', '', '#17478a', '#ffffff'],
    ['shoes', 'জুতা • স্যান্ডেল', 'একদাম ২০০', '#ffd83a', '#1c1c1c'], ['menu', 'বার্গার ৮০ • রোল ৬০', 'চিকেন ফ্রাই ৯০ • ফ্রেঞ্চ ফ্রাই ৫০', '#fff3d6', '#b0281c'], ['veg', 'টাটকা সবজি', '', '#2f7f4f', '#ffffff'],
  ];
  for (const [cell, title, subtitle, background, color] of signs) {
    const [x, y] = [(CELL[cell] % COLUMNS) * 512, Math.floor(CELL[cell] / COLUMNS) * 128];
    ctx.fillStyle = background;
    ctx.fillRect(x, y, 512, 128);
    ctx.fillStyle = color;
    ctx.font = `800 ${subtitle ? 62 : 82}px Anek, "Nirmala UI", "Noto Sans Bengali", sans-serif`;
    ctx.fillText(title, x + 256, y + (subtitle ? 50 : 70), 480);
    if (!subtitle) continue;
    ctx.font = '700 30px Anek, "Nirmala UI", sans-serif';
    ctx.fillText(subtitle, x + 256, y + 102, 480);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return sheetOfSigns = texture;
}

export function stallMaterial(night: { value: number }): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map: signSheet(), vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stallNight = night;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;\nuniform float stallNight;')
      // Each stall has its own bulb after dark, and its goods stand in that light
      .replace('#include <emissivemap_fragment>', `
        if (vColor.r > 1.5) totalEmissiveRadiance += vec3(1.0, 0.8, 0.5) * (0.15 + 2.6 * stallNight);
        else totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.42) * stallNight * 0.6 * smoothstep(0.0, 0.9, vUp);`);
  };
  material.customProgramCacheKey = () => 'stalls';
  return material;
}

/** Where the crossing's hawkers stand thickest, and how far that reaches. */
const CORE = 150;
const AROUND = 300;
/** Places that draw a crowd, and with it people selling to it. */
const BUSY = new Set(['marketplace', 'bus_station', 'college', 'school', 'hospital', 'cinema', 'university', 'clinic', 'place_of_worship']);

export interface HawkerGround {
  roads: RoadSpatialGrid;
  buildings: BuildingSpatialGrid;
  obstacles: ObstacleIndex;
  places: readonly WorldPlace[];
  daratana: Point2D;
  /** Ground that has to stay open. */
  closed: (x: number, z: number) => boolean;
}

/** Turns a spot beside a stall into a place in the city. */
const beside = (stall: Point2D & { yaw: number }, u: number, v: number): Point2D => ({
  x: stall.x + u * Math.cos(stall.yaw) + v * Math.sin(stall.yaw), z: stall.z - u * Math.sin(stall.yaw) + v * Math.cos(stall.yaw),
});

/** Whether anything solid stands in the stall, or between it and the kerb. */
function cluttered(obstacles: ObstacleIndex, stall: Point2D & { yaw: number }, halfL: number, halfD: number): boolean {
  const [cos, sin] = [Math.cos(stall.yaw), Math.sin(stall.yaw)];
  return obstacles.query(stall, 36).some((o) => {
    const long = Math.max(o.halfW, o.halfD);
    const thick = o.radius || Math.min(o.halfW, o.halfD);
    const [ax, az] = o.halfW >= o.halfD ? [Math.cos(o.yaw), -Math.sin(o.yaw)] : [Math.sin(o.yaw), Math.cos(o.yaw)];
    for (let s = -long; s <= long; s += Math.max(0.3, Math.min(0.5, long || 1))) {
      const [dx, dz] = [o.x + ax * s - stall.x, o.z + az * s - stall.z];
      const [u, v] = [dx * cos - dz * sin, dx * sin + dz * cos];
      if (Math.abs(u) < halfL + thick + 0.25 && v > -halfD - thick - 0.7 && v < halfD + thick + 0.1) return true;
    }
    return false;
  });
}

export function placeHawkers(corridors: readonly TrafficRoad[], ground: HawkerGround): Stall[] {
  const { roads, buildings, obstacles, places, daratana, closed } = ground;
  const stalls: Stall[] = [];
  const cells = new Map<string, Stall[]>();
  const busy = places.filter((place) => BUSY.has(place.amenity));
  let seed = 7219;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gapAt = (x: number, z: number): number => {
    const range = Math.hypot(x - daratana.x, z - daratana.z);
    if (range < CORE) return 2.2 + random() * 3.6;
    if (range < AROUND) return 9 + random() * 10;
    if (busy.some((place) => Math.hypot(place.x - x, place.z - z) < 65)) return 11 + random() * 16;
    return range < 3200 ? 45 + random() * 60 : 120 + random() * 160;
  };
  let turn = 0;
  for (const road of corridors) {
    if (road.tier !== 'major' && road.tier !== 'secondary') continue;
    const sidewalk = road.tier === 'major' ? 1.65 : 1.15;
    for (const side of [-1, 1]) {
      let wait = random() * 12;
      for (let i = 1; i < road.points.length; i++) {
        const [a, b] = [road.points[i - 1], road.points[i]];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        if (length < 0.3) continue;
        const [dx, dz] = [(b.x - a.x) / length, (b.z - a.z) / length];
        const [nx, nz] = [-dz * side, dx * side]; // away from the road
        while (wait < length) {
          const near = { x: a.x + dx * wait, z: a.z + dz * wait };
          const core = Math.hypot(near.x - daratana.x, near.z - daratana.z) < AROUND;
          // Most roads of the district have no houses along them, and so nobody to sell to
          if (!core && buildings.queryRadius(near.x, near.z, 24).length < 3) {
            wait += 18;
            continue;
          }
          // Nobody sells from the island between the two halves of a road
          if (road.oneWay && [3, 5, 7, 9, 11, 13].some((out) => roads.isOnRoad(near.x + nx * (road.width / 2 + out), near.z + nz * (road.width / 2 + out)))) {
            wait += 3;
            continue;
          }
          const mix = core ? DARATANA_MIX : TOWN_MIX;
          const kind = mix[turn % mix.length];
          const { length: long, depth } = KINDS[kind];
          const centre = wait + long / 2;
          const yaw = Math.atan2(nx, nz);
          let stall: Stall | null = null;
          // Against the back of the pavement if there is room, otherwise a little nearer to the kerb
          for (const back of [0.35, 0.15, 0]) {
            const out = road.width / 2 + sidewalk + back - depth / 2;
            const spot = { x: a.x + dx * centre + nx * out, z: a.z + dz * centre + nz * out, yaw };
            const fits = [-0.5, -0.25, 0, 0.25, 0.5].every((t) => {
              const p = beside(spot, t * long, 0);
              return !roads.blocksPlacement(p, depth / 2 + 0.25, false) && !buildings.blocksPlacement(p, depth / 2 + 0.05) && !closed(p.x, p.z);
            });
            if (!fits || cluttered(obstacles, spot, long / 2, depth / 2)) continue;
            stall = { ...spot, kind, y: road.elevation + 0.12, posts: [] };
            break;
          }
          const taken = stall && [-1, 0, 1].some((ox) => [-1, 0, 1].some((oz) => (cells.get(`${Math.floor(near.x / 8) + ox},${Math.floor(near.z / 8) + oz}`) ?? [])
            .some((other) => Math.hypot(other.x - stall!.x, other.z - stall!.z) < (KINDS[other.kind].length + long) / 2 + 0.7)));
          if (!stall || taken) {
            wait += core ? 0.8 : 4;
            continue;
          }
          turn++;
          const key = `${Math.floor(near.x / 8)},${Math.floor(near.z / 8)}`;
          cells.set(key, [...cells.get(key) ?? [], stall]);
          stalls.push(stall);
          const post = (u: number, v: number, seller: boolean): boolean => {
            const p = beside(stall!, u, v);
            if (roads.blocksPlacement(p, 0.28, false) || buildings.blocksPlacement(p, 0.28) ||
                obstacles.query(p, 1).some((o) => o.radius && Math.hypot(o.x - p.x, o.z - p.z) < o.radius + 0.3)) return false;
            // A seller behind the stall looks over it at the road, one at its end and every customer look at the goods
            const facing = v > depth / 2 ? yaw : Math.atan2(p.x - stall!.x, p.z - stall!.z);
            stall!.posts.push({ ...p, y: stall!.y, yaw: facing, seller });
            return true;
          };
          const end = turn % 2 ? 1 : -1;
          if (!post(0.1, depth / 2 + 0.34, true) && !post(end * (long / 2 + 0.36), 0.1, true)) post(-end * (long / 2 + 0.36), 0.1, true);
          if (turn % 3) post(-end * long * 0.22, -depth / 2 - 0.38, false);
          if (turn % 4 === 1) post(end * long * 0.28, -depth / 2 - 0.42, false);
          wait += long + gapAt(near.x, near.z);
        }
        wait -= length;
      }
    }
  }
  return stalls;
}

/** What every stall is made of, near and far. */
function models(kind: StallKind): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const [near, far] = [new Shape(), new Shape(true)];
  KINDS[kind].shape(near);
  KINDS[kind].shape(far);
  return [near.build(), far.build()];
}

export function buildHawkers(stalls: readonly Stall[], obstacles: ObstacleIndex) {
  const night = { value: 0 };
  const layer = new NearbyModels('Street hawkers', stallMaterial(night), 32);
  for (const kind of Object.keys(KINDS) as StallKind[]) layer.define(kind, ...models(kind), 24);
  const [shade, sheet, slab] = [umbrella(), tarpaulin(), new Shape().box(1, 1, 1, 0, 0, 0, 0xffffff).build()];
  layer.define('umbrella', shade, shade);
  layer.define('tarpaulin', sheet, sheet);
  layer.define('ground', slab, slab, 64);
  stalls.forEach((stall, i) => {
    const { length, depth, canopy } = KINDS[stall.kind];
    const whole: Placed[] = [layer.add(stall.kind, stall.x, stall.y, stall.z, stall.yaw)];
    // The pavement ends a little before the houses: the stall brings its own few bricks to stand on
    const behind = stall.posts.some((p) => p.seller && Math.hypot(p.x - stall.x, p.z - stall.z) < length / 2 + 0.2) ? 0.62 : 0.05;
    const middle = beside(stall, 0, behind / 2);
    layer.add('ground', middle.x, stall.y / 2 - 0.004, middle.z, stall.yaw, [length + 0.15, stall.y, depth + behind], SLAB);
    const cover = beside(stall, 0.1, 0.15);
    if (canopy === 'umbrella') whole.push(layer.add('umbrella', cover.x, stall.y, cover.z, stall.yaw, undefined, [0xff5a4a, 0x5aa0ff, 0xffc23a, 0x5fd08a][i % 4]));
    if (canopy === 'tarp') whole.push(layer.add('tarpaulin', stall.x, stall.y, stall.z, stall.yaw, [length + 0.1, 1, depth + 0.15], CLOTH[(i * 5) % CLOTH.length]));
    obstacles.addBox(stall.x, stall.z, length, depth, stall.yaw, stall.y + 1.1, 'stall', whole);
  });
  return {
    group: layer.group, layer,
    setNightMode(dark: boolean): void { night.value = dark ? 1 : 0; },
    update(x: number, z: number, quality: GraphicsQuality): void {
      layer.update(x, z, quality === 'high' ? 230 : quality === 'medium' ? 170 : 100, quality !== 'low');
    },
  };
}
