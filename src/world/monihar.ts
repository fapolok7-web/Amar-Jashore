import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import type { Face, LandmarkKit } from './landmarkKit';
import { hangWires, hoarding, looking } from './daratana';
import type { Side } from './jailRoadEast';
import { sheet } from './mujibRoad';
import { billboard, built, OPEN, put, row, SHOW, shopfronts, sign, type Extra } from './rnRoad';

/**
 * Monihar: the cinema of 1983 by the architect Kazi Mohammad Hanif, and the crossing in front of it. Shapes, colours and
 * signs were read off a photograph on Wikimedia Commons by Emonkhan (6 May 2018) and street photographs on Mapillary
 * by Shafayat_808 (5 April 2026), both CC BY-SA 4.0. Nothing of the photographs themselves is used. The back of the
 * hall and the insides of the lobby are guesses.
 */
const [PLASTER, SOFFIT, BRICK] = [0xe4e0d6, 0xb9b4a8, 0x7a3a2e];
/** Which way the cinema looks, and its flank towards RN Road. */
const FRONT: Side = [-0.633, -0.774];
const FLANK: Side = [-0.78, 0.63];

/** Brick between white piers, a grilled window in each, a plain white storey over it. */
function wing(kit: LandmarkKit, face: Face, from: number, to: number, windows = true): void {
  kit.pane(face, from, to, 4.9, 11.3, 0.05, BRICK, 'brick');
  kit.pane(face, from, to, 11.3, 15.4, 0.05, PLASTER, 'plaster');
  kit.box(face, from, to, 7.95, 8.2, 0, 0.22, PLASTER);
  kit.box(face, from, to, 11.2, 11.5, 0, 0.3, PLASTER);
  const bays = Math.max(1, Math.round((to - from) / 4.2));
  const bay = (to - from) / bays;
  for (let i = 0; i <= bays; i++) kit.box(face, Math.max(from, from + i * bay - 0.35), Math.min(to, from + i * bay + 0.35), 4.9, 11.3, 0, 0.18, PLASTER);
  if (!windows) return;
  for (let i = 0; i < bays; i++) for (const y of [5.5, 8.7, 12.3]) {
    const u = from + (i + 0.5) * bay - 0.75;
    kit.pane(face, u - 0.1, u + 1.6, y - 0.1, y + 1.8, 0.07, 0x8f8a7e, 'plaster');
    kit.pane(face, u, u + 1.5, y, y + 1.7, 0.09, 0x27343a);
    for (const k of [0.45, 0.95]) kit.pane(face, u + k, u + k + 0.06, y, y + 1.7, 0.1, 0xb9b4a8, 'plaster');
    for (const k of [0.55, 1.15]) kit.pane(face, u, u + 1.5, y + k, y + k + 0.06, 0.1, 0xb9b4a8, 'plaster');
  }
}

function cinema(kit: LandmarkKit): void {
  const front = looking(kit, ...FRONT);
  const L = front.length;
  kit.slab(kit.outline, 0, 15.4, PLASTER, 'plaster', false);
  for (const face of kit.faces) {
    if (face === front) continue;
    wing(kit, face, 0, face.length);
    kit.box(face, 0, face.length, 15.4, 16.2, -0.25, 0.1, PLASTER);
  }

  // ---- The screen of fins between two brick wings ----
  const [A, B] = [7.4, L - 7.4];
  wing(kit, front, 0, A);
  wing(kit, front, B, L);
  kit.pane(front, A, B, 4.9, 11.4, 0.04, 0x3a3a37, 'plaster');
  for (const y of [5.6, 8.9]) for (let u = A + 1; u + 2.2 < B; u += 3.5) kit.pane(front, u, u + 2, y, y + 1.7, 0.06, 0x232d32);
  kit.box(front, A, B, 7.9, 8.25, 0.05, 0.3, 0x8f8a7e);
  for (let u = A + 0.2; u < B; u += 0.6) kit.box(front, u - 0.08, u + 0.08, 4.9, 11.4, 0.25, 0.95, 0xd3cec1);

  // ---- The curved storey: it swells out over the fins, seven round openings along it ----
  const [low, high, swell, bays] = [11.3, 16.3, 4, 7];
  const out = (u: number) => swell * (1 - ((2 * u - A - B) / (B - A)) ** 2);
  const at = (u: number, y: number, d: number) => { const p = kit.point(front, u, d); return [p.x, y, p.z]; };
  const bay = (B - A) / bays;
  for (let i = 0; i < bays; i++) {
    const [u0, u1] = [A + i * bay, A + (i + 1) * bay];
    const edge = [0, 0.25, 0.5, 0.75, 1].map((k) => u0 + k * bay);
    const panel = new THREE.Shape([...edge.map((u) => new THREE.Vector2(u, low)), ...[...edge].reverse().map((u) => new THREE.Vector2(u, high))]);
    const hole = new THREE.Path();
    hole.absarc((u0 + u1) / 2, 14.1, 1.35, 0, Math.PI * 2, true);
    panel.holes.push(hole);
    kit.plate(front, panel, -0.45, 0, PLASTER, 'plaster', out);
    for (let k = 0; k < 4; k++) {
      const [a, b] = [edge[k], edge[k + 1]];
      // Underside, shadowed gallery behind the openings, and the roof over it
      kit.quad([at(a, low, 0), at(b, low, 0), at(b, low, out(b)), at(a, low, out(a))], SOFFIT);
      kit.quad([at(a, 12.2, out(a) - 1.5), at(b, 12.2, out(b) - 1.5), at(b, 15.9, out(b) - 1.5), at(a, 15.9, out(a) - 1.5)], 0x5f4a40);
      kit.quad([at(a, high, out(a)), at(b, high, out(b)), at(b, high, -1.8), at(a, high, -1.8)], 0xa8a498);
      kit.quad([at(a, high, out(a) + 0.12), at(a, high, out(a)), at(b, high, out(b)), at(b, high, out(b) + 0.12)], 0xa8a498);
    }
    kit.quad([at(u0 + 1, 12.25, out(u0 + 1) - 1.48), at(u1 - 1, 12.25, out(u1 - 1) - 1.48), at(u1 - 1, 14.6, out(u1 - 1) - 1.48), at(u0 + 1, 14.6, out(u0 + 1) - 1.48)], 0x2c3a40, 'glass');
  }
  kit.box(front, A, B, 15.4, high, -2, -1.8, PLASTER);

  // ---- Its name in red, standing off the fins, over the picture of the week ----
  const middle = L / 2;
  const name = { title: 'মণিহার', outline: '#6e1418' };
  for (const [d, color] of [[1.02, '#6e1418'], [1.2, '#6e1418'], [1.36, '#d0262b']] as const) kit.sign(front, middle - 7, middle + 7, 8.6, 11.5, d, { ...name, color });
  kit.box(front, middle - 10.6, middle + 10.6, 4.95, 8.6, 1, 1.12, 0xdad6cc);
  for (const [u0, poster, title] of [[middle - 10.5, 0, 'চলিতেছে'], [middle, 1, 'শুভ মুক্তি']] as const) kit.sign(front, u0, u0 + 10.5, 5.02, 8.52, 1.14, { title, color: '#fff6da', poster });

  // ---- Under the long canopy: a dark open lobby, tube lights, glass doors, posters ----
  kit.box(front, 0.4, L - 0.4, 4.35, 4.95, 0, 3.6, PLASTER);
  kit.box(front, A, B, 0, 0.16, 0, 3.5, 0x8f8578);
  kit.box(front, A + 0.3, B - 0.3, 0.16, 0.32, 0, 2.2, 0x9c9284);
  kit.pane(front, A, B, 0.3, 4.35, 0.05, 0x1f1d1b, 'plaster');
  for (let i = 0; i < 4; i++) {
    const u = middle - 7.6 + i * 3.9;
    kit.pane(front, u - 0.1, u + 3.1, 0.32, 3, 0.07, 0x8f7a4a, 'plaster');
    kit.pane(front, u, u + 1.45, 0.4, 2.9, 0.09, 0x4a4436);
    kit.pane(front, u + 1.55, u + 3, 0.4, 2.9, 0.09, 0x4a4436);
  }
  for (const [u, color] of [[A + 0.7, 0xb5562f], [A + 2.8, 0x2f5f86], [B - 4.3, 0x6b3a6b], [B - 2.2, 0xb58a34]]) {
    kit.pane(front, u - 0.08, u + 1.58, 1.02, 3.28, 0.07, 0xd3cec1, 'plaster');
    kit.pane(front, u, u + 1.5, 1.1, 3.2, 0.09, color);
  }
  for (let u = A + 1.6; u < B - 1.5; u += 4.2) {
    const [a, b, c, e] = [at(u, 4.33, 1.4), at(u + 1.3, 4.33, 1.4), at(u + 1.3, 4.33, 1.55), at(u, 4.33, 1.55)];
    kit.quad([a, b, c, e], 0xf4f7ee, 'glass');
  }
  // The coach companies keep their counters in the wings
  for (const [u0, u1, list] of [
    [0.3, A - 0.2, [sign('দ্রুতি পরিবহন', 0xe3e2dc, '#5a2a7a', 0, 1, 3, 1.3), { from: 0, to: 0.48, y: 5, high: 2.2, fill: 0xd9c95a }, { from: 0.52, to: 1, y: 5, high: 2.2, fill: 0xdadfd9 }]],
    [B + 0.2, L - 0.3, [sign('মামুন এন্টারপ্রাইজ', 0xe3e2dc, '#b8262b', 0, 1, 3, 1.3), { from: 0.1, to: 0.9, y: 5, high: 1.9, fill: 0x2f5fa5 }]],
  ] as const) {
    const part: Face = { ...front, ox: kit.point(front, u0, 0).x, oz: kit.point(front, u0, 0).z, length: u1 - u0 };
    shopfronts(kit, part, [OPEN, 0x5a666a, OPEN]);
    put(kit, part, list);
  }

  // ---- Roof: the hall rises behind, hoardings towards RN Road and the crossing ----
  const hall = [[0.14, 5], [0.86, 5], [0.86, 50], [0.14, 50]].map(([k, d]) => kit.point(front, L * k, -d));
  kit.slab([...hall].reverse(), 15.4, 18.6, 0xc9c4b8, 'plaster', false);
  const flank = looking(kit, ...FLANK);
  const F = flank.length;
  hoarding(kit, flank, F - 14, F - 1, 17.2, 23.6, -0.5, 0xb5325a);
  kit.sign(flank, F - 13.6, F - 1.4, 17.6, 23.2, -0.46, { title: 'আনোয়ার ইস্পাত', color: '#ffffff', background: '#b5325a', small: true });
  put(kit, flank, [{ from: 0.84, to: 0.99, y: 4.9, high: 2.6, fill: 0xd9dcd6 }, sign('ইউনিক বাস কাউন্টার', 0x1f6f4a, '#ffffff', 0.7, 0.99, 3, 1.3)]);

  // ---- The forecourt ----
  kit.quad([at(-1, 0.05, 11), at(L + 1, 0.05, 10), at(L + 1, 0.05, 0), at(-1, 0.05, 0)], 0x8d8980);
  for (let u = 3; u < L; u += 6) kit.quad([at(u, 0.06, 10.2), at(u + 0.07, 0.06, 10.2), at(u + 0.07, 0.06, 3.6), at(u, 0.06, 3.6)], 0x77736b);
}

const WEST: Side = [-0.7, -0.7];
const ROUND: Side = [0.87, 0.48];
/** "Salam Steel" in red on lattice, a blue sheet hanging before half of it. */
const salam: Extra = (kit, front) => {
  const L = front.length;
  for (let u = 0.2; u < L; u += 1.6) kit.box(front, u, u + 0.1, 7.4, 13.6, -0.7, -0.6, 0x5f6468);
  for (let y = 8.2; y < 13.7; y += 0.9) kit.box(front, 0, L, y, y + 0.06, -0.6, -0.55, 0x8a8f93);
  kit.sign(front, 0.2, L - 0.2, 11.6, 13.5, -0.5, { title: 'SALAM STEEL', color: '#c2272d', background: '#c9d0d3', small: true });
  kit.box(front, L * 0.25, L, 8, 11.4, -0.55, -0.45, 0x2f5f9a);
};

export const MONIHAR: Record<string, Landmark> = {
  'way/268854344': { height: 16.3, roof: 15.45, far: 0xb9a596, build: cinema },
  // Between the cinema and the road to the north: coach counters and eating houses
  'way/1013752962': built(WEST, 6.5, { wall: 0xb9b4a6, shade: 0x857d6d, shops: [OPEN, 0x2f5f86, OPEN], awning: 0x2f6fb5, boards: [sign('লিটন ট্রাভেলস', 0xb8262b, '#ffffff', 0.02, 0.6), { from: 0.64, to: 0.98, y: 3, high: 0.95, fill: 0xd8c23a }] }, billboard(0xb5325a, 6.5, 0.1, 0.8, 3.4)),
  'way/1013752961': built(WEST, 9.7, { wall: 0xc9c4b5, bands: 0xa39c8a, shops: [OPEN, SHOW, 0x33383a], awning: 0x857f74, boards: [...row([0x2f8a86, 0xe3e2dc, 0xb8262b])] }),
  'way/1173352622': built(WEST, 3.4, { wall: 0x8f8a7c, shops: [OPEN, 0x5a4238, OPEN], awning: 0x6b6f70, boards: row([0x2f62a8, 0xe3e2dc]) }),
  'way/579106294': built([-0.86, -0.5], 6.6, { wall: 0xbdb5a2, shade: 0x857d6d, shops: [OPEN, 0x2f6f4c, OPEN], awning: 0x857f74, boards: row([0xb8262b, 0xd8c23a, 0x2f62a8]) }),
  // Cream floors, mustard ledges, a white eave and a green hoarding on the roof, where RN Road begins
  'way/1014314657': built([0.64, 0.77], 9.7, { wall: 0xb5ab8f, frame: 0xd9dcdc, shade: 0xc39a3a, bands: 0xc39a3a, cap: 0xe3e3de, shops: [OPEN, SHOW, 0x5a666a], awning: 0xc39a3a, boards: row([0xe3e2dc, 0x2f62a8]) }, billboard(0x1f4f3c, 9.7, 0, 1, 5)),
  // Across the crossing
  'way/669485033': built(ROUND, 6.6, { wall: 0x5f9a90, bars: 0xd3dfe0, frame: 0xd9dcdc, shops: [OPEN, 0x2f6f6a, OPEN], awning: 0x6b6f70, boards: [{ from: 0.02, to: 0.98, y: 6.3, high: 1.05, fill: 0xe3e6e2, title: 'মুসলিম হোটেল (আবাসিক)', ink: '#22384a' }, ...row([0xb8262b, 0xb8262b])] }, salam),
  'way/669485034': built([0.49, -0.87], 6.5, { wall: 0xa9a292, shade: 0x857d6d, shops: [OPEN, 0x33383a, OPEN, 0x5a4238], awning: 0x857f74, boards: row([0xe3e2dc, 0x2f62a8, 0xb8262b]) }),
  'way/669485035': built(ROUND, 6.5, { wall: 0xc9bfa9, bands: 0x94896f, shops: [OPEN, SHOW], awning: 0xb0403a, boards: [sign('কাফে হালাল', 0xd0702f)] }),
  'way/1014437001': built([-0.87, -0.5], 6.5, { wall: 0xb5b2a6, shops: [OPEN, 0x33383a], awning: 0x2f6fb5, boards: row([0xb8262b, 0xe3e2dc]) }),
  'way/1014314660': built([0.42, 0.9], 3.4, { wall: 0x94897a, shops: [OPEN, 0x5a4238, OPEN, 0x33383a], awning: 0x857f74, boards: row([0x2f62a8, 0xe3e2dc, 0xd8c23a, 0xb8262b]) }),
  // The bright yellow block down the road to Khulna
  'way/562147572': built([0.9, 0.45], 18.9, { wall: 0xd8a83a, rail: 0xe6e3d9, bands: 0xe6e3d9, frame: 0xe6e3d9, shops: [OPEN, SHOW], boards: row([0xb8262b, 0x2f62a8]) }),
};

// ---- On the forecourt and around the crossing ----

/** Along the front of the cinema from its left corner, and out from it. */
const court = (a: number, o: number): [number, number] => [59 + 0.774 * a - 0.633 * o, 29 + 0.633 * a + 0.774 * o];
type Build = Landmark['build'];
interface Thing { id: string; at: [number, number]; size: [wide: number, deep: number]; side: Side; height: number; far: number; build: Build }
const thing = (id: string, at: [number, number], size: [number, number], height: number, far: number, build: Build, side: Side = FRONT): Thing => ({ id: `monihar/${id}`, at, size, side, height, far, build });

const column: Build = (kit) => {
  kit.slab(kit.outline, 0, 4.4, 0x9c968a, 'plaster', false);
  for (const face of kit.faces) kit.box(face, 0, face.length, 0, 0.5, 0, 0.05, 0x5a3a30);
};
/** A handcart under a small roof: blue sheet sides, glass case on top. */
const cart = (paint: number, roof: number): Build => (kit) => {
  const face = looking(kit, ...FRONT);
  const L = face.length;
  kit.slab(kit.outline, 0.35, 1.05, paint);
  for (const u of [0.05, L - 0.12]) for (const d of [-0.1, -1.1]) kit.box(face, u, u + 0.07, 1, 2.1, d, d + 0.07, 0x6b5a48);
  kit.box(face, 0.15, L - 0.15, 1.05, 1.5, -0.9, -0.2, 0xd9b36a);
  sheet(kit, face, -0.2, L + 0.2, 2.05, 0.3, 2.3, -0.6, roof);
  sheet(kit, face, -0.2, L + 0.2, 2.3, -0.6, 2.05, -1.5, roof);
  for (const u of [0.5, L - 0.5]) kit.geometry(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 10), kit.frame(face, u, 0.36, 0.06).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), 0x24211f);
};
/** Tin roof on blue posts, bananas along the eave. */
const fruit: Build = (kit) => {
  const face = looking(kit, ...FRONT);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.9, 0x7a6248);
  for (const u of [0, L - 0.12]) kit.box(face, u, u + 0.12, 0, 2.6, -0.12, 0, 0x2f6fb5);
  kit.box(face, 0, L, 0.9, 2.5, -1.9, -1.8, 0x5f5444);
  sheet(kit, face, -0.3, L + 0.3, 2.5, 0.4, 2.9, -2, 0x6f6a62);
  for (let u = 0.3; u + 0.3 < L; u += 0.5) kit.box(face, u, u + 0.28, 1.9, 2.3, -0.25, -0.05, 0xd8b83a);
  for (let u = 0.3; u + 0.4 < L; u += 0.6) kit.box(face, u, u + 0.45, 0.9, 1.15, -0.8, -0.2, [0xc2562f, 0x8fa53a, 0xb5392f][Math.round(u) % 3]);
};
const booth: Build = (kit) => {
  const face = looking(kit, ...FRONT);
  const L = face.length;
  kit.slab(kit.outline, 0, 2.5, 0x3f86b5);
  kit.pane(face, 0.3, L - 0.3, 1, 2.1, 0.03, 0x24343c);
  kit.box(face, -0.1, L + 0.1, 2.5, 3.1, -0.15, 0.1, 0x1f4f9a);
  kit.sign(face, 0, L, 2.54, 3.06, 0.12, { title: 'টিকিট কাউন্টার', color: '#ffffff', background: '#1f4f9a', small: true });
};
/** A long-distance coach waiting for its passengers. */
const coach: Build = (kit) => {
  const side = looking(kit, ...FRONT);
  const L = side.length;
  kit.slab(kit.outline, 0.45, 3.35, 0x2f86b5);
  kit.slab(kit.outline, 3.35, 3.5, 0xd9dcdc);
  for (const face of kit.faces) {
    const long = face.length > 4;
    kit.pane(face, 0.15, face.length - 0.15, 1.75, 3, 0.02, 0x1c262b);
    kit.pane(face, 0, face.length, 1.15, 1.5, 0.02, 0xc2392f, 'plaster');
    if (!long) { kit.pane(face, 0.2, 0.6, 0.75, 1, 0.03, 0xf0e6c0); kit.pane(face, face.length - 0.6, face.length - 0.2, 0.75, 1, 0.03, 0xf0e6c0); continue; }
    for (let u = 1.6; u < L - 0.5; u += 1.5) kit.pane(face, u, u + 0.08, 1.75, 3, 0.03, 0x2f86b5, 'plaster');
    for (const u of [2, L - 2.4]) kit.geometry(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 12), kit.frame(face, u, 0.5, -0.06).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), 0x1a1a1a);
    kit.sign(face, L * 0.3, L * 0.7, 3.02, 3.34, 0.04, { title: 'Shohagh', color: '#ffffff', background: '#2f86b5', small: true });
  }
};
/** Two arms over the road from the middle of the crossing. */
const lamp: Build = (kit) => {
  const face = looking(kit, ...FRONT);
  const m = face.length / 2;
  kit.slab(kit.outline, 0, 0.5, 0xd8a322);
  kit.geometry(new THREE.CylinderGeometry(0.07, 0.13, 10, 8), kit.frame(face, m, 5.3, -m), 0x8f9698);
  for (const way of [-1, 1]) {
    kit.box(face, Math.min(m, m + way * 2), Math.max(m, m + way * 2), 10.2, 10.28, -m - 0.05, -m + 0.05, 0x8f9698);
    kit.box(face, m + way * 2 - 0.45, m + way * 2 + 0.45, 10.12, 10.24, -m - 0.14, -m + 0.14, 0xd9dcd6);
  }
};
/** A high mast: a ring of floodlights twenty metres up. */
const mast: Build = (kit) => {
  const face = looking(kit, ...FRONT);
  const m = face.length / 2;
  kit.slab(kit.outline, 0, 0.6, 0x9c968a);
  kit.geometry(new THREE.CylinderGeometry(0.11, 0.26, 20, 8), kit.frame(face, m, 10.5, -m), 0x9aa0a2);
  kit.geometry(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 10), kit.frame(face, m, 20.4, -m), 0x7f8688);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; kit.box(face, m + Math.cos(a) - 0.18, m + Math.cos(a) + 0.18, 20, 20.35, -m + Math.sin(a) - 0.18, -m + Math.sin(a) + 0.18, 0xe3e6dc); }
};
/** Green signs on an arm over the road to Khulna. */
const signs: Build = (kit) => {
  const face = looking(kit, -0.38, 0.92);
  const m = face.length / 2;
  kit.slab(kit.outline, 0, 6.9, 0x8f9698);
  for (const y of [5.3, 6.5]) kit.box(face, m, m + 10.5, y, y + 0.14, -m, -m + 0.14, 0x8f9698);
  for (const [u, title] of [[0.9, 'ঢাকা'], [4.2, 'নড়াইল'], [7.5, 'খুলনা']] as const) {
    kit.box(face, m + u, m + u + 2.9, 5.1, 6.9, 0, 0.08, 0x1f7a4c);
    kit.sign(face, m + u + 0.1, m + u + 2.8, 5.2, 6.8, 0.1, { title, color: '#ffffff', background: '#1f7a4c', small: true });
  }
};
/** The transformer on its platform between two poles. */
const transformer: Build = (kit) => {
  const face = looking(kit, ...FRONT);
  kit.slab(kit.outline, 0, 0.1, 0x8f8c82);
  for (const u of [0.1, face.length - 0.35]) kit.box(face, u, u + 0.25, 0, 9, -0.4, -0.15, 0xa9a59b);
  kit.box(face, 0, face.length, 4, 4.2, -0.7, 0.1, 0x5f6468);
  kit.box(face, face.length * 0.25, face.length * 0.75, 4.2, 5.5, -0.65, 0.05, 0x7f8c90);
  for (const k of [0.32, 0.5, 0.68]) kit.box(face, face.length * k - 0.06, face.length * k + 0.06, 5.5, 5.95, -0.36, -0.24, 0x5a3a30);
  for (const y of [7.4, 8.4]) kit.box(face, 0, face.length, y, y + 0.1, -0.35, -0.2, 0x5f6468);
};

const THINGS: readonly Thing[] = [
  ...[0, 1, 2, 3, 4, 5].map((i) => thing(`column-${i}`, court(8.2 + i * 5.24, 3), [0.55, 0.55], 4.4, 0x9c968a, column)),
  thing('coach', court(33, 8), [10.4, 2.5], 3.5, 0x2f86b5, coach),
  thing('booth', court(40.5, 5), [2.2, 1.8], 3.1, 0x3f86b5, booth),
  thing('fruit', court(3.2, 6), [4, 2], 2.9, 0x6f6a62, fruit),
  thing('cart-blue', court(8.5, 9.3), [1.9, 1.2], 2.3, 0x3f9ab5, cart(0x3f9ab5, 0x2f6f8a)),
  thing('cart-green', court(23.5, 9.2), [1.9, 1.2], 2.3, 0x3f7a5c, cart(0x3f7a5c, 0xb0403a)),
  thing('transformer', court(2, 10.6), [2.6, 0.9], 9, 0xa9a59b, transformer),
  thing('lamp', [51.6, 61.1], [0.7, 0.7], 10, 0x8f9698, lamp),
  thing('mast', [32.5, 62], [0.9, 0.9], 20, 0x9aa0a2, mast),
  thing('signs', [86, 120], [0.45, 0.45], 7, 0x8f9698, signs, [-0.38, 0.92]),
];
/** The bare concrete between the shops and the road to the north: along that road, and out from its middle. */
const verge = (a: number, o: number): [number, number] => [10 + 0.616 * a + 0.788 * o, -3 + 0.788 * a - 0.616 * o];
/** Poles along the pavement before the cinema, drawn with the transformer. */
const POLES: readonly [number, number][] = [[33.6, 13.9], court(0.2, 11), court(21, 11.2), court(44, 9.4)];

const ground = (projection: GeoProjection) => {
  const origin = projection.project(23.1614, 89.2222);
  return ([x, z]: readonly [number, number]): Point2D => ({ x: origin.x + x, z: origin.z + z });
};
export function moniharExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = ground(projection);
  return THINGS.map(({ id, at: [x, z], size: [wide, deep], side: [east, north], height, far, build }) => {
    // Out of the front (nx, nz), and along it to the viewer's right
    const [nx, nz] = [east, -north];
    const corner = (u: number, d: number) => spot([x + nz * u * wide / 2 + nx * d * deep / 2, z - nx * u * wide / 2 + nz * d * deep / 2]);
    const outline = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)].reverse();
    const wired: Build = (kit) => { build(kit); hangWires(kit, POLES.map(spot), [[0, 1], [1, 2], [2, 3]]);
      const slab = [verge(4, 7.6), verge(56, 7.6), verge(56, 17), verge(4, 17)].map((p) => { const { x, z } = spot(p); return [x, 0.05, z]; });
      kit.quad(slab, 0x8d8980);
    };
    return { id, outline, landmark: { height, far, build: id === 'monihar/transformer' ? wired : build } };
  });
}

const TREES: readonly (readonly [x: number, z: number, kind: TreeKind, size: number])[] = [
  [97, 68, 'rain', 1.05], [66, 84, 'mango', 0.95], [14, 42, 'neem', 1], [45, -2, 'coconut', 1.05],
];
export function moniharTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = ground(projection);
  return TREES.map(([x, z, kind, size]) => ({ ...spot([x, z]), kind, size }));
}
/** No chance trees on the forecourt or the island of the crossing. */
export function moniharPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const { x: ox, z: oz } = ground(projection)([0, 0]);
  return (x, z) => {
    const [dx, dz] = [x - ox - 59, z - oz - 29];
    const [a, o] = [dx * 0.774 + dz * 0.633, dz * 0.774 - dx * 0.633];
    const [ex, ez] = [x - ox - 10, z - oz + 3];
    const [along, off] = [ex * 0.616 + ez * 0.788, ex * 0.788 - ez * 0.616];
    return (along > 2 && along < 58 && off > 5 && off < 18) || (a > -5 && a < 48 && o > -1 && o < 14) || Math.hypot(x - ox - 51.6, z - oz - 61.1) < 10;
  };
}
