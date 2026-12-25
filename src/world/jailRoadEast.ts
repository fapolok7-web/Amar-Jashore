import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import { type LandmarkKit, type Face, type SignStyle } from './landmarkKit';
import { hangWires, hoarding, looking, railing, tarp } from './daratana';
import { sheet, shutters, window } from './mujibRoad';

/**
 * The rest of Jail Road, from the surgical stores to the corner by the police office. Ground plans come from
 * OpenStreetMap; storeys, colours and signs were read off street photographs on Mapillary by Shafayat_808
 * (4 April 2026, CC BY-SA 4.0). Nothing of the photographs themselves is used. Sides nobody photographed are guesses.
 */
const DARK = 0x17191a;
const CONCRETE = 0x98958c;
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** The way shop fronts look on either side of the road, as [east, north]. */
export type Side = readonly [number, number];
const NORTH: Side = [0.3, -0.95];
const SOUTH: Side = [-0.3, 0.95];

export interface Board {
  /** Where it hangs along the front, as fractions of its length. */
  from: number; to: number;
  y: number; high: number; fill: number;
  out?: number;
  title?: string; subtitle?: string; color?: string;
}

export function boards(kit: LandmarkKit, face: Face, list: readonly Board[]): void {
  for (const { from, to, y, high, fill, out = 0.3, title, subtitle, color = '#ffffff' } of list) {
    const [u0, u1] = [from * face.length, to * face.length];
    kit.box(face, u0, u1, y, y + high, out - 0.14, out, fill);
    if (title) kit.sign(face, u0 + 0.06, u1 - 0.06, y + 0.05, y + high - 0.05, out + 0.02, { title, subtitle, color, background: hex(fill) } as SignStyle);
  }
}

export interface Block {
  side: Side;
  top: number;
  wall: number;
  /** Height of the ground floor and of those above. */
  ground?: number; storey?: number;
  frame: number;
  shade?: number;
  /** Spacing of the windows. */
  every?: number;
  bands?: number;
  /** Balconies along the front, with railings of this colour. */
  balcony?: number;
  shops?: number[]; open?: number; awning?: number;
  boards?: readonly Board[];
  parapet?: number;
}

/** An ordinary town house: floors of windows, shops below, boards all over. */
export function block(options: Block) {
  return (kit: LandmarkKit): Face => {
    const { side, top, wall, ground = 3.4, storey = 3.1, frame, shade, every = 3, bands, balcony, shops, parapet = 0.8 } = options;
    kit.slab(kit.outline, 0, top, wall, 'plaster', false);
    const front = looking(kit, ...side);
    for (const face of kit.faces) {
      const L = face.length;
      if (parapet) kit.box(face, 0, L, top, top + parapet, -0.18, 0, wall);
      if (L < 1.5) continue;
      const behind = face.nx * side[0] - face.nz * side[1] < -0.5;
      for (let y = ground; y + 2 < top; y += storey) {
        if (bands !== undefined) kit.box(face, 0, L, y - 0.12, y + 0.12, 0, 0.12, bands);
        const count = Math.max(1, Math.round((L - 0.6) / every));
        for (let i = 0; i < count; i++) {
          const u = L * (i + 0.5) / count - 0.65;
          if (u < 0.1) continue;
          if (behind) kit.pane(face, u, u + 1.3, y + 0.9, y + 2.2, 0.03, 0x27363c);
          else window(kit, face, u, y + 0.9, 1.3, 1.3, frame, shade);
        }
        if (balcony !== undefined && face === front) {
          kit.box(face, 0, L, y - 0.14, y, 0, 0.95, wall);
          railing(kit, face, 0.05, L - 0.05, y, 0.9, balcony);
        }
      }
    }
    if (shops) shutters(kit, front, 0, front.length, { bay: 2.7, colors: shops, open: options.open });
    if (options.awning !== undefined) sheet(kit, front, 0, front.length, 2.6, 1.05, 3.2, 0, options.awning);
    boards(kit, front, options.boards ?? []);
    return front;
  };
}

/** One storey of shutters, an awning and boards. */
export const stalls = (side: Side, wall: number, shut: number[], awning: number | undefined, list: readonly Board[], open = -1) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, 3.4, wall, 'plaster', false);
  const front = looking(kit, ...side);
  shutters(kit, front, 0, front.length, { bay: 2.6, top: 2.4, colors: shut, open });
  if (awning !== undefined) sheet(kit, front, 0, front.length, 2.55, 1.05, 3.15, 0, awning);
  boards(kit, front, list);
};

/** Columns and slabs above the shops, never finished. */
export function openFrame(kit: LandmarkKit, y0: number, y1: number): void {
  kit.slab(kit.outline, y1 - 0.22, y1, CONCRETE);
  for (const face of kit.faces) {
    const count = Math.max(1, Math.round(face.length / 3.4));
    for (let i = 0; i <= count; i++) {
      const u = Math.min(face.length - 0.2, Math.max(0.2, face.length * i / count));
      kit.box(face, u - 0.18, u + 0.18, y0, y1 - 0.22, -0.36, 0, CONCRETE);
      kit.box(face, u - 0.04, u + 0.04, y1, y1 + 0.9, -0.22, -0.14, 0x6b4a38);
    }
  }
}

function surgicalStores(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 3.7, 0x8f897d, 'plaster', false);
  const front = looking(kit, ...NORTH);
  shutters(kit, front, 0, front.length, { bay: 2.8, colors: [0x5a666a, 0x3c5a86, 0xb99a35], open: 2 });
  openFrame(kit, 3.7, 6.9);
  kit.box(front, 0, front.length, 0, 0.35, 0.02, 0.8, 0x9a5148);
  boards(kit, front, [
    { from: 0.01, to: 0.4, y: 2.95, high: 1.25, fill: 0x2b3f8f, out: 0.5, title: 'সার্জিক্যাল এন্ড মেডিসিন হাউজ' },
    { from: 0.42, to: 0.58, y: 2.95, high: 1.2, fill: 0x2f6d94, out: 0.5 },
    { from: 0.6, to: 0.8, y: 2.95, high: 1.3, fill: 0xe0c530, out: 0.5, title: 'সুদীপ্ত ফার্মা', color: '#7a2090' },
    { from: 0.82, to: 0.99, y: 3, high: 1, fill: 0x4a4335, out: 0.5 },
    { from: 0.52, to: 0.57, y: 4.4, high: 1.6, fill: 0xc3282d, out: 0.3 },
  ]);
}

function sudipto(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 3.8, 0xa49c8d, 'plaster', false);
  const front = looking(kit, ...NORTH);
  shutters(kit, front, 0, front.length, { bay: 3.4, colors: [0x2c4a86], pier: 0x8f897d });
  boards(kit, front, [
    { from: 0, to: 0.52, y: 3, high: 1.3, fill: 0xd9d5cc, title: 'সুদীপ্ত ফার্মা', color: '#a32a2c' },
    { from: 0.54, to: 1, y: 3, high: 1.3, fill: 0xc2242b, title: 'স্থান পরিবর্তন' },
  ]);
  openFrame(kit, 3.8, 7);
  for (const face of kit.faces) if (face !== front && face.length > 2) kit.box(face, 0.3, face.length - 0.3, 3.8, 6.8, -0.3, -0.1, 0x9f6a4c, 'brick');
  hoarding(kit, front, 0.5, front.length - 0.5, 4.7, 6.2, 0.1, 0xd4d1c8);
}

function famousDental(kit: LandmarkKit): void {
  const front = block({ side: NORTH, top: 6.9, wall: 0x9c9284, frame: 0x5d5046, balcony: 0xb5b9ba, shops: [0x3a3f3c, 0x4d443b], open: 1, parapet: 0.3, boards: [
    { from: 0, to: 0.5, y: 2.95, high: 1.15, fill: 0x2a2f6e, out: 1, title: 'ইফতি ফার্মেসী' },
    { from: 0.52, to: 1, y: 2.95, high: 1.15, fill: 0x1f2022, out: 1, title: 'ইফতি ফার্মেসী', color: '#f2d21f' },
  ] })(kit);
  hoarding(kit, front, 0, front.length, 7.5, 9.6, 0.6, 0xe5dfca);
  kit.sign(front, 1.3, front.length - 0.2, 7.7, 9.4, 0.64, { title: 'ফেমাস ডেন্টাল সার্জারি', color: '#2d4f9c', background: '#e5dfca' });
  kit.pane(front, 0.2, 1.2, 7.7, 9.4, 0.64, 0x2a8f55, 'plaster');
}

/** The laboratory: hardly any wall left between the boards. */
const histoLab = block({ side: NORTH, top: 9.8, wall: 0xb5b3aa, frame: 0x6a6d6c, bands: 0x8f8c84, shops: [0x33383a, 0x6e2a2e], open: 2, boards: [
  { from: 0.02, to: 0.24, y: 2.95, high: 1.1, fill: 0xe8c81f, title: 'জামান মেডিসিন কর্ণার', color: '#b3262b' },
  { from: 0.26, to: 0.56, y: 2.95, high: 1.2, fill: 0xb52a2c, title: 'নূরাজ ফার্মা' },
  { from: 0.58, to: 0.78, y: 2.95, high: 1.1, fill: 0x2a8f63 }, { from: 0.8, to: 0.99, y: 2.95, high: 1.1, fill: 0xd6d2c4 },
  { from: 0.02, to: 0.12, y: 4.4, high: 1.4, fill: 0x35506e }, { from: 0.14, to: 0.24, y: 4.4, high: 1.4, fill: 0x1e2022 },
  { from: 0.26, to: 0.38, y: 4.4, high: 1.4, fill: 0x2a2a2a }, { from: 0.4, to: 0.56, y: 4.4, high: 1.7, fill: 0x2f6f9f },
  { from: 0.02, to: 0.44, y: 6, high: 1.5, fill: 0xe6e8e2, title: 'যশোর হিস্টো ও সাইটো ল্যাব', color: '#1c6a4a' },
  { from: 0.02, to: 0.5, y: 7.7, high: 1.3, fill: 0xd8d06a }, { from: 0.62, to: 0.9, y: 6, high: 1.6, fill: 0xe3e5e3 },
] });

/** "Daktar Bari": five floors of pale yellow, pharmacies at its foot. */
function daktarBari(kit: LandmarkKit): void {
  const front = block({ side: NORTH, top: 16.2, wall: 0xe4e6b8, frame: 0x7d4a35, bands: 0xf1f1d8, every: 3.4, shops: [0x2f6a50, 0x8fb5b8], open: 1, awning: 0x3b6b52, boards: [
    { from: 0, to: 0.56, y: 3.3, high: 1.8, fill: 0xdfe3e4, out: 0.6, title: 'প্যারামাউন্ট ফার্মা', subtitle: 'Paramount Health Services', color: '#234f9a' },
    { from: 0.58, to: 0.76, y: 3.3, high: 1.5, fill: 0x15181c, out: 0.6, title: 'MEDICINE' },
    { from: 0.78, to: 1, y: 3.3, high: 1.7, fill: 0xe2dfd8, out: 0.6, title: 'রিয়াজ ফার্মা', subtitle: 'REAZ PHARMA', color: '#b3262b' },
    { from: 0.3, to: 0.52, y: 5.2, high: 2.4, fill: 0xb8c8cc, out: 0.4 },
  ] })(kit);
  kit.box(front, front.length * 0.05, front.length * 0.7, 17.1, 18.2, -0.3, -0.15, 0xe9efe6);
  kit.sign(front, front.length * 0.06, front.length * 0.69, 17.15, 18.15, -0.13, { title: 'ডাক্তার বাড়ি', color: '#1f7d57', background: '#e9efe6' });
  const west = looking(kit, -1, -0.1);
  for (let y = 6.5; y < 15; y += 3.1) {
    kit.box(west, 0, 6, y - 0.14, y, 0, 1, 0xc9c9ae);
    kit.box(west, 0, 6, y, y + 0.95, 0.88, 1, 0xd9dabf);
  }
}

/** An eating house upstairs, open all round under a blue tin roof. */
function blueRoof(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 3.5, 0xa59c8e, 'plaster', false);
  const front = looking(kit, ...NORTH);
  kit.slab(kit.outline, 3.5, 3.75, 0x8f887c);
  for (const face of kit.faces) {
    const L = face.length;
    for (const u of [0.15, L / 2, L - 0.15]) kit.box(face, u - 0.13, u + 0.13, 3.75, 6.6, -0.26, 0, 0x7a3a30);
    railing(kit, face, 0.1, L - 0.1, 3.75, -0.05, 0x9a8468);
    kit.box(face, -0.3, L + 0.3, 6.5, 7.2, 0.25, 0.4, 0x2466ad, 'tin');
  }
  kit.slab(kit.outline, 6.6, 6.75, 0x5b5148);
  const [a, b] = [at2(kit, front, -0.4, 7, 0.5), at2(kit, front, front.length + 0.4, 7, 0.5)];
  const back = looking(kit, -NORTH[0], -NORTH[1]);
  const [c, d] = [at2(kit, back, -0.4, 8.3, 0.5), at2(kit, back, back.length + 0.4, 8.3, 0.5)];
  kit.quad([a, b, c, d], 0x2a72bd, 'tin');
  shutters(kit, front, 0, front.length, { bay: 2.7, colors: [0x7a2f2c, 0x6b6f70], open: 1 });
  boards(kit, front, [
    { from: 0, to: 0.36, y: 3.1, high: 1.4, fill: 0x2d7a4c }, { from: 0.38, to: 0.66, y: 3.1, high: 1.4, fill: 0x241d1c, title: 'ORIENT', color: '#d8322c' },
    { from: 0.68, to: 1, y: 3, high: 2.3, fill: 0x2a2523, out: 0.5, title: 'ডিজিটাল ডায়াগনস্টিক সেন্টার' },
  ]);
}

function at2(kit: LandmarkKit, face: Face, u: number, y: number, d: number): number[] {
  const { x, z } = kit.point(face, u, d);
  return [x, y, z];
}

/** Blue shutters under a row of banners; a narrow pink-edged stair tower rises behind. */
function motherClinic(kit: LandmarkKit): void {
  const front = block({ side: NORTH, top: 12.6, wall: 0xd7cdc6, frame: 0x85706a, every: 4.4, shops: [0x2f7096, 0x3a7da3], awning: 0x7a6452, boards: [
    { from: 0, to: 0.24, y: 3.2, high: 1, fill: 0xc42a4a }, { from: 0.26, to: 0.62, y: 3.2, high: 0.95, fill: 0xb7325c }, { from: 0.02, to: 0.3, y: 4.4, high: 1.6, fill: 0x3d8fb0 },
    { from: 0.64, to: 1, y: 3.2, high: 1.2, fill: 0x23221f, title: 'মাতৃসেবা ক্লিনিক', color: '#e4cf3a' },
  ] })(kit);
  for (let y = 5.2; y < 12; y += 0.5) kit.pane(front, front.length * 0.72, front.length * 0.84, y, y + 0.3, 0.03, 0x3b3d3e, 'plaster');
  for (const u of [0.05, front.length - 0.35]) kit.box(front, u, u + 0.3, 4.6, 12.6, 0, 0.1, 0xc98f8a);
}

/** Clothes on the ground floor behind black boards, the hospital's stairs round the corner. */
function aristocrat(kit: LandmarkKit): void {
  const WALL = 0xc9d6d2;
  kit.slab(kit.outline, 0, 9.8, WALL, 'plaster', false);
  const [wide, corner] = [looking(kit, 0.2, -1), looking(kit, 0.4, -0.9)];
  const lane = looking(kit, 1, 0.2);
  for (const face of kit.faces) {
    const L = face.length;
    for (const y of [3.6, 6.8, 9.7]) kit.box(face, 0, L, y, y + 0.25, 0, 0.35, 0xe2e8e4);
    kit.box(face, 0, L, 9.8, 10.7, -0.18, 0, WALL);
    if (face === wide || face === corner) {
      for (const y of [4.9, 8]) {
        kit.pane(face, 0.15, L - 0.15, y, y + 1.6, 0.03, 0x5b4a3c);
        for (let u = 0.15; u < L; u += 1.5) kit.box(face, u, u + 0.08, y, y + 1.6, 0.02, 0.08, 0xaeb6b4);
      }
      shutters(kit, face, 0, L, { bay: 2.9, colors: [0x3f7797], pier: 0xb9c4c0 });
    } else for (const y of [4.5, 7.6]) for (let u = 1; u + 1.6 < L; u += 3.2) window(kit, face, u, y, 1.6, 1.3, 0x2f62a8, 0xe2e8e4);
  }
  boards(kit, wide, [
    { from: 0, to: 0.36, y: 3, high: 1.5, fill: 0x4a423c, out: 0.5, title: 'আবরণ', color: '#e2d6c4' },
    { from: 0.38, to: 1, y: 3, high: 1.7, fill: 0x3a3a3c, out: 0.5, title: 'ARISTOCRAT', subtitle: 'CLOTHING STORE' },
  ]);
  boards(kit, corner, [{ from: 0.02, to: 0.98, y: 3, high: 1.4, fill: 0xd9b92a, out: 0.5, title: 'SMT' }, { from: 0.1, to: 0.45, y: 4.7, high: 1.5, fill: 0xd6c23c }, { from: 0.5, to: 0.85, y: 4.7, high: 1.3, fill: 0xdfe3e6 }]);
  boards(kit, lane, [{ from: 0.4, to: 0.98, y: 4.6, high: 1.9, fill: 0x2c2e31, out: 0.4, title: 'গাজী হসপিটাল', subtitle: 'এন্ড ডায়াগনস্টিক সেন্টার' }]);
  kit.pane(lane, 1, lane.length - 1, 0.2, 3.2, 0.03, 0xaebfc4, 'plaster');
}

/** The old mint green house: cornices, round-headed windows, a veranda under tin. */
function mintHouse(kit: LandmarkKit): void {
  const [MINT, PALE, WOOD] = [0x6fc8a0, 0x8bd6b4, 0x84552f];
  kit.slab(kit.outline, 0, 8.6, MINT, 'plaster', false);
  const front = looking(kit, ...NORTH);
  const arch = (face: Face, u: number, y: number, w: number, h: number) => {
    const shape = (grow: number) => {
      const s = new THREE.Shape();
      s.moveTo(u - w / 2 - grow, y);
      s.lineTo(u + w / 2 + grow, y);
      s.lineTo(u + w / 2 + grow, y + h);
      s.absarc(u, y + h, w / 2 + grow, 0, Math.PI, false);
      return s;
    };
    kit.plate(face, shape(0.16), 0, 0.09, PALE);
    kit.pane(face, u - w / 2, u + w / 2, y, y + h, 0.11, WOOD, 'plaster');
    for (let k = 1; k < 5; k++) kit.pane(face, u - w / 2 + w * k / 5 - 0.03, u - w / 2 + w * k / 5 + 0.03, y + 0.1, y + h - 0.1, 0.12, 0x2b2320, 'plaster');
  };
  for (const face of kit.faces) {
    const L = face.length;
    for (const [y, h, out] of [[3.9, 0.22, 0.2], [4.15, 0.12, 0.35], [7.9, 0.16, 0.18], [8.35, 0.2, 0.4], [8.55, 0.14, 0.55]]) kit.box(face, -out, L + out, y, y + h, 0, out, PALE);
    for (let u = 0.2; u < L; u += 0.55) kit.box(face, u, u + 0.2, 8.1, 8.35, 0, 0.26, PALE);
    const count = Math.max(2, Math.round(L / 2.6));
    for (let i = 0; i < count; i++) arch(face, L * (i + 0.5) / count, 5.1, 1, 1.6);
    if (face !== front) for (let i = 0; i < count; i++) arch(face, L * (i + 0.5) / count, 1.2, 1, 1.3);
    for (const u of [0, L - 0.45]) kit.box(face, u, u + 0.45, 0, 8.4, 0, 0.14, PALE);
  }
  const L = front.length;
  // The raised middle of the parapet
  const gable = new THREE.Shape();
  gable.moveTo(L * 0.34, 8.65); gable.lineTo(L * 0.66, 8.65); gable.lineTo(L * 0.62, 9.3); gable.quadraticCurveTo(L / 2, 10, L * 0.38, 9.3); gable.closePath();
  kit.plate(front, gable, -0.1, 0.15, MINT);
  kit.box(front, 0, L, 0, 0.55, 0, 1.1, 0x9b978d);
  sheet(kit, front, -0.2, L + 0.2, 2.9, 1.15, 3.6, 0, 0x6b5a4d);
  for (let u = 0.1; u < L; u += (L - 0.2) / 5) kit.box(front, u, u + 0.09, 0.5, 2.95, 0.95, 1.04, 0x4f5a52);
  for (let i = 0; i < 5; i++) kit.pane(front, L * (i + 0.2) / 5, L * (i + 0.75) / 5, 0.6, 2.7, 0.03, [DARK, 0xb23a6b, 0xe4dcc6, DARK, 0x3a5f50][i], 'plaster');
  boards(kit, front, [{ from: 0.2, to: 0.4, y: 2.5, high: 0.8, fill: 0xb7325c, out: 1.2 }, { from: 0.46, to: 0.53, y: 0.8, high: 1.7, fill: 0x20211f, out: 1.12 }]);
}

/** A boundary wall with plaster falling off, mould on top, bills pasted along it. */
const boundary = (color: number, finish: 'plaster' | 'brick', bills: boolean) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, 2.15, color, finish, false);
  const front = looking(kit, ...NORTH);
  const L = front.length;
  const count = Math.round(L / 3.4);
  for (let i = 0; i <= count; i++) kit.box(front, Math.max(0, L * i / count - 0.14), Math.min(L, L * i / count + 0.14), 0, 2.25, 0, 0.07, finish === 'brick' ? 0x9c9488 : 0xa69d8b);
  kit.box(front, 0, L, 2.15, 2.27, -0.3, 0.06, 0x6f6a5f);
  for (let i = 0; i < count; i++) {
    const u = L * i / count + 0.4;
    if (finish === 'plaster' && i % 2) kit.pane(front, u, u + 1.2 + (i % 3) * 0.4, 0.05, 0.7 + (i % 4) * 0.25, 0.015, 0x7d7567, 'plaster');
    if (bills && i % 2 === 0) for (let k = 0; k < 4; k++) {
      kit.pane(front, u + k * 0.6, u + k * 0.6 + 0.52, 0.8, 1.45, 0.03, 0xb93038, 'plaster');
      kit.pane(front, u + k * 0.6, u + k * 0.6 + 0.52, 1.47, 1.75, 0.03, 0xb9d3dc, 'plaster');
    }
  }
};

/** The brick wall again, with a tin-roofed store leaning on it from inside. */
function behindBricks(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 2.7, 0xa39a87, 'plaster', false);
  kit.slab(kit.outline, 2.7, 2.85, 0x7f8584, 'tin');
  const front = looking(kit, ...NORTH);
  const L = front.length;
  kit.box(front, 0, L, 0, 2.3, 0, 0.12, 0xa06248, 'brick');
  for (const u of [0, L / 2 - 0.15, L - 0.3]) kit.box(front, u, u + 0.3, 0, 2.4, 0.1, 0.2, 0x9c9488);
  for (let u = 0.5; u + 0.52 < L; u += 0.6) if (Math.abs(u + 0.26 - L / 2) > 0.5) {
    kit.pane(front, u, u + 0.52, 0.8, 1.45, 0.14, 0xb93038, 'plaster');
    kit.pane(front, u, u + 0.52, 1.47, 1.75, 0.14, 0xb9d3dc, 'plaster');
  }
}

/** Gate of the additional superintendent of police: black and white pillars, blue grille, blue board across. */
function policeGate(kit: LandmarkKit): void {
  const front = looking(kit, ...NORTH);
  const L = front.length;
  kit.slab(kit.outline, 0, 2.3, 0x2d2e2f, 'plaster', false);
  const [g0, g1] = [L * 0.36, L * 0.36 + 3.3];
  kit.pane(front, g0, g1, 0.05, 2.7, 0.02, 0x37432f, 'plaster');
  for (let u = g0; u < g1; u += 0.2) kit.box(front, u, u + 0.05, 0.1, 2.6, 0.04, 0.09, 0x2f7fbd);
  for (const y of [0.15, 1.35, 2.5]) kit.box(front, g0, g1, y, y + 0.09, 0.05, 0.11, 0x2f7fbd);
  for (const u of [g0 - 0.55, g1]) for (let k = 0; k < 7; k++) kit.box(front, u, u + 0.55, k * 0.45, (k + 1) * 0.45, -0.2, 0.2, k % 3 === 2 ? 0xdedcd4 : 0x222324);
  kit.box(front, g0 - 0.8, g1 + 0.8, 3.15, 4.35, 0, 0.2, 0x1f4f96);
  kit.sign(front, g0 - 0.7, g1 + 0.7, 3.2, 4.3, 0.22, { title: 'অতিরিক্ত পুলিশ সুপারের কার্যালয়', subtitle: "'ক' সার্কেল, যশোর", background: '#1f4f96', color: '#ffffff' });
}

/** Janata Hospital, drawn over two plots: tiled band with its name, open loggia on top, salmon sides. */
const janata = (title: string) => (kit: LandmarkKit): void => {
  const [SALMON, GREY, TILE] = [0xd3a083, 0x9d9c98, 0xa5503f];
  kit.slab(kit.outline, 0, 7.4, SALMON, 'plaster', false);
  const front = looking(kit, ...NORTH);
  for (const face of kit.faces) {
    const L = face.length;
    if (face === front) continue;
    kit.box(face, 0, L, 7.4, 9.9, -0.3, 0, SALMON);
    if (face.nx < -0.7 && title.startsWith('এন্ড')) continue;
    for (const y of [1.6, 4.8, 8.2]) for (let u = 1; u + 1.8 < L; u += 3.3) {
      kit.pane(face, u, u + 1.8, y, y + 0.75, 0.03, 0x27343a);
      kit.box(face, u - 0.05, u + 1.85, y - 0.1, y, 0, 0.08, 0xb98a70);
    }
    for (let u = 2.6; u < L; u += 6.6) {
      kit.box(face, u, u + 0.12, 0, 9.8, 0.02, 0.14, 0x8f8a80);
      kit.box(face, u + 0.5, u + 1.3, 3.6, 4.2, 0.02, 0.36, 0xdad8d0);
    }
  }
  const L = front.length;
  kit.box(front, 0, L, 3.2, 10, -0.02, 0.02, GREY);
  kit.box(front, 0, L, 7.4, 7.6, -1.6, 0.6, GREY);
  // Loggia
  kit.pane(front, 0.1, L - 0.1, 8.4, 9.6, 0.05, DARK, 'plaster');
  for (let i = 0; i <= 4; i++) kit.box(front, (L - 0.3) * i / 4, (L - 0.3) * i / 4 + 0.3, 7.5, 9.8, 0.02, 0.6, GREY);
  kit.box(front, 0, L, 7.5, 8.4, 0.02, 0.55, GREY);
  kit.box(front, -0.1, L + 0.1, 9.7, 10, -0.2, 0.75, GREY);
  kit.box(front, 0, L, 6, 7.45, 0.02, 0.62, TILE, 'brick');
  kit.sign(front, 0.2, L - 0.2, 6.15, 7.3, 0.65, { title, color: '#1d5c94', background: '#d8e6ea' });
  // Grilled windows
  for (let u = 0.4; u + 2 < L; u += 2.5) {
    kit.pane(front, u, u + 2, 4, 5.8, 0.04, 0x39444a);
    for (let k = 0; k <= 5; k++) kit.box(front, u + k * 0.39, u + k * 0.39 + 0.05, 4, 5.8, 0.08, 0.13, 0xdad4c2);
    for (let y = 4; y < 5.9; y += 0.44) kit.pane(front, u, u + 2, y, y + 0.05, 0.14, 0xdad4c2, 'plaster');
  }
  kit.box(front, 0, L, 3.45, 3.9, 0.02, 0.9, GREY);
  sheet(kit, front, 0, L, 2.7, 1, 3.5, 0.9, 0xc9bd9e);
  kit.pane(front, 0.1, L - 0.1, 0.35, 2.8, 0.03, 0x24282b, 'plaster');
  for (let i = 0; i <= 3; i++) kit.box(front, (L - 0.6) * i / 3, (L - 0.6) * i / 3 + 0.6, 0, 2.9, 0, 0.25, 0xd8ccb0);
  kit.pane(front, L * 0.42, L * 0.58, 0.6, 2.2, 0.05, 0x2f5fa8, 'plaster');
  kit.box(front, 0, L, 0, 0.35, 0, 0.9, 0xb5afa0);
};

/** Queens Hospital: eight pale blue floors with pink edges, and the low red wing towards the bridge. */
function queens(kit: LandmarkKit): void {
  const front = block({ side: SOUTH, top: 25.4, wall: 0xb9cfdf, frame: 0xe6ecef, every: 3.8, bands: 0xe3e8ea, shops: [0x51606a, 0x7f8c92], open: 1, boards: [
    { from: 0.15, to: 0.85, y: 3.7, high: 1.5, fill: 0x2a5f9e, title: 'কুইন্স হসপিটাল' },
  ] })(kit);
  for (const u of [0.1, front.length / 2 - 0.35, front.length - 0.8]) kit.box(front, u, u + 0.7, 5.4, 25.4, 0, 0.35, 0xd58f98);
  const west = looking(kit, -1, -0.2);
  kit.box(west, 0, 9, 0, 6.6, 0, 0.5, 0xa0333b);
  kit.box(west, west.length - 9, west.length, 0, 6.6, 0, 0.5, 0xa0333b);
}

/** Maroon, with a great green arched window on every floor. */
function maroonArches(kit: LandmarkKit): void {
  const front = block({ side: SOUTH, top: 15.8, wall: 0x9d4c56, frame: 0xd9c9c4, every: 4.6, bands: 0xd8c7bd, shops: [0x5a666a, 0x8a9296], open: 1, boards: [{ from: 0.02, to: 0.3, y: 3.6, high: 1.6, fill: 0x4aa3cc }] })(kit);
  const u = front.length / 2;
  for (const y of [6.7, 9.8, 12.9]) {
    const s = new THREE.Shape();
    s.moveTo(u - 1.6, y); s.lineTo(u + 1.6, y); s.lineTo(u + 1.6, y + 0.6); s.absarc(u, y + 0.6, 1.6, 0, Math.PI, false);
    kit.plate(front, s, 0.05, 0.16, 0x3f8f7a);
    for (let k = -2; k <= 2; k++) kit.box(front, u + k * 0.6 - 0.03, u + k * 0.6 + 0.03, y, y + 1.8, 0.17, 0.2, 0xd8c7bd);
  }
}

const olive = block({ side: SOUTH, top: 15.6, wall: 0xa8945a, frame: 0xe2dcc6, shade: 0xc3b27a, bands: 0xc9bc8c, every: 2.8, shops: [0x4d5f58, 0x77705f], open: 1, awning: 0x5f655f, boards: [
  { from: 0.05, to: 0.5, y: 3.4, high: 1, fill: 0xd8d6c8 }, { from: 0.56, to: 0.95, y: 3.4, high: 1, fill: 0x9fb9b2 },
] });

/** Mouldy concrete, plaster gone in places, bushes growing out of it. */
const weathered = (top: number, list: readonly Board[]) => (kit: LandmarkKit): void => {
  const front = block({ side: SOUTH, top, wall: 0x9b958a, frame: 0x6b6458, shade: 0x857f74, bands: 0x7d776c, every: 3.1, balcony: 0x7a766e, shops: [0x5b6266, 0x4b5d4f, 0x6f5a48], open: 1, awning: 0x6b5c50, boards: list })(kit);
  for (let i = 0; i < 9; i++) {
    const [u, y] = [((i * 37) % 10) / 10 * (front.length - 1.4), 3.7 + (i * 1.9) % (top - 5)];
    kit.pane(front, u, u + 0.8 + (i % 3) * 0.3, y, y + 0.6 + (i % 2) * 0.5, 0.02, i % 3 ? 0x8a5640 : 0x5f5a50, i % 3 ? 'brick' : 'plaster');
  }
};

/** Teal walls between terracotta slabs and sunshades. */
const tealHouse = (top: number, list: readonly Board[]) => (kit: LandmarkKit): void => {
  const TERRACOTTA = 0xb5603f;
  block({ side: SOUTH, top, wall: 0x3fa7a0, frame: 0xe0d8c8, every: 3.3, shops: [0x44525a, 0x6b4a3c], open: 1, parapet: 0, boards: list })(kit);
  for (const face of kit.faces) {
    const L = face.length;
    for (let y = 3.4; y <= top + 0.1; y += 3.1) {
      kit.box(face, -0.6, L + 0.6, y - 0.16, y + 0.06, -0.1, 0.8, TERRACOTTA);
      kit.box(face, 0, L, y + 0.06, y + 0.7, 0.45, 0.55, 0xc97a55);
    }
    if (L > 5) kit.box(face, L * 0.62, L * 0.62 + 0.5, 3.4, top + 1, 0, 0.6, TERRACOTTA);
  }
};

const creamTower = (top: number) => block({ side: SOUTH, top, wall: 0xdcd2ae, frame: 0x2e62ac, bands: 0xefe9d2, every: 2.6, shops: [0x6b7478, 0x4d6b80], open: 0, awning: 0x7a7e78 });

function creamFlats(kit: LandmarkKit): void {
  const front = block({ side: SOUTH, top: 15.6, wall: 0xd9cdb4, frame: 0x3f74b5, every: 2.9, bands: 0xe8dfca, shops: [0x51606a, 0x7a5a44], open: 2, awning: 0xa9343c })(kit);
  const east = looking(kit, 1, 0.2);
  kit.box(east, 0, east.length * 0.35, 3.4, 15.6, 0, 0.12, 0xcf9d8c);
  kit.box(front, 0.2, 1.8, 4, 14.8, 0, 0.16, 0x3b6b8c);
}

/** Uttara Private Hospital: orange brick and dark glass to the road, bright blue along the side. */
function uttara(kit: LandmarkKit): void {
  const [ORANGE, BLUE] = [0xa9694a, 0x2f55b8];
  kit.slab(kit.outline, 0, 10.2, BLUE, 'plaster', false);
  const front = looking(kit, ...SOUTH);
  const L = front.length;
  for (const face of kit.faces) {
    kit.box(face, 0, face.length, 10.2, 10.6, -0.1, 0.35, 0x37393c);
    if (face === front) continue;
    for (const y of [1.2, 4.6, 7.8]) for (let u = 1.4; u + 1.2 < face.length; u += 3.8) window(kit, face, u, y, 1.2, 1.3, 0xdfe5ea, y > 1.5 ? 0xe5e8ec : undefined);
  }
  kit.pane(front, 0, L, 0, 10.2, 0.02, ORANGE, 'plaster');
  kit.pane(front, 0.3, L - 0.3, 3.4, 6.3, 0.06, 0x2c3a2a);
  for (let u = 0.3; u < L; u += 1.3) kit.box(front, u, u + 0.06, 3.4, 6.3, 0.05, 0.1, 0x8f9a5a);
  for (let u = 0.8; u + 1.1 < L; u += 2.4) window(kit, front, u, 8, 1.1, 1.3, 0x2f62b8);
  kit.box(front, 0, L, 6.4, 7.6, 0, 0.3, 0xdcd6cf);
  kit.sign(front, 0.1, L - 0.1, 6.45, 7.55, 0.32, { title: 'উত্তরা প্রাইভেট হসপিটাল', color: '#b0342f', background: '#dcd6cf' });
  kit.pane(front, 0.4, L - 0.4, 0.1, 2.9, 0.05, 0x20282c);
  kit.box(front, 0, L, 2.95, 3.35, 0, 0.7, 0x4a4d4e);
  const room = kit.outline.map(({ x, z }) => {
    const c = kit.outline.reduce((sum, p) => ({ x: sum.x + p.x / kit.outline.length, z: sum.z + p.z / kit.outline.length }), { x: 0, z: 0 });
    return { x: c.x + (x - c.x) * 0.45, z: c.z + (z - c.z) * 0.45 };
  });
  kit.slab(room, 10.2, 13, 0x96604a, 'brick');
}

/** White, its corner rounded off by balconies trimmed in blue and orange. */
function whiteHouse(kit: LandmarkKit): void {
  const front = block({ side: SOUTH, top: 10, wall: 0xdfe3e2, frame: 0x3d5f7d, every: 3.4, shops: [0x5f7078, 0x4a6a55, 0x7a5a44], open: 2, awning: 0x5b6063, boards: [{ from: 0.05, to: 0.35, y: 3.3, high: 1.1, fill: 0x7a3f8f }] })(kit);
  for (const y of [3.5, 6.6]) {
    kit.box(front, 0, front.length * 0.45, y - 0.12, y + 0.95, 0.75, 0.9, 0xe9ecea);
    kit.box(front, 0, front.length * 0.45, y + 0.95, y + 1.05, 0.72, 0.95, 0x3b7fb8);
    kit.box(front, 0, front.length * 0.45, y - 0.25, y - 0.12, 0, 0.95, 0xd98242);
  }
  for (const face of kit.faces) kit.box(face, 0, face.length, 9.6, 9.75, 0, 0.2, 0xd98242);
}

/** Fruit and tea under patched tarpaulins. */
function fruitStalls(kit: LandmarkKit): void {
  const front = looking(kit, ...SOUTH);
  const L = front.length;
  kit.slab(kit.outline, 0, 2.7, 0x7d6a54, 'tin', false);
  kit.pane(front, 0.1, L - 0.1, 0.1, 2.3, 0.02, 0x2b2622, 'plaster');
  const count = Math.round(L / 2.8);
  for (let i = 0; i < count; i++) {
    const [u0, u1] = [L * i / count, L * (i + 1) / count - 0.1];
    tarp(kit, front, u0, u1, [0x3f6fa8, 0x8f8f86, 0x4d7a56, 0xa8643c][i % 4], 1.4);
    kit.box(front, u0 + 0.2, u1 - 0.2, 0, 0.8, 0.35, 1.1, 0x8a6a45);
    for (let k = 0; k < 4; k++) kit.box(front, u0 + 0.28 + k * 0.52, u0 + 0.72 + k * 0.52, 0.8, 1.05, 0.42, 1.02, [0xd98a2b, 0x7fae3c, 0xc23a30, 0xe0c94a][(i + k) % 4]);
  }
}

export const JAIL_ROAD_EAST: Record<string, Landmark> = {
  'way/571971195': { height: 7, roof: 6.95, far: 0x8d8a83, build: surgicalStores },
  'way/1013209282': { height: 7, roof: 7.05, far: 0x9a7a66, build: sudipto },
  'way/571971200': { height: 7.2, roof: 6.95, far: 0xa39a8c, build: famousDental },
  'way/571971201': { height: 10.6, roof: 9.85, far: 0xb3b3aa, build: histoLab },
  'way/571971202': { height: 17, roof: 16.25, far: 0xdcdfb8, build: daktarBari },
  'way/571971216': { height: 8.3, roof: 3.8, far: 0x3f73a8, build: blueRoof },
  'way/571971217': { height: 13.4, roof: 12.65, far: 0xcdc5c0, build: motherClinic },
  'way/571971220': { height: 10.7, roof: 9.85, far: 0xb4c0bd, build: aristocrat },
  'way/571971228': { height: 3.4, roof: 3.45, far: 0x6b665c, build: stalls(NORTH, 0xa7a295, [0x3a3d40], undefined, [
    { from: 0, to: 1, y: 2.75, high: 1.4, fill: 0x232021, title: 'Babu Hair', subtitle: 'Gents Parlour', color: '#f0a83a' }]) },
  'way/571971226': { height: 3.4, roof: 3.45, far: 0x8f8a80, build: stalls(NORTH, 0xb8b2a4, [0x4b6b85, 0x3a3d40], 0x6b5a4d, [{ from: 0.1, to: 0.6, y: 3, high: 1, fill: 0xc33a36 }]) },
  'way/571971224': { height: 3.4, roof: 3.45, far: 0x8f8a80, build: stalls(NORTH, 0xc3bda9, [0x33383a], 0x6b5a4d, [{ from: 0.3, to: 0.9, y: 3, high: 0.8, fill: 0xb7325c }]) },
  'way/571971222': { height: 3.4, roof: 3.45, far: 0x8f8a80, build: stalls(NORTH, 0xb8c9ba, [0x2f4a42, 0x33383a], 0x6b5a4d, [{ from: 0.1, to: 0.5, y: 3, high: 0.9, fill: 0xd8b83a }]) },
  'way/571971284': { height: 10, roof: 7.45, far: 0xb98f7c, build: janata('এন্ড ডায়াগনস্টিক লিঃ') },
  'way/571971282': { height: 10, roof: 7.45, far: 0xb98f7c, build: janata('জনতা হসপিটাল') },
  'way/571971290': { height: 2.9, far: 0x96604a, build: behindBricks },
  'way/571971288': { height: 2.9, far: 0x96604a, build: behindBricks },
  'way/1442543549': { height: 19.5, roof: 18.75, far: 0xd2caad, build: creamTower(18.7) },
  'way/1442543548': { height: 13.4, roof: 12.55, far: 0xd2caad, build: creamTower(12.5) },
  'way/571971181': { height: 26.2, roof: 25.45, far: 0xb7c6d2, build: queens },
  'way/571971180': { height: 16.6, roof: 15.85, far: 0x9a5660, build: maroonArches },
  'way/571971178': { height: 16.4, roof: 15.65, far: 0xa3925f, build: olive },
  'way/571971177': { height: 10.7, roof: 9.95, far: 0x938d83, build: weathered(9.9, [{ from: 0.1, to: 0.45, y: 3.3, high: 1, fill: 0x3b8f86 }, { from: 0.5, to: 0.9, y: 3.3, high: 0.9, fill: 0x24282a }]) },
  'way/571971176': { height: 13.6, roof: 12.85, far: 0x938d83, build: weathered(12.8, [{ from: 0.05, to: 0.3, y: 3.3, high: 1, fill: 0xd9b92a }, { from: 0.4, to: 0.75, y: 3.3, high: 1.1, fill: 0x2f7a5c }]) },
  'way/571971174': { height: 10, roof: 9.75, far: 0x5a9a92, build: tealHouse(9.7, [{ from: 0.08, to: 0.32, y: 3.7, high: 1.4, fill: 0x2c3632, out: 1 }, { from: 0.38, to: 0.62, y: 3.7, high: 1.2, fill: 0xcfd4d4, out: 1 }]) },
  'way/1013209281': { height: 7, roof: 6.65, far: 0x5a9a92, build: tealHouse(6.6, [{ from: 0.2, to: 0.7, y: 3.7, high: 1.5, fill: 0xc9b23a, out: 1 }]) },
  'way/571971152': { height: 16.4, roof: 15.65, far: 0xd0bfa8, build: creamFlats },
  'way/1012309519': { height: 13, roof: 10.25, far: 0x7f6070, build: uttara },
  'way/1012309520': { height: 11.4, roof: 10.65, far: 0x4a66b0, build: block({ side: SOUTH, top: 10.6, wall: 0x3059bd, frame: 0xdfe5ea, shade: 0xe5e8ec, bands: 0x26448f, every: 3.6 }) },
  'way/571971156': { height: 3.4, roof: 3.45, far: 0x6f7f74, build: stalls(SOUTH, 0x9a958a, [0x3d6b52, 0x6b6f70], 0x4d7a63, [{ from: 0.1, to: 0.8, y: 3.1, high: 1.3, fill: 0xd6d9d4 }]) },
  'way/571971160': { height: 10.8, roof: 10.05, far: 0xd0d5d4, build: whiteHouse },
  'way/571971159': { height: 3.4, roof: 3.45, far: 0x86806f, build: stalls(SOUTH, 0x9a958a, [0x7a3a2e, 0x5a666a], 0x6b5c50, [
    { from: 0.1, to: 0.62, y: 3.1, high: 1.4, fill: 0xc3262b, title: 'চট্টগ্রাম মেডিকো', color: '#f5e03a' }], 1) },
  'way/571971167': { height: 3.4, roof: 3.45, far: 0x56705f, build: stalls(SOUTH, 0x8f958a, [0x2f7a4f, 0x3a3d40], 0x4b4f50, [{ from: 0.25, to: 0.85, y: 3, high: 0.9, fill: 0x2b7a42, title: 'QUEEN BEE', color: '#f2dc4a' }], 1) },
  'way/571971166': { height: 3.4, roof: 3.45, far: 0x56705f, build: stalls(SOUTH, 0x8f958a, [0x3a3d40, 0x5a666a], 0x4b4f50, [{ from: 0.1, to: 0.9, y: 3.2, high: 1.7, fill: 0xb9302d }]) },
};

const EAST_NORTH = [-0.34, 0.94] as const;
/** Metres east and north of 23.16868, 89.2119; corners run clockwise on the map. */
type Spot = readonly [east: number, north: number];

/** A strip along the northern kerb: its front from one spot to another, and how deep it goes. */
const strip = (from: Spot, to: Spot, depth: number): Spot[] => {
  const [e, n] = [EAST_NORTH[0] * depth, EAST_NORTH[1] * depth];
  return [[from[0] + e, from[1] + n], [to[0] + e, to[1] + n], to, from];
};

const wall = (far: number, build: Landmark['build']): Landmark => ({ height: 2.3, far, build });
const EXTRAS: { id: string; corners: readonly Spot[]; landmark: Landmark }[] = [
  { id: 'jail-road/mint-house', corners: strip([52, 25], [65.6, 29.7], 7), landmark: { height: 8.7, roof: 8.65, far: 0x6db497, build: mintHouse } },
  { id: 'jail-road/cream-wall', corners: strip([66.4, 29.4], [75.6, 32.5], 0.3), landmark: wall(0xc9bda0, boundary(0xd2c4a4, 'plaster', false)) },
  { id: 'jail-road/garden-wall', corners: strip([88, 36.3], [100, 40.4], 0.3), landmark: wall(0xa79e8c, boundary(0xb9ad97, 'plaster', true)) },
  { id: 'jail-road/brick-wall', corners: strip([134.6, 52.4], [140.2, 54.4], 0.25), landmark: wall(0x96604a, boundary(0xa06248, 'brick', true)) },
  { id: 'jail-road/long-wall', corners: strip([159.4, 61.1], [208.6, 79], 0.3), landmark: wall(0xa39a87, boundary(0xb3a78f, 'plaster', false)) },
  { id: 'jail-road/police-gate', corners: strip([209, 79.2], [218.5, 83.4], 0.4), landmark: { height: 4.4, far: 0x3a4a5a, build: policeGate } },
  { id: 'jail-road/fruit-stalls', corners: [[-97, -33.6], [-83, -30.6], [-82.5, -33], [-96.5, -36]], landmark: { height: 2.7, roof: 2.75, far: 0x6f6a60, build: fruitStalls } },
];

const POLES: readonly Spot[] = [
  [-79, -11.4], [-52, -5.8], [-23.5, 0.2], [8.6, 8.7], [32, 16.9], [57, 25.2], [82.5, 33.6], [117, 44.7], [139, 52.6], [166, 62.4], [194, 72.4],
  [-72, -27.4], [-45, -21.8], [-9, -14.4], [16, -7], [47, 4], [74, 13], [103, 22.6], [131, 32], [162, 43], [190, 53],
];
const WIRES = POLES.flatMap((_, n) => (n === 10 || n === 20 ? [] : [[n, n + 1] as const])).concat([[1, 11], [3, 13], [7, 17]]);

const place = (projection: GeoProjection) => {
  const middle = projection.project(23.16868, 89.2119);
  return ([east, north]: Spot): Point2D => ({ x: middle.x + east, z: middle.z - north });
};

export function jailRoadEastExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  return EXTRAS.map(({ id, corners, landmark }) => {
    const outline = corners.map(spot);
    if (landmark.build !== mintHouse) return { id, landmark, outline };
    return { id, outline, landmark: { ...landmark, build: (kit) => {
      mintHouse(kit);
      hangWires(kit, POLES.map(spot), WIRES);
    } } };
  });
}

export function jailRoadEastTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = place(projection);
  const trees: [number, number, TreeKind, number][] = [
    // Rickshaws wait in the shade of these
    [-74, -30, 'neem', 1.2], [-66, -28.5, 'mango', 1.1], [-57, -27, 'neem', 1.3], [-49, -26, 'neem', 1.15],
    [70, 35.5, 'mango', 1.2], [93, 43, 'mango', 1.2], [99, 45, 'rain', 1.1],
    [138, 57, 'mango', 0.95], [152.5, 73, 'rain', 1.3], [161, 65.5, 'coconut', 1.1], [163, 76, 'mango', 1.3],
    [178, 84, 'mango', 1.3], [185, 75, 'neem', 1.2], [191, 77, 'mango', 1.3], [198, 79.5, 'mango', 1.25], [213, 89, 'mango', 1.3], [221, 87, 'mango', 1.1],
    [165, 39, 'neem', 0.9],
  ];
  return trees.map(([east, north, kind, size]) => ({ ...spot([east, north]), kind, size }));
}

/** The planted trees above are all there are along this road. */
export function jailRoadEastPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const { x, z } = place(projection)([0, 0]);
  return (px, pz) => {
    const [east, north] = [px - x, z - pz];
    if (east < -97 || east > 222) return false;
    const middle = east < -8 ? -5.5 + (east + 8) * 0.21 : -5.5 + (east + 8) * 0.35;
    return Math.abs(north - middle) < 15;
  };
}
