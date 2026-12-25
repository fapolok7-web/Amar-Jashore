import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import { inset, LandmarkKit, type Face } from './landmarkKit';

/**
 * Mujib Road just south of Daratana, house by house. Ground plans come from OpenStreetMap; storeys, colours and signs
 * were read off street photographs on Mapillary by Shafayat_808 (4 April 2026, CC BY-SA 4.0). Nothing of the photographs
 * themselves is used. Backs and other sides nobody photographed are guesses.
 */
const SHUTTERS = [0x4d6b58, 0x3f5c7c, 0x7d8486, 0xa8842f, 0x5c7466];
const RUST = 0x8d5a3e;
const TIN = 0x9aa0a0;
const BAMBOO = 0x9b7b4c;
const GLASS = 0x27363c;
const WOOD = 0x7a5636;

/** The road runs south-west: from it, houses on the left look north-west, those on the right south-east. */
const left = (kit: LandmarkKit): Face => kit.facing(-0.88, -0.47);
const right = (kit: LandmarkKit): Face => kit.facing(0.88, 0.47);

export const at = (kit: LandmarkKit, face: Face, u: number, y: number, d: number): number[] => {
  const { x, z } = kit.point(face, u, d);
  return [x, y, z];
};

/** A sheet of corrugated iron, seen from above and below. */
export function sheet(kit: LandmarkKit, face: Face, u0: number, u1: number, y0: number, d0: number, y1: number, d1: number, color: number): void {
  const [a, b, c, d] = [at(kit, face, u0, y0, d0), at(kit, face, u1, y0, d0), at(kit, face, u1, y1, d1), at(kit, face, u0, y1, d1)];
  kit.quad([a, b, c, d], color, 'tin');
  kit.quad([d, c, b, a], 0x5b5148, 'tin');
}

/** Roller shutters between piers. */
export function shutters(kit: LandmarkKit, face: Face, u0: number, u1: number, options: { top?: number; bay?: number; pier?: number; colors?: number[]; open?: number }): void {
  const { top = 2.6, pier = 0xb7b0a2, colors = SHUTTERS, open = -1 } = options;
  const count = Math.max(1, Math.round((u1 - u0) / (options.bay ?? 2.8)));
  const bay = (u1 - u0) / count;
  for (let i = 0; i < count; i++) {
    const [a, b] = [u0 + i * bay + 0.16, u0 + (i + 1) * bay - 0.16];
    const color = colors[i % colors.length];
    if (i === open) kit.pane(face, a, b, 0.15, top, 0.03, 0x17191a, 'plaster');
    else {
      kit.pane(face, a, b, 0.15, top, 0.03, color, 'plaster');
      for (let y = 0.4; y < top; y += 0.36) kit.pane(face, a, b, y, y + 0.05, 0.045, new THREE.Color(color).multiplyScalar(0.6).getHex(), 'plaster');
    }
    kit.box(face, a - 0.1, b + 0.1, top, top + 0.32, 0, 0.16, 0x4a4d4e);
  }
  for (let i = 0; i <= count; i++) {
    const u = Math.min(u1 - 0.14, Math.max(u0 + 0.14, u0 + i * bay));
    kit.box(face, u - 0.14, u + 0.14, 0, top + 0.32, 0, 0.12, pier);
  }
}

/** A window with frame, bars and, if wished, a concrete sunshade. */
export function window(kit: LandmarkKit, face: Face, u: number, y: number, width: number, height: number, frame: number, shade?: number): void {
  kit.box(face, u - 0.07, u + width + 0.07, y - 0.07, y + height + 0.07, 0, 0.05, frame);
  kit.pane(face, u, u + width, y, y + height, 0.06, GLASS);
  for (let k = 1; k < 4; k++) kit.pane(face, u + width * k / 4 - 0.02, u + width * k / 4 + 0.02, y, y + height, 0.075, frame, 'plaster');
  if (shade !== undefined) kit.box(face, u - 0.25, u + width + 0.25, y + height + 0.12, y + height + 0.22, 0, 0.55, shade);
}

const CLOTH = [0xc86f80, 0xe8d8c0, 0x5f74a6, 0xe8b4c0, 0x3a3d47, 0xdcb868, 0x93bfc2, 0xa87fae, 0xd9e2e5, 0xb35a56];
/** Clothes on hangers, row above row. */
export function clothes(kit: LandmarkKit, face: Face, u0: number, u1: number, d: number, seed: number): void {
  for (const [row, y] of [[0, 1.75], [1, 1.05]]) {
    let n = seed + row * 7;
    for (let u = u0; u < u1 - 0.3; u += 0.42) {
      const color = CLOTH[(n * 7 + (n >> 1)) % CLOTH.length];
      kit.pane(face, u, u + 0.36, y - 0.12 * (n % 2), y + 0.6, d + 0.05 * (n % 3), color, 'plaster');
      n++;
    }
    kit.box(face, u0, u1, y + 0.62, y + 0.65, d - 0.02, d + 0.02, BAMBOO);
  }
}

/** Market table, as they line the pavement before the shops open. */
export function table(kit: LandmarkKit, face: Face, u: number, d: number): void {
  kit.box(face, u, u + 1.7, 0.72, 0.8, d - 0.35, d + 0.35, WOOD);
  for (const [a, b] of [[0.05, -0.32], [1.57, -0.32], [0.05, 0.24], [1.57, 0.24]]) kit.box(face, u + a, u + a + 0.08, 0, 0.72, d + b, d + b + 0.08, WOOD);
}

function bamboo(kit: LandmarkKit, face: Face, u0: number, u1: number, top: number, d: number): void {
  for (let u = u0; u <= u1; u += 1.25) kit.box(face, u, u + 0.07, 0, top, d - 0.05, d, BAMBOO);
  for (const y of [top * 0.45, top * 0.85]) kit.box(face, u0, u1, y, y + 0.06, d - 0.05, d + 0.02, BAMBOO);
}

/** Turquoise block of four storeys on the corner. */
function turquoise(kit: LandmarkKit): void {
  const [WALL, FRAME] = [0x74aeac, 0xa3cbc8];
  kit.slab(kit.outline, 0, 13.2, WALL, 'plaster', false);
  const front = left(kit);
  for (const face of kit.faces) {
    if (face !== front) for (const y of [4.4, 7.6, 10.8]) for (let u = 1; u + 1.5 < face.length; u += 3) window(kit, face, u, y, 1.4, 1.3, 0xc9b6bd, 0x79c1c0);
    kit.box(face, 0, face.length, 13.2, 13.9, -0.2, 0.25, FRAME);
  }
  const L = front.length;
  shutters(kit, front, 0, L, { bay: 2.1, colors: [0x5a666a, 0x7d8486], open: 1 });
  sheet(kit, front, 0, L, 2.75, 0.62, 3.1, 0, RUST);
  for (const y of [3.4, 6.7, 9.9]) {
    kit.pane(front, 0.2, L - 0.2, y + 0.75, y + 2.7, 0.03, GLASS);
    kit.box(front, 0, L, y - 0.05, y + 0.12, 0, 0.55, FRAME);
  }
  for (let i = 0; i <= 5; i++) {
    const u = 0.1 + (L - 0.2) * i / 5;
    kit.box(front, u - 0.1, u + 0.1, 3.3, 13.2, 0, 0.45, FRAME);
  }
}

/** Bright green house with orange piers under a broad roof slab. */
function greenHouse(kit: LandmarkKit): void {
  const [WALL, TRIM] = [0x84bd3d, 0xd8502a];
  kit.slab(kit.outline, 0, 10.4, WALL, 'plaster', false);
  kit.slab(inset(kit.outline, -0.6), 10.35, 10.6, WALL);
  const front = left(kit);
  for (const face of kit.faces) {
    const L = face.length;
    const bays = Math.max(2, Math.round(L / 3.2));
    for (const y of [3.45, 6.9]) kit.box(face, 0, L, y, y + 0.2, 0, 0.5, y > 5 ? TRIM : WALL);
    kit.box(face, -0.6, L + 0.6, 10.3, 10.42, 0.55, 0.64, TRIM);
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(L - 0.2, Math.max(0.2, L * i / bays));
      kit.box(face, u - 0.2, u + 0.2, face === front ? 0 : 3.45, 10.35, 0, 0.28, TRIM);
    }
    for (const y of [4.7, 8.1]) for (let i = 0; i < bays; i++) window(kit, face, L * (i + 0.5) / bays - 0.7, y, 1.4, 1.35, 0xb9c7c4);
  }
  shutters(kit, front, 0.4, front.length - 0.4, { bay: 2.8, colors: [0x46585c, 0x5a6d64, 0x3d5662], pier: TRIM, open: 2 });
  kit.box(front, 0.4, front.length - 0.4, 2.95, 3.4, 0.16, 0.24, 0x2f6e86);
}

/** Two houses on one plot: the lime green hotel and the fashion shop behind its concrete lattice. */
function hotelAndLattice(kit: LandmarkKit): void {
  const [p0, p1, p2, p3, p4] = kit.outline;
  const split = { x: p3.x + (p4.x - p3.x) * 0.67, z: p3.z + (p4.z - p3.z) * 0.67 };
  const [LIME, CREAM] = [0xa3b94f, 0xd9cfae];
  const hotel = [p1, p2, p3, split];
  const shop = [p0, p1, split, p4];
  kit.slab(hotel, 0, 6.4, LIME, 'plaster', false);
  kit.slab(inset(hotel, -0.4), 6.35, 6.55, 0x8aa241);
  kit.slab(shop, 0, 9.4, CREAM, 'plaster', false);

  const a = LandmarkKit.facesOf(hotel)[0];
  shutters(kit, a, 0.2, a.length - 0.2, { bay: 2.6, colors: [0xa8842f, 0x5c5243, 0xa8842f, 0x4d6b58], open: 3 });
  sheet(kit, a, 0, a.length, 2.75, 0.62, 3.25, 0, 0x6d5f50);
  for (const u of [1.6, 6.2, 10.8]) window(kit, a, u, 4.1, 1.6, 1.4, 0x5c6b39, 0x8aa241);
  kit.box(a, 14.2, 15.9, 3.7, 5.6, 0, 0.12, 0xd98aa2);
  // The hotel's board stands on two poles on the roof
  for (const u of [11.3, 13.3]) kit.box(a, u, u + 0.1, 6.5, 8.2, -1.1, -1, 0x4c5355);
  kit.box(a, 11, 13.6, 8, 10.9, -1.16, -1, 0xe5e8e6);
  kit.sign(a, 11.1, 13.5, 8.1, 10.8, -0.98, { title: 'যশোর', background: '#1f7fa6', color: '#ffffff', subtitle: 'আবাসিক হোটেল' });
  for (const side of LandmarkKit.facesOf(hotel).slice(1, 3)) for (let u = 1.5; u + 1.5 < side.length; u += 4) window(kit, side, u, 4.1, 1.4, 1.3, 0x5c6b39, 0x8aa241);

  const b = LandmarkKit.facesOf(shop)[0];
  const L = b.length;
  shutters(kit, b, 0.1, L - 0.1, { bay: 2.7, colors: [0x3d4c49, 0x4d6b58], open: 1 });
  kit.box(b, 0.1, L - 0.1, 2.7, 3.95, 0, 0.34, 0x101112);
  kit.sign(b, 0.6, L - 0.6, 2.8, 3.85, 0.36, { title: 'DREAM', subtitle: 'FASHION CLUB', color: '#f2cf2f' });
  kit.pane(b, 0.1, L - 0.1, 4.1, 9.1, 0.02, 0x1b2022, 'plaster');
  for (let u = 0.2; u < L; u += 0.42) kit.box(b, u, u + 0.09, 4.1, 9.1, 0.1, 0.2, 0x8c8a80);
  for (let y = 4.2; y < 9.1; y += 0.38) kit.pane(b, 0.1, L - 0.1, y, y + 0.09, 0.21, 0x9c9a8e, 'plaster');
  kit.box(b, -0.1, L + 0.1, 9.1, 10.1, -0.3, 0.6, CREAM, 'plaster', 0.25);
}

/** Tiled gatehouse under a round green canopy. */
function pavilion(kit: LandmarkKit): void {
  const [TILE, GREEN] = [0xced2d6, 0x86c440];
  kit.slab(kit.outline, 0, 4.3, TILE, 'plaster', false);
  for (const face of kit.faces) {
    for (let y = 0.5; y < 4.2; y += 0.5) kit.pane(face, 0, face.length, y, y + 0.035, 0.02, 0x8d959c, 'plaster');
    for (let u = 0.6; u < face.length; u += 0.75) kit.pane(face, u, u + 0.035, 0, 4.3, 0.025, 0xa4abb1, 'plaster');
    kit.box(face, 0, face.length, 3.1, 3.25, 0, 0.06, 0xc79a45);
    if (face.length > 5) {
      const m = face.length / 2;
      kit.box(face, m - 0.95, m + 0.95, 1.1, 2.7, 0, 0.08, 0xb08d3c);
      for (let y = 1.2; y < 2.65; y += 0.2) kit.pane(face, m - 0.85, m + 0.85, y, y + 0.1, 0.09, 0x4a3d20, 'plaster');
    }
  }
  const front = left(kit);
  const middle = kit.point(front, front.length / 2, -3.6);
  const ring = (radius: number) => Array.from({ length: 20 }, (_, i) => ({ x: middle.x + Math.cos(-i * Math.PI / 10) * radius, z: middle.z + Math.sin(-i * Math.PI / 10) * radius }));
  const round = ring(4.1);
  const area = round.reduce((sum, p, i) => sum + p.x * round[(i + 1) % 20].z - round[(i + 1) % 20].x * p.z, 0);
  const own = kit.outline.reduce((sum, p, i) => sum + p.x * kit.outline[(i + 1) % kit.outline.length].z - kit.outline[(i + 1) % kit.outline.length].x * p.z, 0);
  const circle = Math.sign(area) === Math.sign(own) ? round : round.reverse();
  for (let i = 0; i < 20; i += 2) {
    const p = circle[i];
    kit.geometry(new THREE.BoxGeometry(0.16, 0.6, 0.16), new THREE.Matrix4().makeTranslation(p.x + (middle.x - p.x) * 0.12, 4.7, p.z + (middle.z - p.z) * 0.12), TILE);
  }
  kit.slab(circle, 5.0, 5.55, GREEN);
}

const ROW = [
  { title: 'পাঞ্জাবী কর্ণার', background: '#1c6ea4', color: '#ffffff' },
  { title: 'পাঞ্জাবী', background: '#d9d7d2', color: '#b3262b' },
  { background: 0xd9b63a }, { background: 0x2d5f8c }, { background: 0x8f9896 },
] as const;

/** One long row of single-storey shops under a wall of signs. */
function shopRow(first: number) {
  return (kit: LandmarkKit): void => {
    kit.slab(kit.outline, 0, 3.9, 0xaaa495, 'plaster', false);
    let n = first;
    for (const face of kit.faces) {
      if (face.nx * -0.88 + face.nz * -0.47 < 0.7 || face.length < 3) continue;
      shutters(kit, face, 0, face.length, { bay: 2.5, open: first + 3 });
      const count = Math.max(1, Math.round(face.length / 4.4));
      const bay = face.length / count;
      for (let i = 0; i < count; i++, n++) {
        const board = ROW[n % ROW.length];
        const [u0, u1] = [i * bay + 0.08, (i + 1) * bay - 0.08];
        kit.box(face, u0, u1, 2.95, 4.35, 0, 0.32, 'title' in board ? 0xb9c0c2 : board.background, 'plaster', 0.18);
        if ('title' in board) kit.sign(face, u0 + 0.06, u1 - 0.06, 3.02, 4.28, 0.35, board, 0.17);
      }
    }
  };
}

/** Bookshop with a peeling wall above green and blue shutters. */
function boiBithi(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 4.1, 0xc9c3b4, 'plaster', false);
  const front = right(kit);
  for (const face of [front, kit.facing(0.7, -0.72)]) {
    shutters(kit, face, 0, face.length, { bay: 2.4, colors: [0x2f4a80, 0x54715c, 0x54715c], pier: 0xc8b9a9 });
    sheet(kit, face, 0, face.length, 2.7, 1.1, 3.2, 0, TIN);
  }
  kit.box(front, 1.4, front.length - 1.4, 3.75, 5.05, -0.1, 0.06, 0x9fb0b6);
  kit.sign(front, 1.5, front.length - 1.5, 3.8, 5, 0.08, { title: 'বই বীথি', background: '#1e5a86', color: '#ffffff' });
}

/** Clothes stalls under one iron roof with old signs standing on it. */
function clothesMarket(kit: LandmarkKit): void {
  kit.walls(kit.outline, 0, 3, 0x6d6257);
  const front = right(kit);
  const L = front.length;
  kit.pane(front, 0.1, L - 0.1, 0.1, 2.7, 0.03, 0x1d1b1a, 'plaster');
  sheet(kit, front, -0.2, L + 0.2, 2.75, 0.45, 3.5, -3.6, TIN);
  clothes(kit, front, 0.3, L * 0.46, 0.12, 3);
  clothes(kit, front, L * 0.52, L - 0.3, 0.12, 8);
  kit.box(front, 0.4, L - 0.4, 0, 0.7, 0.03, 0.4, 0x8b7a64);
  for (let u = 0.5, n = 0; u < L - 1; u += 0.8, n++) kit.box(front, u, u + 0.72, 0.7, 0.86 + (n % 3) * 0.06, 0.05, 0.4, CLOTH[(n * 3 + 1) % CLOTH.length]);
  // From here the row reads right to left: the road comes from Daratana on the viewer's right
  const third = L / 3;
  kit.box(front, 0, L, 3.0, 5.0, -0.8, -0.72, 0x77614c);
  kit.sign(front, 0.1, third, 3.35, 4.95, -0.7, { title: 'নূরজাহান লাইব্রেরী', subtitle: 'হাসান বুক ডিপো', background: '#2f6877', color: '#ffffff' });
  kit.sign(front, third * 2, L - 0.1, 3.35, 4.95, -0.7, { title: 'গ্রীন', background: '#e6d32c', color: '#177a3d' });
}

/** Concrete poles with their tangle of wires, at the pavement's edge; `u` counts from the wall's far end. */
export function powerLine(kit: LandmarkKit, face: Face, us: number[], d: number, standing = us.map(() => true)): void {
  const pole = new THREE.CylinderGeometry(0.1, 0.17, 8.8, 8, 1, true);
  for (const [i, u] of us.entries()) {
    if (!standing[i]) continue;
    const p = kit.point(face, u, d);
    kit.geometry(pole, new THREE.Matrix4().makeTranslation(p.x, 4.4, p.z), 0xa9a59b);
    for (const y of [7.1, 7.8, 8.5]) kit.box(face, u - 0.06, u + 0.06, y, y + 0.08, d, d + 0.55, 0x3c4144);
  }
  for (let i = 1; i < us.length; i++) {
    const [from, to] = [us[i - 1], us[i]];
    [[7.18, 0.5, 0.5], [7.88, 0.5, 0.65], [8.58, 0.5, 0.45], [6.4, 0.12, 0.9], [6.15, 0.16, 0.7]].forEach(([y, out, sag]) => {
      const hang = (t: number) => y - sag * 4 * t * (1 - t);
      for (let k = 0; k < 6; k++) {
        const [t0, t1] = [k / 6, (k + 1) / 6];
        const [u0, u1] = [from + (to - from) * t0, from + (to - from) * t1];
        const [a, b] = [at(kit, face, u0, hang(t0), d + out), at(kit, face, u1, hang(t1), d + out)];
        const [c, e] = [[b[0], b[1] + 0.045, b[2]], [a[0], a[1] + 0.045, a[2]]];
        kit.quad([a, b, c, e], 0x1d2022);
        kit.quad([e, c, b, a], 0x1d2022);
      }
    });
  }
}

const NOTICE = { title: 'দেওয়ালে পোস্টার লাগানো সম্পূর্ণ নিষেধ', color: '#f0e6dc' };
/** Red-brown boundary wall with white posts and its painted notice. */
function redWall(kit: LandmarkKit, face: Face, u0: number, u1: number): void {
  const count = Math.max(1, Math.round((u1 - u0) / 3.7));
  const bay = (u1 - u0) / count;
  kit.box(face, u0, u1, 0, 2.3, -0.22, 0, 0x8a4038);
  kit.box(face, u0, u1, 2.3, 2.42, -0.28, 0.06, 0xd9d2c6);
  for (let i = 0; i <= count; i++) kit.box(face, Math.max(u0, u0 + i * bay - 0.13), Math.min(u1, u0 + i * bay + 0.13), 0, 2.42, 0, 0.07, 0xd9d2c6);
  for (let i = 0; i < count; i++) if (i % 2 === 0 && bay > 2) kit.sign(face, u0 + i * bay + 0.25, u0 + (i + 1) * bay - 0.25, 1.4, 1.75, 0.02, NOTICE);
  for (let i = 1; i < count; i += 3) {
    // Pallets and drying cloth lean on it all day
    const u = u0 + i * bay;
    for (let y = 0.1; y < 1.3; y += 0.22) kit.box(face, u + 0.3, u + 1.9, y, y + 0.13, 0.1, 0.18, 0x9c6b3c);
  }
}

/** The low ochre house behind the wall. */
function behindRedWall(kit: LandmarkKit): void {
  const house = inset(kit.outline, 1.2);
  kit.walls(house, 0, 3.1, 0xc79f54);
  const front = right(kit);
  redWall(kit, front, 0, front.length);
  const L = front.length;
  sheet(kit, front, 0.6, L - 0.6, 3.0, -0.7, 4.1, -3.3, 0x7f6a55);
  sheet(kit, front, L - 0.6, 0.6, 3.0, -5.8, 4.1, -3.2, 0x7f6a55);
}

/** Iron shed of the Collectorate Mosque complex, a tea stall below its long blue board. */
function mosqueComplex(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.walls(kit.outline, 0, 3.4, 0x77858a, 'tin');
  sheet(kit, front, -0.2, L + 0.2, 3.45, 0.45, 4.3, -9, 0x6f6a63);
  kit.pane(front, 0.5, L - 2.2, 0.1, 2.5, 0.03, 0x15181a, 'plaster');
  for (let u = 0.5; u < 2; u += 0.16) kit.box(front, u, u + 0.04, 0.1, 2.5, 0.05, 0.1, 0x3f7fa3);
  kit.box(front, 0.2, L - 0.8, 2.55, 3.95, 0.05, 0.2, 0x6c9db0);
  kit.sign(front, 0.25, L - 0.85, 2.6, 3.9, 0.22, { title: 'কালেক্টরেট মসজিদ কমপ্লেক্স', subtitle: 'যশোর-৭৪০০', background: '#4d8fae', color: '#ffffff' });
  const bottle = new THREE.CylinderGeometry(0.17, 0.17, 0.85, 8);
  for (const u of [2.4, 2.85]) {
    const p = kit.point(front, u, 0.24);
    kit.geometry(bottle, new THREE.Matrix4().makeTranslation(p.x, 0.43, p.z), u > 2.5 ? 0xb9a52b : 0xa9412b);
  }
  bamboo(kit, front, L - 1.9, L - 0.1, 2.9, 0.2);
}

/** Two storeys of patched, rusty iron. */
function rustyShed(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.walls(kit.outline, 0, 1.1, 0x8c5a45, 'brick');
  kit.walls(kit.outline, 1.1, 5, TIN, 'tin');
  kit.pane(front, L * 0.35, L * 0.62, 2.7, 4.9, 0.02, 0x7a3f28, 'tin');
  kit.pane(front, 0.1, L * 0.3, 1.1, 2.6, 0.02, 0x4f8a70, 'tin');
  sheet(kit, front, -0.25, L + 0.25, 5, 0.5, 5.7, -2.4, 0x4e4a47);
  for (const y of [2.6, 3.6]) kit.box(front, -0.3, L + 0.2, y, y + 0.07, 0.03, 0.1, BAMBOO);
  for (let i = 0; i < 6; i++) kit.pane(front, 0.5 + (i % 3) * 0.62, 1.05 + (i % 3) * 0.62, 1.25 + (i > 2 ? 0.75 : 0), 1.92 + (i > 2 ? 0.75 : 0), 0.05, i % 2 ? 0xd8d6cf : 0xb9b6ad, 'plaster');
  table(kit, front, 0.2, 0.4);
  table(kit, front, 2.3, 0.4);
}

/** A tiny stall let into the brick wall. */
function kiosk(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.walls(kit.outline, 0, 2.7, 0x9a5b43, 'brick');
  sheet(kit, front, -0.1, L + 0.1, 2.7, -1.2, 3.8, -11.4, 0x757a78);
  kit.pane(front, 0.7, 3.4, 0.9, 2.5, 0.03, 0x20201f, 'plaster');
  clothes(kit, front, 2.9, 3.6, 0.1, 4);
  kit.box(front, 0.6, 3.5, 0, 0.9, 0, 0.35, 0x8a7d2a);
  kit.sign(front, 0.65, 3.45, 0.15, 0.85, 0.37, { title: 'ভাই ভাই', background: '#d9c51f', color: '#9b1c3c' });
  kit.box(front, 0.5, 3.6, 2.6, 3.9, 0, 0.1, 0x6fa3b4);
  table(kit, front, 4.6, 0.4);
}

/** "Panjabi House": a wide teal board over boarded-up iron. */
function panjabiHouse(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.walls(kit.outline, 0, 1, 0x9a5b43, 'brick');
  kit.walls(kit.outline, 1, 3.7, 0x9b978c, 'tin');
  sheet(kit, front, -0.4, L + 0.3, 3.75, 0.6, 4.7, -7, 0x4a4643);
  kit.box(front, 0.2, L - 0.4, 2.35, 3.6, 0, 0.16, 0x2b6d7a);
  kit.sign(front, 0.25, L - 0.45, 2.4, 3.55, 0.18, { title: 'পানজাবি হাউস', background: '#0f6f80', color: '#f3e04a' });
  for (const u of [1, 2.6, 4]) kit.pane(front, u, u + 0.55, 1.3, 2.1, 0.04, 0xcfcabf, 'plaster');
  table(kit, front, 0.6, 0.4);
  table(kit, front, 2.7, 0.4);
}

/** Bright blue corner shop with a phone company's flag. */
function blueShop(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.slab(kit.outline, 0, 3.4, 0x3d8fb8, 'plaster', false);
  shutters(kit, front, 0, L, { bay: 3, colors: [0x26416e], pier: 0x2f86b3 });
  kit.box(front, -0.1, L + 0.1, 2.95, 4.2, 0, 0.3, 0x3a9cc4);
  kit.sign(front, 0, L, 3, 4.15, 0.32, { title: 'কালেক্টরেট মসজিদ', background: '#3a9cc4', color: '#f1e9c0' });
  const side = kit.facing(-0.37, 0.93);
  kit.box(side, side.length - 2.6, side.length - 0.2, 2.6, 4.4, 0, 0.1, 0xe8e4dc);
  kit.sign(side, side.length - 2.5, side.length - 0.3, 2.7, 4.3, 0.12, { title: 'বাংলালিংক', background: '#e4572a', color: '#ffffff' });
  const lantern = new THREE.SphereGeometry(0.17, 8, 6);
  for (let i = 0; i < 3; i++) {
    const p = kit.point(front, 0.5 + i * 0.85, 0.42);
    kit.geometry(lantern, new THREE.Matrix4().makeTranslation(p.x, 2.65, p.z), [0xc62f3a, 0xd8b437, 0xc62f3a][i]);
  }
}

/** Long whitewashed hall with writing on its wall and an iron roof. */
function whiteHall(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.walls(kit.outline, 0, 3.2, 0xd5d1c8);
  sheet(kit, front, -0.2, L + 0.1, 3.15, 0.25, 5.2, -5.4, 0x8a8580);
  sheet(kit, front, L + 0.1, -0.2, 3.15, -11.5, 5.2, -5.3, 0x8a8580);
  kit.box(front, 0, L, 3.0, 3.2, 0, 0.08, 0xb4aea2);
  kit.sign(front, L - 7, L - 1, 0.9, 2.5, 0.03, { title: '১২ই শরীফ', color: '#c23a3a' });
  kit.pane(front, 1.2, 2.4, 0.1, 2.3, 0.03, 0x5a4a3a, 'plaster');
  for (let i = 0; i < 5; i++) kit.pane(front, 3 + i * 0.75, 3.62 + i * 0.75, 1.3, 2.1, 0.04, [0xb83a4b, 0xe2ddd2, 0x5e86a8][i % 3], 'plaster');
}

function darkShed(kit: LandmarkKit): void {
  const front = right(kit);
  const L = front.length;
  kit.walls(kit.outline, 0, 3, 0x5c4a3f, 'tin');
  kit.pane(front, L * 0.55, L * 0.8, 0.1, 2.2, 0.03, 0x3f7ea0, 'plaster');
  sheet(kit, front, -0.3, L + 0.3, 2.95, 0.5, 3.9, -3, 0x8a4a35);
}

export const MUJIB_ROAD: Record<string, Landmark> = {
  'way/1013962324': { height: 13.8, roof: 13.25, far: 0x68aeb0, build: turquoise },
  'way/532862080': { height: 10.6, roof: 10.62, far: 0x8cb248, build: greenHouse },
  'way/575183962': { height: 8, roof: 0, far: 0xa8b068, build: hotelAndLattice },
  'way/1014286763': { height: 5.5, roof: 4.35, far: 0xc3cbbd, build: pavilion },
  'way/575183968': { height: 4.3, roof: 3.95, far: 0x8f9da3, build: shopRow(0) },
  'way/1014286764': { height: 4.3, roof: 3.95, far: 0xa09a88, build: shopRow(2) },
  'way/669482004': { height: 4.2, roof: 4.15, far: 0xb0aca0, build: boiBithi },
  'way/1014205036': { height: 4.2, far: 0x92867a, build: clothesMarket },
  'way/1014205035': { height: 3.8, far: 0x96604a, build: behindRedWall },
  'way/573456775': { height: 4, far: 0x7d8c92, build: mosqueComplex },
  'way/1014205037': { height: 5.3, far: 0x8b8078, build: rustyShed },
  'way/532861626': { height: 3.4, far: 0x8f6a58, build: kiosk },
  'way/1454944525': { height: 4.2, far: 0x6d7f80, build: panjabiHouse },
  'way/1454944527': { height: 3.9, roof: 3.45, far: 0x4b8fae, build: blueShop },
  'way/573457008': { height: 4.6, far: 0xbab6ae, build: whiteHall },
  'way/573456947': { height: 3.5, far: 0x6a5146, build: darkShed },
};

/** Tiled fence with white caps and cream railings. */
function railedFence(kit: LandmarkKit): void {
  const front = left(kit);
  const L = front.length;
  kit.slab(kit.outline, 0, 0.95, 0x8d6250, 'plaster', false);
  for (let u = 0.1, n = 0; u < L - 0.3; u += 0.36, n++) for (let r = 0; r < 3; r++) if ((n + r) % 2) kit.pane(front, u, u + 0.34, 0.08 + r * 0.28, 0.34 + r * 0.28, 0.015, 0xb59b86, 'plaster');
  kit.box(front, 0, L, 0.95, 1.08, -0.3, 0.04, 0xe4e1da);
  const posts = Math.max(1, Math.round(L / 3));
  for (let i = 0; i <= posts; i++) {
    const u = Math.min(L - 0.25, Math.max(0.25, L * i / posts));
    kit.box(front, u - 0.24, u + 0.24, 0, 2.25, -0.36, 0.06, 0x8d5a45, 'brick');
    kit.box(front, u - 0.36, u + 0.36, 2.25, 2.5, -0.46, 0.1, 0xe4e1da);
  }
  for (const y of [1.25, 2]) kit.box(front, 0, L, y, y + 0.06, -0.16, -0.1, 0xcdbb84);
  for (let u = 0.15; u < L; u += 0.17) kit.box(front, u, u + 0.035, 1.08, 2.1, -0.15, -0.11, 0xcdbb84);
}

function ironFence(kit: LandmarkKit): void {
  const front = right(kit);
  kit.slab(kit.outline, 0, 2.2, RUST, 'tin', false);
  bamboo(kit, front, 0.3, front.length - 0.2, 2.6, 0.12);
  for (let u = 0.8; u + 1.8 < front.length; u += 2.6) table(kit, front, u, 0.36);
}

/**
 * Walls the map does not know, measured along the road: metres south-west of a point on the road, then metres to its
 * side (left positive).
 */
const WALLS: { id: string; from: number; to: number; side: number; landmark: Landmark }[] = [
  { id: 'mujib-road/red-wall-north', from: -41.4, to: -37.7, side: -11.15, landmark: { height: 2.4, far: 0x8a4a40, build: (kit) => redWall(kit, right(kit), 0, right(kit).length) } },
  { id: 'mujib-road/red-wall', from: -21.7, to: 3.7, side: -11.15, landmark: { height: 2.4, far: 0x8a4a40, build: (kit) => {
    const front = right(kit);
    redWall(kit, front, 0, front.length);
    powerLine(kit, front, [-49, -23, 3, 29, 57], 1);
  } } },
  { id: 'mujib-road/iron-fence', from: 17.4, to: 23.1, side: -11.15, landmark: { height: 2.2, far: 0x7b6656, build: ironFence } },
  { id: 'mujib-road/railed-fence', from: 32.6, to: 48.6, side: 8.3, landmark: { height: 2.3, far: 0x9a7f6c, build: railedFence } },
];

/** Storeys of the houses in the second row, which hide behind the first in every photograph. */
export const MUJIB_ROAD_HEIGHTS: Record<string, number> = {
  'way/573456778': 3.6, 'way/573457028': 4.2, 'way/573457029': 3.6, 'way/573457031': 3.6, 'way/573457033': 3.4, 'way/573457037': 4.2,
  'way/573457043': 3.6, 'way/573457045': 3.4, 'way/573457046': 3.4, 'way/573457049': 3.6, 'way/573457052': 3.4, 'way/573457054': 3.4,
  'way/573457057': 3.4, 'way/573457058': 3.4, 'way/532861511': 4.2, 'way/1454944521': 3.4, 'way/575183963': 5.4,
  'way/1184829904': 6.4, 'way/575183969': 6.4,
};

const origin = (projection: GeoProjection) => {
  const { x, z } = projection.project(23.1658883, 89.2091667);
  const [dx, dz] = [-0.476, 0.88];
  return (along: number, side: number): Point2D => ({ x: x + along * dx + side * dz, z: z + along * dz - side * dx });
};

/** The big trees that lean over the walls. */
export function mujibRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = origin(projection);
  const trees: [number, number, TreeKind, number][] = [
    [-49, -18, 'coconut', 1.25], [-58, -17, 'coconut', 1.15], [-40, -21, 'mango', 1.1], [-30, -21, 'rain', 1.2], [-16, -17, 'rain', 1.35],
    [-6, -15, 'mango', 1.2], [-8, -24, 'coconut', 1.2], [2, -19, 'neem', 1.1], [38, 13, 'rain', 1.15], [44, 14.5, 'coconut', 1.1], [36, 21, 'mango', 1.05],
  ];
  return trees.map(([along, side, kind, size]) => ({ ...spot(along, side), kind, size }));
}

export function mujibRoadWalls(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = origin(projection);
  return WALLS.map(({ id, from, to, side, landmark }) => {
    const back = side + Math.sign(side) * 0.3;
    const outline = [spot(to, side), spot(from, side), spot(from, back), spot(to, back)];
    return { id, landmark, outline: side > 0 ? outline : outline.reverse() };
  });
}
