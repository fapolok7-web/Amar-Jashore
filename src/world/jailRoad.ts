import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import { inset, LandmarkKit, type Face, type SignStyle } from './landmarkKit';
import { hangWires, hoarding, looking, railing } from './daratana';
import { sheet, shutters, table, window } from './mujibRoad';

/**
 * Jail Road from the Daratana bridge eastwards. Ground plans come from OpenStreetMap; storeys, colours and signs were
 * read off street photographs on Mapillary by Shafayat_808 (4 April 2026, CC BY-SA 4.0). Nothing of the photographs
 * themselves is used. Sides nobody photographed are guesses.
 */
const GLASS = 0x27363c;
const DARK = 0x17191a;
const CONCRETE = 0x98958c;

/** Windows in rows on every wall but the ones named. */
function plainSides(kit: LandmarkKit, except: Face[], floors: number[], frame: number, shade?: number): void {
  for (const face of kit.faces) {
    if (except.includes(face) || face.length < 3) continue;
    for (const y of floors) for (let u = 1; u + 1.4 < face.length; u += 3.6) window(kit, face, u, y, 1.3, 1.3, frame, shade);
  }
}

/** A round window filled with lattice. */
function roundLattice(kit: LandmarkKit, face: Face, u: number, y: number, r: number, frame: number, dark: number): void {
  const disc = (radius: number) => {
    const shape = new THREE.Shape();
    shape.absarc(u, y, radius, 0, Math.PI * 2, false);
    return shape;
  };
  kit.plate(face, disc(r + 0.16), 0, 0.08, frame);
  kit.plate(face, disc(r), 0.1, 0.1, dark);
  for (let k = -3; k <= 3; k++) {
    const h = Math.sqrt(1 - (k / 4) ** 2) * r;
    kit.pane(face, u + (k / 4) * r - 0.03, u + (k / 4) * r + 0.03, y - h, y + h, 0.12, frame, 'plaster');
    kit.pane(face, u - h, u + h, y + (k / 4) * r - 0.03, y + (k / 4) * r + 0.03, 0.13, frame, 'plaster');
  }
}

/** Royal Medical Services: white with turquoise bands and round latticed windows under a striped eave. */
function royalRounds(kit: LandmarkKit): void {
  const [WALL, TEAL] = [0xdde3de, 0x3b9c8e];
  kit.slab(kit.outline, 0, 9.4, WALL, 'plaster', false);
  const front = looking(kit, -0.6, 0.8);
  for (const face of kit.faces) {
    const L = face.length;
    for (const y of [3, 6.1, 8.9]) kit.box(face, 0, L, y, y + 0.22, 0, 0.14, TEAL);
    sheet(kit, face, -0.3, L + 0.3, 9.25, 0.8, 9.8, -0.2, 0x3f8f7f);
    const count = Math.max(1, Math.round(L / 3.4));
    for (let i = 0; i < count; i++) {
      const u = L * (i + 0.5) / count;
      roundLattice(kit, face, u, 7.55, 0.95, 0xe9eeea, 0x1f5a53);
      kit.box(face, u - 1, u + 1, 3.8, 5.6, 0, 0.06, TEAL);
      kit.pane(face, u - 0.9, u + 0.9, 3.9, 5.5, 0.08, 0x23504a, 'plaster');
      for (let k = 1; k < 7; k++) {
        kit.pane(face, u - 0.9 + k * 0.257 - 0.025, u - 0.9 + k * 0.257 + 0.025, 3.9, 5.5, 0.1, 0x6fb7aa, 'plaster');
        kit.pane(face, u - 0.9, u + 0.9, 3.9 + k * 0.229 - 0.025, 3.9 + k * 0.229 + 0.025, 0.11, 0x6fb7aa, 'plaster');
      }
    }
    if (face !== front) kit.pane(face, 0.4, L - 0.4, 0.2, 2.6, 0.03, 0xb9c4be, 'plaster');
  }
  shutters(kit, front, 0.2, front.length - 0.2, { bay: 2.8, colors: [0x2f6f68, 0x5a6d6a], open: 1, pier: WALL });
  kit.box(front, front.length - 2.4, front.length - 0.4, 3.35, 4.75, 0.12, 0.3, 0x1d4a68);
  kit.sign(front, front.length - 2.3, front.length - 0.5, 3.45, 4.65, 0.32, { title: 'RMS', background: '#1c4c6e', color: '#ffffff' });
}

function royalMedical(kit: LandmarkKit): void {
  const [WALL, TEAL] = [0xd9dfda, 0x3b9c8e];
  kit.slab(kit.outline, 0, 10.4, WALL, 'plaster', false);
  const front = looking(kit, -0.4, 0.9);
  const L = front.length;
  for (const face of kit.faces) {
    for (const y of [3.1, 6.6, 9.9]) kit.box(face, 0, face.length, y, y + 0.3, 0, 0.2, TEAL);
    kit.box(face, 0, face.length, 10.4, 11.2, -0.2, 0.05, WALL);
  }
  kit.box(front, 0.4, L - 0.4, 6.95, 8.6, 0, 0.22, 0xb9ccd6);
  kit.sign(front, 0.5, L - 0.5, 7.05, 8.5, 0.24, { title: 'ROYAL MEDICAL SERVICES', background: '#c3d5de', color: '#21566f' });
  window(kit, front, L / 2 - 1.2, 4, 2.4, 1.7, TEAL, WALL);
  kit.pane(front, 0.4, L - 0.4, 0.1, 2.7, 0.03, 0x39454a, 'plaster');
  plainSides(kit, [front], [4.1, 7.4], TEAL, WALL);
}

/** Corrugated hoarding round an empty plot, posters all over it. */
function tinFence(kit: LandmarkKit): void {
  kit.walls(kit.outline, 0, 2.8, 0xb9c0c2, 'tin');
  const front = looking(kit, -0.45, 0.9);
  const poster: SignStyle = { title: 'ভর্তি চলছে', background: '#c8392f', color: '#ffffff' };
  for (let u = 0.4; u + 1 < front.length; u += 1.5) kit.sign(front, u, u + 1.05, 1.1, 2.2, 0.04, poster);
}

/** Green mirror glass in a white frame, standing before the tall clinic. */
function greenGlass(kit: LandmarkKit): void {
  const [WHITE, GREEN] = [0xd5dad6, 0x14543f];
  kit.slab(kit.outline, 0, 9.8, WHITE, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    kit.pane(face, 0.35, L - 0.35, 3.3, 9.3, 0.03, GREEN);
    for (const y of [5.2, 7.2]) kit.pane(face, 0.35, L - 0.35, y, y + 0.06, 0.05, 0x2f7f63, 'plaster');
    for (let u = 0.35; u < L - 0.2; u += (L - 0.7) / 4) kit.pane(face, u, u + 0.06, 3.3, 9.3, 0.05, 0x2f7f63, 'plaster');
  }
  const front = looking(kit, -0.45, 0.9);
  kit.pane(front, 0.4, front.length - 0.4, 0.1, 2.6, 0.03, GLASS);
  kit.box(front, 0, front.length, 2.75, 3.3, 0, 0.45, 0x1c6b4c);
}

/** Eight floors of beige piers and blue-green glass; the long wing behind stays low. */
function glassTower(kit: LandmarkKit): void {
  const [BEIGE, PANE] = [0xcfc0a4, 0x3f6f74];
  const [a, b, c, d] = kit.outline;
  const along = (p: Point2D, q: Point2D, t: number): Point2D => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
  const [m, n] = [along(b, c, 0.4), along(a, d, 0.4)];
  const tower = [a, b, m, n];
  kit.slab([n, m, c, d], 0, 10, 0xb9b1a0, 'plaster', false);
  kit.slab(tower, 0, 25.6, BEIGE, 'plaster', false);
  kit.slab(inset(tower, 1.6), 25.6, 27.6, 0xa9a08e);
  const own = kit.faces[0];
  for (const face of [own, ...sidesOf(tower)]) {
    const L = face.length;
    const bays = Math.max(2, Math.round(L / 4));
    for (let y = 3.4; y < 25; y += 3.15) for (let i = 0; i < bays; i++) {
      const [u0, u1] = [L * i / bays + 0.4, L * (i + 1) / bays - 0.4];
      kit.pane(face, u0, u1, y + 0.2, y + 2.6, 0.04, PANE);
      kit.pane(face, (u0 + u1) / 2 - 0.04, (u0 + u1) / 2 + 0.04, y + 0.2, y + 2.6, 0.06, 0xb9c4c2, 'plaster');
    }
    kit.box(face, 0, L, 25.4, 26.2, -0.2, 0.3, BEIGE);
  }
  for (const face of kit.faces.slice(1)) for (const y of [4.2, 7.3]) for (let u = 1.2; u + 1.4 < face.length; u += 4) if (face.length < 15 || face.index === 2) window(kit, face, u, y, 1.4, 1.3, 0x7a7468);
}

/** The two long walls. */
function sidesOf(outline: Point2D[]): Face[] {
  const faces = LandmarkKit.facesOf(outline);
  return [faces[1], faces[3]];
}

/** A tower somebody stopped building: slabs, columns, and bare brick between some of them. */
function brickTower(kit: LandmarkKit): void {
  const front = looking(kit, -0.4, 0.9);
  kit.slab(inset(kit.outline, 1.4), 0, 18.6, 0x4a413b, 'plaster', false);
  for (let floor = 0; floor < 6; floor++) {
    const y = 3.2 + floor * 3.1;
    kit.slab(kit.outline, y - 0.25, y, CONCRETE);
    for (const face of kit.faces) {
      const L = face.length;
      const bays = Math.max(2, Math.round(L / 3.6));
      for (let i = 0; i <= bays; i++) {
        const u = Math.min(L - 0.2, Math.max(0.2, L * i / bays));
        kit.box(face, u - 0.2, u + 0.2, floor ? y - 3.1 : 0, y - 0.25, -0.4, 0, floor ? CONCRETE : 0x7a2c30);
      }
      if (floor) for (let i = 0; i < bays; i++) {
        const [u0, u1] = [L * i / bays + 0.2, L * (i + 1) / bays - 0.2];
        const top = (i * 5 + floor * 3 + face.index) % 4;
        if (top) kit.box(face, u0, u1, y - 3.1, top > 1 ? y - 0.25 : y - 2.1, -0.3, -0.12, 0x9a5a40, 'brick');
      }
    }
  }
  kit.pane(front, 0.4, front.length - 0.4, 0.1, 2.7, -0.2, DARK, 'plaster');
  kit.box(front, 0.3, front.length - 0.3, 2.9, 3.9, 0, 0.3, 0x2f6fa0);
}

/** Grey offices behind the big boards of a diagnostic centre. */
function greyClinic(kit: LandmarkKit): void {
  const WALL = 0x8d969b;
  kit.slab(kit.outline, 0, 16.2, WALL, 'plaster', false);
  const front = looking(kit, -0.4, 0.9);
  const L = front.length;
  for (const face of kit.faces) {
    for (const y of [3.2, 6.4, 9.6, 12.8, 16]) kit.box(face, 0, face.length, y, y + 0.16, 0, 0.12, 0x747d82);
    for (const y of [10.4, 13.6]) for (let u = 0.8; u + 1.2 < face.length; u += 2.3) window(kit, face, u, y, 1.1, 1.3, 0xb7bdbf);
  }
  plainSides(kit, [front], [4.2, 7.3], 0xb7bdbf);
  kit.box(front, 0.3, L * 0.62, 4.4, 9.2, 0, 0.2, 0x3b9ab0);
  for (let i = 0; i < 6; i++) kit.pane(front, 0.7 + (i % 3) * 2.2, 2.5 + (i % 3) * 2.2, i > 2 ? 7 : 4.8, i > 2 ? 8.7 : 6.5, 0.22, [0x9fd2dc, 0xdfeef0, 0x2b6f8c][(i * 2) % 3], 'plaster');
  kit.box(front, L * 0.66, L - 0.3, 5, 8.8, 0, 0.16, 0x4d8f72);
  shutters(kit, front, 0, L, { bay: 3, colors: [0x47545a], open: 1 });
  kit.box(front, 0, L, 2.95, 4.05, 0, 0.45, 0xb5272d);
  kit.sign(front, 0.4, L * 0.6, 3.05, 3.95, 0.47, { title: 'ডায়াগনস্টিক সেন্টার', background: '#b5272d', color: '#ffffff' });
}

/** Barsha Pharmacy on the corner: red below, weathered balconies above, "Spondon" on the roof. */
function barshaPharmacy(kit: LandmarkKit): void {
  const [WALL, RED] = [0xa9a497, 0xb3222a];
  kit.slab(kit.outline, 0, 10, WALL, 'plaster', false);
  const front = looking(kit, 0.6, -0.8);
  for (const face of kit.faces) {
    const L = face.length;
    if (face.nx < -0.7 || (face.nz < -0.7 && face.nx < 0.3)) continue;
    kit.pane(face, 0.1, L - 0.1, 0.1, 2.7, 0.03, 0x3d1c1c, 'plaster');
    kit.box(face, 0, L, 0, 0.9, 0, 0.12, RED);
    kit.box(face, 0, L, 2.8, 4, 0, 0.5, RED);
    if (L > 4) kit.sign(face, 0.2, L - 0.2, 2.9, 3.9, 0.52, { title: 'বর্ষা ফার্মেসী', background: '#c2202a', color: '#ffffff' });
    kit.pane(face, 0.1, L - 0.1, 4.5, 6, 0.03, 0x6f2326, 'plaster');
    for (let u = 0.3; u + 1 < L; u += 1.3) kit.pane(face, u, u + 1, 4.6, 5.9, 0.05, 0x8d3a38, 'plaster');
    kit.box(face, 0, L, 6.2, 7.1, 0, 0.7, 0xb9982c);
    if (L > 4) kit.pane(face, L * 0.55, L - 0.2, 6.3, 7, 0.72, 0xc9d6d9, 'plaster');
    for (let u = 0.3; u + 1.5 < L; u += 1.9) window(kit, face, u, 7.5, 1.5, 1.4, 0x5d6466);
    kit.box(face, -0.1, L + 0.1, 9.2, 9.45, 0, 0.9, WALL);
    kit.box(face, 0, L, 10, 10.6, -0.2, 0, WALL);
  }
  const L = front.length;
  hoarding(kit, front, 0.2, L - 0.2, 10.9, 12.4, -0.1, 0xe4e2dc);
  kit.sign(front, 0.4, L - 0.4, 11.05, 12.25, 0.02, { title: 'স্পন্দন', background: '#e4e2dc', color: '#1c1c1c' });
  kit.box(front, 0.05, 0.25, 6.6, 9.2, 0.2, 1.2, 0x35393b);
}

/** Next to it: the biryani house under a blue eave, washing lines and boards above. */
function biryaniHouse(kit: LandmarkKit): void {
  const WALL = 0xa29d91;
  kit.slab(kit.outline, 0, 9.8, WALL, 'plaster', false);
  const front = looking(kit, 1, 0);
  const L = front.length;
  shutters(kit, front, 0, L, { bay: 3.6, colors: [0x9aa39b, 0x7d8486] });
  sheet(kit, front, 0, L, 2.75, 1.1, 3.35, 0, 0x3a6f9c);
  kit.box(front, 0.2, L * 0.72, 3.5, 4.5, 0, 0.3, 0xb8272a);
  kit.sign(front, 0.25, L * 0.72 - 0.05, 3.55, 4.45, 0.32, { title: 'ঢাকা হাজী বিরিয়ানী হাউজ', background: '#bf2a2c', color: '#ffe56a' });
  for (const y of [4.7, 7.6]) {
    kit.box(front, -0.1, L + 0.1, y - 0.15, y, 0, 1, WALL);
    railing(kit, front, 0, L, y, 0.95, 0xbab5a8);
    kit.pane(front, 0.4, 1.5, y, y + 2, 0.03, 0x3f6c86, 'plaster');
    for (let u = 2.2; u + 1.4 < L; u += 2) window(kit, front, u, y + 0.8, 1.4, 1.2, 0x5d6466);
  }
  kit.box(front, 0.3, 3.6, 9.9, 11.1, -0.5, -0.35, 0xc3312c);
  kit.sign(front, 0.35, 3.55, 9.95, 11.05, -0.33, { title: 'ডেন্টাল কেয়ার', background: '#c93a30', color: '#fff2b0' });
  plainSides(kit, [front], [4.6, 7.4], 0x5d6466);
}

/** Grey, half finished, creepers climbing up its balconies. */
function creeperHouse(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 9.4, 0x9f9c94, 'plaster', false);
  kit.walls(inset(kit.outline, 0.9), 9.4, 10.7, 0x9a5b43, 'brick');
  const front = looking(kit, 1, 0.1);
  const L = front.length;
  shutters(kit, front, 0, L, { bay: 2.7, colors: [0x5a666a, 0x4d6b58, 0x7d8486], open: 2 });
  sheet(kit, front, 0, L, 2.8, 1, 3.3, 0, 0x7b5340);
  for (const y of [3.6, 6.6]) {
    kit.box(front, -0.1, L + 0.1, y - 0.15, y, 0, 0.9, 0x9f9c94);
    kit.pane(front, 0.2, L - 0.2, y, y + 2.4, 0.03, 0x3b3d3c, 'plaster');
    railing(kit, front, 0, L, y, 0.85, 0x8f8b82);
  }
  for (let i = 0; i < 26; i++) {
    const u = L - 0.3 - ((i * 7) % 11) * 0.28;
    const y = 2.9 + (i * 0.23);
    kit.pane(front, u - 0.45, u + 0.35, y - 0.3, y + 0.5, 0.95 + (i % 4) * 0.05, [0x3f6b2f, 0x55803a, 0x35592b][i % 3], 'plaster');
  }
  plainSides(kit, [front], [4.3, 7.3], 0x6d706c);
}

const CLINICS: SignStyle[] = [
  { title: 'রেনেসাঁ হসপিটাল', background: '#cc3a24', color: '#ffffff' },
  { title: 'ডায়াগনস্টিক', background: '#1f4f94', color: '#ffffff' },
  { title: 'মেডিকেল', background: '#e6e9e6', color: '#1c5f9a' },
];
/** Green clinics block, its front hidden by doctors' boards, enormous advertisements on the roof. */
function clinicsBlock(kit: LandmarkKit): void {
  const [GREEN, PALE] = [0x4d9d72, 0xb6c6bb];
  kit.slab(kit.outline, 0, 13, PALE, 'plaster', false);
  const front = looking(kit, 0.93, -0.37);
  const north = looking(kit, 0.37, 0.93);
  const L = front.length;
  for (const y of [3.3, 6.5, 9.7, 12.8]) for (const face of kit.faces) kit.box(face, 0, face.length, y, y + 0.35, 0, 0.6, GREEN);
  shutters(kit, front, 0, L, { bay: 3.2, colors: [0x47545a, 0x3f6b5a, 0x7d8486], open: 3 });
  for (let i = 0; i < 24; i++) {
    const [row, col] = [Math.floor(i / 8), i % 8];
    const u = 0.4 + col * (L - 0.8) / 8;
    const y = 3.75 + row * 3.2;
    if (i % 3 === 1) window(kit, front, u + 0.3, y + 0.5, 1.8, 1.4, 0xe1e6e2);
    else kit.sign(front, u, u + (L - 0.8) / 8 - 0.2, y + 0.3, y + 1.9, 0.62, CLINICS[(i * 5 + row) % 3]);
    if (i % 4 === 0) kit.box(front, u + 0.5, u + 1.4, y + 2, y + 2.6, 0.05, 0.5, 0xd4d8d6);
  }
  for (const face of [north]) for (const y of [4.4, 7.6, 10.7]) for (let u = 1.5; u + 1.5 < face.length; u += 5) window(kit, face, u, y, 1.6, 1.3, 0xe1e6e2);
  // The advertisements: the sharp end towards the bridge is yellow-backed, the right one shows its frame
  hoarding(kit, front, 2, L * 0.62, 14.4, 21, -0.4, 0x1d4e9e);
  kit.sign(front, 3, L * 0.34, 17.5, 19.6, -0.35, { title: 'KONKA', color: '#ffffff' });
  kit.sign(front, L * 0.38, L * 0.58, 17.5, 19.6, -0.35, { title: 'GREE', color: '#ffffff' });
  kit.pane(front, L * 0.36, L * 0.61, 14.6, 16.6, -0.36, 0xd98a4a, 'plaster');
  hoarding(kit, front, -1.4, 1.8, 14.4, 20.4, -0.6, 0xb79a2c);
  hoarding(kit, front, L * 0.65, L - 0.3, 14.4, 21.6, -0.8, 0x7b6148);
  for (let y = 15; y < 21.4; y += 0.8) kit.pane(front, L * 0.65 + 0.15, L - 0.45, y, y + 0.09, -0.75, 0x4b3a2c, 'plaster');
}

function tealShops(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 6.8, 0x5f9a96, 'plaster', false);
  for (const face of kit.faces) {
    if (face.length < 3) continue;
    kit.box(face, 0, face.length, 6.7, 7, -0.1, 0.4, 0x8fb5b0);
    for (let u = 0.7; u + 1.2 < face.length; u += 2.4) window(kit, face, u, 4.1, 1.2, 1.4, 0x2f5552);
    if (face.nx < 0 || face.nz < 0) shutters(kit, face, 0, face.length, { bay: 2.6, colors: [0x3a4c4e, 0x7a4a32], open: 0 });
  }
}

function yellowHouse(kit: LandmarkKit): void {
  const WALL = 0xb8a254;
  kit.slab(kit.outline, 0, 10, WALL, 'plaster', false);
  const front = looking(kit, -1, 0.2);
  for (const face of kit.faces) {
    for (const y of [3.3, 6.6, 9.8]) kit.box(face, 0, face.length, y, y + 0.2, 0, face === front ? 0.9 : 0.3, 0xcfc8b4);
    kit.box(face, 0, face.length, 10, 10.8, -0.15, 0, WALL);
  }
  for (const y of [3.5, 6.8]) railing(kit, front, 0, front.length, y, 0.85, 0xe0ddd2);
  for (const y of [3.7, 7]) for (let u = 0.6; u + 1.2 < front.length; u += 2.2) window(kit, front, u, y + 0.5, 1.2, 1.5, 0x7d6b35);
  shutters(kit, front, 0, front.length, { bay: 2.5, colors: [0x5a666a, 0x3f5c7c], open: 1 });
  plainSides(kit, [front], [4.2, 7.4], 0x7d6b35);
}

interface Board extends Partial<SignStyle> { fill: number; from: number; to: number; y?: number; high?: number; posts?: boolean }

/** A run of one-storey shops: shutters, an awning, and whatever boards stand on top. */
function stalls(shut: number[], awnings: number[], boards: Board[], options: { open?: number; wall?: number } = {}) {
  return (kit: LandmarkKit): void => {
    const front = looking(kit, 0.4, -0.9);
    const L = front.length;
    kit.slab(kit.outline, 0, 3.5, options.wall ?? 0xa7a295, 'plaster', false);
    shutters(kit, front, 0, L, { bay: 2.6, top: 2.4, colors: shut, open: options.open });
    const part = L / awnings.length;
    awnings.forEach((color, i) => sheet(kit, front, i * part, (i + 1) * part - 0.05, 2.5, 1.05, 3.1, 0, color));
    for (const { fill, from, to, y = 3.1, high = 1.2, posts, title, subtitle, color = '#ffffff', background } of boards) {
      const [u0, u1] = [from * L, to * L];
      const d = posts ? -0.7 : 0.3;
      if (posts) for (const u of [u0 + 0.3, u1 - 0.4]) kit.box(front, u, u + 0.1, 3.5, y + high, d - 0.25, d - 0.15, 0x5b5f60);
      kit.box(front, u0, u1, y, y + high, d - 0.15, d, fill);
      if (title) kit.sign(front, u0 + 0.06, u1 - 0.06, y + 0.05, y + high - 0.05, d + 0.02, { title, subtitle, color, background: background ?? `#${fill.toString(16).padStart(6, '0')}` });
    }
  };
}

const zaraWest = stalls([0x2f5f8c, 0x3f5c7c, 0x5a666a], [0xa8342c, 0x3a6f9c, 0xa8342c, 0x3f8a5f], [
  { fill: 0xb8323a, from: 0.36, to: 0.52, high: 0.9 }, { fill: 0xd7d9d4, from: 0.56, to: 0.72, high: 0.9 }, { fill: 0xb53a78, from: 0.78, to: 0.95, high: 0.9 },
]);
const zaraDrug = stalls([0x2a6d9a, 0x2f7f86], [0x3f8a5f, 0xc0c4bd, 0x3a6f9c], [
  { fill: 0x22437f, from: 0.03, to: 0.25, y: 3.4, high: 2, title: 'জারা ড্রাগ হাউজ', subtitle: 'ZARA DRUG HOUSE' },
  { fill: 0xb53a78, from: 0.28, to: 0.52, high: 0.8 }, { fill: 0xd7d9d4, from: 0.54, to: 0.72, high: 0.8 }, { fill: 0x2d6fa8, from: 0.76, to: 0.97, high: 0.8 },
], { open: 2 });
const salonRow = stalls([0x3d6b52, 0x7a3a2e, 0x3d6b52], [0x7b5340, 0x3f8a5f], [
  { fill: 0x4f93b5, from: 0.01, to: 0.16 }, { fill: 0xc2262c, from: 0.18, to: 0.36, high: 1.5, title: 'RC COLA' },
  { fill: 0xd3d6cf, from: 0.38, to: 0.62, high: 1.6, title: 'সেলুন', color: '#2c6f8a' },
  { fill: 0x1d1e1c, from: 0.65, to: 0.78, high: 1.1, title: 'PETTOPIA', color: '#e7c83c' }, { fill: 0x4a4842, from: 0.79, to: 0.99, high: 1.7, title: 'MENVERSE' },
]);
const janani = stalls([0x2e6a48], [0x2f8a63], [
  { fill: 0xb04a86, from: 0.02, to: 0.32, y: 3.2, high: 1.6, title: 'দড়াটানা' },
  { fill: 0xd8d8cf, from: 0.05, to: 0.4, y: 5.1, high: 1.5, posts: true }, { fill: 0xc4c8c4, from: 0.45, to: 0.7, y: 4, high: 2.2, posts: true },
  { fill: 0x4a2348, from: 0.68, to: 0.99, y: 3.2, high: 1.7, title: 'জননী ফার্মেসী' },
], { open: 1 });
const medicine = stalls([0x3f4a46, 0x5a4a3e], [0x4c4038], [
  { fill: 0xc9c4b4, from: 0.02, to: 0.3, high: 0.9, title: 'ঔষধ', color: '#b3262b' }, { fill: 0x1f2a22, from: 0.33, to: 0.98, high: 0.55 },
  { fill: 0x7fa3ae, from: 0.02, to: 0.3, y: 4.4, high: 2.1, posts: true }, { fill: 0x4a4744, from: 0.36, to: 0.62, y: 4.2, high: 2, posts: true },
], { open: 1 });

/** Whitewashed wall with a pale blue iron gate. */
function blueGate(kit: LandmarkKit): void {
  const front = looking(kit, 0.4, -0.9);
  const L = front.length;
  kit.slab(kit.outline, 0, 2.5, 0xcfc9ba, 'plaster', false);
  const [g0, g1] = [L * 0.45, L * 0.45 + 3.4];
  kit.pane(front, g0, g1, 0.05, 2.4, 0.02, 0x59686c, 'plaster');
  for (let u = g0; u <= g1; u += 0.21) kit.box(front, u, u + 0.05, 0.05, 2.5, 0.03, 0.08, 0x7ea9c0);
  for (const y of [0.4, 1.3, 2.2]) kit.box(front, g0, g1, y, y + 0.08, 0.04, 0.1, 0x7ea9c0);
  for (const u of [g0 - 0.4, g1]) kit.box(front, u, u + 0.4, 0, 2.9, 0, 0.15, 0xdad5c8);
  table(kit, front, 0.4, 0.5);
}

export const JAIL_ROAD: Record<string, Landmark> = {
  'way/571920447': { height: 9.8, roof: 9.45, far: 0xa9c6bd, build: royalRounds },
  'way/381285395': { height: 11.2, roof: 10.45, far: 0xb9cfc7, build: royalMedical },
  'way/1173370567': { height: 2.8, far: 0xa9aeac, build: tinFence },
  'way/1012309518': { height: 9.8, roof: 9.85, far: 0x5f8f7d, build: greenGlass },
  'way/571920453': { height: 26, far: 0xa8a895, build: glassTower },
  'way/571920457': { height: 18.7, far: 0x87695a, build: brickTower },
  'way/381282224': { height: 16.2, roof: 16.25, far: 0x89949a, build: greyClinic },
  'way/381278920': { height: 7, roof: 6.85, far: 0x6d9c98, build: tealShops },
  'way/381278826': { height: 10.8, roof: 10.05, far: 0xb0a164, build: yellowHouse },
  'way/571920449': { height: 10.6, roof: 10.05, far: 0xa07a70, build: barshaPharmacy },
  'way/571920451': { height: 9.8, roof: 9.85, far: 0x9f978c, build: biryaniHouse },
  'way/381280764': { height: 10.7, roof: 9.45, far: 0x96938a, build: creeperHouse },
  'way/381272793': { height: 13.4, roof: 13.05, far: 0x8fb39e, build: clinicsBlock },
  'way/571971186': { height: 3.6, roof: 3.55, far: 0x8c8a88, build: zaraWest },
  'way/571971183': { height: 3.6, roof: 3.55, far: 0x7f8a80, build: janani },
};

/** Low houses and gardens behind the northern shops. */
export const JAIL_ROAD_HEIGHTS: Record<string, number> = { 'way/571971184': 4.2, 'way/571971187': 6.6 };

/** Metres east and north of 23.16815, 89.2102; corners run clockwise on the map. */
type Spot = readonly [east: number, north: number];

const EXTRAS: { id: string; corners: readonly Spot[]; landmark: Landmark }[] = [
  { id: 'jail-road/zara-drug', corners: [[1.4, 18.1], [16.2, 26.4], [17.9, 23.3], [3.1, 15.1]], landmark: { height: 3.6, roof: 3.55, far: 0x74838c, build: zaraDrug } },
  { id: 'jail-road/blue-gate', corners: [[18.3, 23.9], [26, 27], [26.1, 26.7], [18.4, 23.6]], landmark: { height: 2.5, far: 0xc3beb0, build: blueGate } },
  { id: 'jail-road/salon-row', corners: [[25.7, 30.2], [42, 36.2], [43.3, 32.8], [27, 26.9]], landmark: { height: 3.6, roof: 3.55, far: 0x86857c, build: salonRow } },
  { id: 'jail-road/medicine', corners: [[62.4, 44.4], [75.6, 49.2], [77, 45.4], [63.8, 40.7]], landmark: { height: 3.6, roof: 3.55, far: 0x6d6a62, build: medicine } },
];

const POLES: readonly Spot[] = [[-19, 2], [2.8, 14.4], [18.2, 22.9], [44.6, 32.3], [63.9, 40], [-34, -4.6], [-12, -15.4], [30.4, 8.4], [58.6, 19.2]];
const WIRES = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 0], [5, 6], [6, 7], [7, 8], [6, 1]] as const;

const place = (projection: GeoProjection) => {
  const middle = projection.project(23.16815, 89.2102);
  return ([east, north]: Spot): Point2D => ({ x: middle.x + east, z: middle.z - north });
};

export function jailRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  return EXTRAS.map(({ id, corners, landmark }) => {
    const outline = corners.map(spot);
    if (landmark.build !== blueGate) return { id, landmark, outline };
    return { id, outline, landmark: { ...landmark, build: (kit) => {
      blueGate(kit);
      hangWires(kit, POLES.map(spot), WIRES);
    } } };
  });
}

/** Rain trees and mangoes above the northern shops. */
export function jailRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = place(projection);
  const trees: [number, number, TreeKind, number][] = [
    [22, 28.5, 'neem', 1.25], [7.5, 25.5, 'mango', 1.1], [37, 41, 'rain', 1.4], [42, 47, 'rain', 1.3], [59, 46, 'mango', 1.1], [73, 53, 'mango', 1.2],
  ];
  return trees.map(([east, north, kind, size]) => ({ ...spot([east, north]), kind, size }));
}

/** No street trees grow in front of the shops. */
export function jailRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const { x, z } = place(projection)([0, 0]);
  return (px, pz) => {
    const [east, north] = [px - x, z - pz];
    return east > -50 && east < 78 && Math.abs(north - (east < -20 ? -20 : 4 + east * 0.42)) < (east < -20 ? 30 : 16);
  };
}

