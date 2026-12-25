import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import { seeded, type FoliageMaterials, type TreeKind, type TreeModel } from './foliage';
import type { Landmark } from './landmarks';
import type { LandmarkKit } from './landmarkKit';
import type { ObstacleIndex } from './obstacles';
import { restrictInstances, StreetInstances } from './instances';
import { hangWires, looking } from './daratana';
import { block, boards, openFrame, type Block, type Side } from './jailRoadEast';
import { house, low, plot, stallRow, timberShed, unfinished, wall } from './palbariRoad';

/**
 * From the end of Mujib Road past Raja Barada Kanta Road to the Chanchra crossing, 1.4 km, with the planted divider and
 * the butterfly lamps down its middle. Ground plans come from OpenStreetMap; storeys, colours and signs were read off
 * street photographs on Mapillary by Shafayat_808 (4 April 2026), CC BY-SA 4.0. Nothing of the photographs themselves
 * is used.
 */
/** Which way a front looks at the road, by how far down it stands: [east, north]. */
const fromWest = (at: number): Side => (at < 500 ? [0.96, -0.27] : at < 750 ? [0.92, -0.39] : at < 1200 ? [0.77, -0.63] : at < 1320 ? [0.7, -0.71] : [0.57, -0.82]);
const fromEast = (at: number): Side => { const [e, n] = fromWest(at); return [-e, -n]; };
/** Back up the road, towards Daratana. */
const UP: Side = [0.27, 0.96];
const DARK = 0x17191a;
const [RED, WHITE, GREEN] = [0xb8262b, 0xe3e2dc, 0x1f8a5c];

type Look = Omit<Block, 'side' | 'frame' | 'top'> & { frame?: number };
const west = (at: number, top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, fromWest(at)));
const east = (at: number, top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, fromEast(at)));
const shed = (side: Side): Landmark => ({ height: 3.4, roof: 3.45, far: 0x5f5444, build: timberShed(side) });
const bare = (top: number, side: Side): Landmark => ({ height: top + 3.1, roof: top + 0.05, far: 0x94634e, build: unfinished(top, side, false) });
type Boards = NonNullable<Block['boards']>;
const row = (fills: number[], y = 2.8, high = 0.9): Boards => fills.map((fill, i) => ({ from: (i + 0.05) / fills.length, to: (i + 0.95) / fills.length, y, high, fill }));

/** White floors with pink ledges and a pink pergola on the roof. */
const pergola = (at: number): Landmark => plot(15.8, 0xd6d3d0, (kit) => {
  const side = fromWest(at);
  const front = block({ side, top: 15.8, wall: 0xe6e3df, frame: 0x2f7a5c, bands: 0xc98fa6, every: 4 })(kit);
  for (const face of [front, looking(kit, ...UP)]) {
    const L = face.length;
    for (let u = 0.2; u + 0.25 < L; u += 3.2) kit.box(face, u, u + 0.25, 15.8, 18.2, -0.4, -0.15, 0xc98fa6);
    kit.box(face, 0, L, 18.2, 18.45, -1.4, 0.5, 0xc98fa6);
  }
});

/** Four floors behind a hoarding of red and white squares, sculpted columns at the front and nothing in them yet. */
function aks(kit: LandmarkKit): void {
  const TOP = 13;
  kit.slab(kit.outline, 0, TOP, 0xa8a49a, 'plaster', false);
  const front = looking(kit, ...fromWest(278));
  const flank = looking(kit, ...UP);
  for (const face of kit.faces) if (face.length > 2) for (let y = 3.4; y < TOP; y += 3.2) kit.box(face, 0, face.length, y - 0.25, y, 0, 0.12, 0x8f8c82);
  const n = Math.max(2, Math.round(front.length / 3.6));
  for (let y = 0.2; y < TOP - 1; y += 3.2) for (let i = 0; i < n; i++) kit.pane(front, front.length * (i + 0.12) / n, front.length * (i + 0.88) / n, y + 0.3, y + 2.7, 0.03, DARK, 'plaster');
  for (let i = 0; i <= n; i++) kit.box(front, Math.min(front.length - 0.5, front.length * i / n), Math.min(front.length, front.length * i / n + 0.5), 0, 6.4, 0.9, 1.4, 0xb3937f);
  kit.box(front, 0, front.length, 3.15, 3.4, 0, 1.5, 0x9c988e);
  kit.box(front, 0, front.length, 6.4, 6.7, 0, 1.6, 0x9c988e);
  const [L, cols, rows] = [flank.length, Math.max(3, Math.round(flank.length / 2.4)), 6];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    kit.pane(flank, L * c / cols, L * (c + 1) / cols, 3.2 + r * 1.65, 4.85 + r * 1.65, 0.2, (c + r) % 2 ? 0xc2272d : 0xe6e6e2, 'plaster');
  }
  for (let r = 1; r < rows; r += 2) kit.sign(flank, L * 0.12, L * 0.42, 3.25 + r * 1.65, 4.8 + r * 1.65, 0.24, { title: 'AKS', color: '#c2272d', background: '#e6e6e2' });
  kit.slab(kit.outline, TOP, TOP + 0.25, 0x8f8c82);
}

/** A weathered upper floor with a row of round arches, bright shops below. */
function arcade(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 6.8, 0xb3a68f, 'plaster', false);
  const front = looking(kit, ...fromWest(308));
  const L = front.length;
  const n = Math.max(2, Math.round(L / 2.4));
  for (let i = 0; i < n; i++) {
    const [u, w] = [L * (i + 0.14) / n, L * 0.72 / n];
    const arch = new THREE.Shape();
    arch.moveTo(u, 4); arch.lineTo(u + w, 4); arch.lineTo(u + w, 5.3); arch.absarc(u + w / 2, 5.3, w / 2, 0, Math.PI, false); arch.closePath();
    kit.plate(front, arch, 0, 0.05, 0x7a4636);
  }
  kit.box(front, 0, L, 6.6, 7, -0.2, 0.35, 0x8f8470);
  kit.box(front, 0, L, 3.3, 3.55, 0, 1.1, 0x8f8470);
  kit.pane(front, 0.2, L - 0.2, 0.1, 2.7, 0.03, DARK, 'plaster');
  boards(kit, front, [{ from: 0.02, to: 0.55, y: 3.5, high: 1, fill: 0x4a9a3a, out: 1.15 }, { from: 0.1, to: 0.3, y: 1.1, high: 1.2, fill: 0xb5623a, out: 0.4 }, { from: 0.62, to: 0.9, y: 2.2, high: 0.8, fill: 0x2f78b8, out: 0.4 }]);
}

/** Raw brick floors above a finished supermarket. */
function supermarket(kit: LandmarkKit): void {
  const side = fromWest(330);
  unfinished(16, side, false)(kit);
  const front = looking(kit, ...side);
  const L = front.length;
  kit.box(front, 0, L, 3, 4.2, 0, 0.5, 0xc8202c);
  kit.sign(front, L * 0.3, L * 0.7, 3.1, 4.1, 0.53, { title: 'Shwapno', color: '#ffffff', background: '#c8202c' });
  kit.pane(front, 0.2, L - 0.2, 0.2, 2.9, 0.14, 0x2a3f46);
  for (const y of [6.3, 9.4, 12.5]) for (let u = 0.4; u + 3 < L; u += 4.4) kit.box(front, u, u + 3, y, y + 0.9, 0, 1, 0xb5b1a6);
}

/** Purple lattice along the whole upper floor, yellow shutters under it. */
const latticeHouse = (at: number): Landmark => plot(6.8, 0xc9c5c0, (kit) => {
  const front = block({ side: fromWest(at), top: 6.8, wall: 0xdad7d2, frame: 0x59666c, shops: [0xd8a322], open: -1 })(kit);
  const L = front.length;
  kit.box(front, 0, L, 3.4, 3.6, 0, 1.1, 0x7a3438);
  kit.box(front, 0, L, 5.9, 6.2, 0, 1.1, 0x7a3438);
  kit.pane(front, 0, L, 3.6, 5.9, 1, 0x3a2f4a, 'plaster');
  for (let u = 0; u + 0.12 < L; u += 0.55) kit.box(front, u, u + 0.12, 4.5, 5.9, 1, 1.08, 0x5f4f9a);
  for (let u = 0; u + 0.25 < L; u += 0.45) kit.box(front, u, u + 0.25, 3.6, 4.4, 1, 1.08, 0xb5627f);
});

/** Two broad bays with green grilles and white balusters, one over the other. */
const curved = (at: number): Landmark => plot(12.8, 0xd3c9b5, (kit) => {
  const front = block({ side: fromWest(at), top: 12.8, wall: 0xe3dac6, frame: 0x8f4a30, shops: [0x2f7a63, 0x4a4238], open: -1, every: 4 })(kit);
  const L = front.length;
  for (const y of [3.4, 6.5, 9.6]) for (const [a, b] of [[0.03, 0.47], [0.53, 0.97]]) {
    kit.box(front, L * a, L * b, y, y + 0.9, 0, 1.2, 0xdfdcd4);
    kit.box(front, L * a, L * b, y + 0.9, y + 2.7, 0, 0.95, 0x2f8a78);
    kit.box(front, L * a, L * b, y + 2.7, y + 3.1, 0, 1.2, 0xa9d0d8);
    for (let u = L * a + 0.1; u + 0.1 < L * b; u += 0.4) kit.pane(front, u, u + 0.12, y + 0.15, y + 0.75, 1.22, 0x8f8c82, 'plaster');
  }
  boards(kit, front, [{ from: 0.1, to: 0.4, y: 3.1, high: 1, fill: 0x2b3f9a, out: 1.4 }, { from: 0.5, to: 0.95, y: 12.9, high: 1, fill: 0x2b3f8f, out: 0 }]);
});

/** Green clinic, its boards running the length of both floors. */
function painCare(kit: LandmarkKit): void {
  const side = fromWest(878);
  const front = block({ side, top: 6.7, wall: 0x7ab53f, frame: 0xd9dcdc, shops: [0x33383a, 0x7a3a30, 0x1f4a3a], open: 2, parapet: 0 })(kit);
  boards(kit, front, [
    { from: 0, to: 1, y: 6.2, high: 1.5, fill: 0x14503c, out: 0.35, title: 'হেলথ এন্ড পেইন কেয়ার', color: '#ffffff' },
    { from: 0.5, to: 0.98, y: 3, high: 1.9, fill: 0x147a4c, out: 0.35, title: 'HPC', color: '#e8d23a' },
    { from: 0.02, to: 0.46, y: 3, high: 0.9, fill: 0xd3dde0, out: 0.35, title: 'UJALA PAINTS', color: '#1f3f8f' },
  ]);
  kit.box(front, front.length * 0.45, front.length * 0.8, 6.7, 9.4, -4.5, -0.6, 0x9a5f47, 'brick');
}

/** Restaurant behind a white lattice gate with its name on black. */
function sittingRoom(kit: LandmarkKit): void {
  const face = looking(kit, ...fromWest(1032));
  const L = face.length;
  kit.slab(kit.outline, 0, 3.2, 0x6f7478, 'tin', false);
  kit.pane(face, 0.1, L - 0.1, 0.1, 2.5, 0.06, 0x3a3f3c, 'plaster');
  for (let u = 0.2; u + 0.1 < L; u += 0.5) kit.box(face, u, u + 0.1, 0.1, 2.5, 0.06, 0.14, WHITE);
  for (const y of [0.1, 0.9, 1.7, 2.4]) kit.box(face, 0.1, L - 0.1, y, y + 0.1, 0.06, 0.16, WHITE);
  boards(kit, face, [{ from: 0.02, to: 0.98, y: 2.6, high: 1.2, fill: 0x141414, title: 'বৈঠক খানা', color: '#e8c23a' }]);
}

/** The green clinic wall apart, the tallest things here are towers like this one: white slab, a purple strip down it. */
function whiteTower(kit: LandmarkKit): void {
  const front = block({ side: fromEast(514), top: 19, wall: 0xdfe0df, frame: 0x6f8a94, bands: 0xb9bfc0, balcony: 0x9aa3a6, every: 3.6 })(kit);
  const flank = looking(kit, ...UP);
  kit.pane(flank, flank.length * 0.6, flank.length * 0.6 + 1.4, 8, 18, 0.14, 0x7a3f8f, 'plaster');
  kit.pane(front, 0.3, front.length - 0.3, 0.1, 2.9, 0.05, 0x3a4a52);
}

/** The painter's side of Premier Cement: a red and white three storey corner. */
function premier(kit: LandmarkKit): void {
  const front = block({ side: fromEast(488), top: 9.8, wall: 0xdcdad4, frame: 0x59666c, shops: [0x33383a, 0x8f3a34], open: 1 })(kit);
  for (const face of [front, looking(kit, ...UP)]) {
    kit.box(face, 0, face.length, 3.2, 5.2, 0, 0.3, 0xc2272d);
    kit.box(face, 0, face.length, 6.9, 7.9, 0, 0.3, 0xc2272d);
    kit.sign(face, face.length * 0.1, face.length * 0.9, 5.2, 6.8, 0.33, { title: 'PREMIER', subtitle: 'cement', color: '#c2272d', background: '#eceae6' });
  }
}

/** Six grey storeys with green glass on the corner. */
function greyTower(kit: LandmarkKit): void {
  const side = fromEast(764);
  block({ side, top: 18.8, wall: 0xa3a5a3, frame: 0x2f9a68, shade: 0x8f918f, bands: 0x8f918f, shops: [0x33383a, 0x5a666a], open: 0, every: 3.4 })(kit);
  const flank = looking(kit, ...UP);
  for (let y = 4; y < 17; y += 3.1) kit.pane(flank, flank.length * 0.3, flank.length * 0.5, y + 0.6, y + 2.2, 0.06, 0x3fae7a);
}

/** Two arched pillars and a white arch above the drive of the fish hatchery. */
const archGate = (side: Side): Landmark['build'] => (kit) => {
  const face = looking(kit, ...side);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.12, 0x8f8c82, 'plaster', false);
  for (const u of [0, L - 1.1]) {
    kit.box(face, u, u + 1.1, 0, 4.6, -0.5, 0, 0xe3e2dc);
    kit.pane(face, u + 0.3, u + 0.8, 0.4, 4, 0.02, 0xa8483a, 'plaster');
  }
  const arch = new THREE.Shape();
  arch.moveTo(0, 4.6); arch.lineTo(L, 4.6); arch.lineTo(L, 5); arch.quadraticCurveTo(L / 2, 7, 0, 5); arch.closePath();
  kit.plate(face, arch, -0.4, 0, 0xd9d9d3);
  kit.pane(face, 1.2, L - 1.2, 0.2, 2.2, -0.3, 0x3f7ab0, 'plaster');
};

/** A long red wall painted with the name of a cable maker, again and again. */
const cableWall = (side: Side): Landmark['build'] => (kit) => {
  wall(side, 0xb3282c, 0x9a2226, 'plaster')(kit);
  const face = looking(kit, ...side);
  for (let u = 0.8; u + 6 <= face.length; u += 8) kit.sign(face, u, u + 6, 0.35, 1.8, 0.1, { title: 'POLY CABLES', color: '#ffffff', background: '#b3282c' });
};

/** New power tillers and trailers, red, set out in front of the workshops. */
const tillers = (side: Side): Landmark['build'] => (kit) => {
  const face = looking(kit, ...side);
  kit.slab(kit.outline, 0, 0.05, 0x7a7266, 'plaster', false);
  for (let u = 0.2; u + 2.6 <= face.length; u += 3) {
    kit.box(face, u, u + 2.5, 0.55, 0.75, -1.7, -0.3, 0xc2262a);
    for (const d of [-1.7, -0.36]) kit.box(face, u, u + 2.5, 0.75, 1.25, d, d + 0.06, 0xc2262a);
    for (const at of [u + 0.5, u + 1.9]) {
      const m = kit.frame(face, at, 0.38, -0.22).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      kit.geometry(new THREE.CylinderGeometry(0.38, 0.38, 0.18, 9), m, 0x24211f);
    }
  }
};
/** Heaps of sand for the builders. */
const sand = (side: Side): Landmark['build'] => (kit) => {
  const face = looking(kit, ...side);
  const n = kit.outline.length;
  const c = kit.outline.reduce((sum, p) => ({ x: sum.x + p.x / n, z: sum.z + p.z / n }), { x: 0, z: 0 });
  kit.geometry(new THREE.ConeGeometry(1, 1.6, 9), new THREE.Matrix4().makeScale(1.6, 1, 1.6).setPosition(c.x, 0.8, c.z), 0xb3aca0);
  kit.pane(face, 0, 0.1, 0, 0.1, 0, 0xb3aca0, 'plaster');
};
/** Lattice of concrete petals on both floors of an old house. */
function petalHouse(kit: LandmarkKit): void {
  const front = block({ side: fromEast(247), top: 6.9, wall: 0x9c9484, frame: 0x4a4238, shops: [0x5a5148, 0x33383a], open: -1 })(kit);
  const L = front.length;
  for (const y of [3.4, 6.7]) kit.box(front, 0, L, y, y + 0.25, 0, 1.1, 0x857d6d);
  for (let u = 0.1; u + 0.5 < L; u += 0.62) for (const y of [3.75, 4.35]) kit.box(front, u, u + 0.42, y, y + 0.42, 0.95, 1.05, 0xc9c1ae);
}

export const CHANCHRA_ROAD: Record<string, Landmark> = {
  // West side
  'way/558278986': shed(fromWest(70)), 'way/1126528617': low(fromWest(70), 0x8f5a48, [0x8a4238, 0x6b4a3c], 0x85604f, []),
  'way/558278993': low(fromWest(88), 0x9a9488, [0x4a4238, 0x33383a], 0x7a6a58, []),
  'way/558278996': west(96, 6.7, 0xb5c3c9, { wall: 0xc9d3d6, frame: 0x59666c, bands: 0x9aa9b0, balcony: 0xd9dcdc, shops: [0x33383a, 0x5a4a3c], awning: 0xb0403a }),
  'way/558279033': west(111, 6.8, 0xc6c1b3, { wall: 0xd9d4c6, frame: 0x4a4238, bands: 0xa39c8a, balcony: 0xb5b0a3, shops: [0xb8323a, 0x33383a], boards: row([0xc2303a, 0xc2303a]) }),
  'way/558279031': pergola(126), 'way/558279025': low(fromWest(143), 0xc9c4b5, [0x3a5a86, 0x33383a], 0x7a766c, row([0xb8323a, 0x2f6fa5])),
  'way/558279158': low(fromWest(150), 0x9a7f6c, [0x4a4238], 0x6b6258, [{ from: 0.1, to: 0.9, y: 3.2, high: 1.6, fill: 0xb5497a }]),
  'way/558279161': west(161, 6.7, 0x9c9a94, { wall: 0xa9a7a0, frame: 0x59666c, shops: [0x33383a], boards: row([0xd9dcdc]) }),
  'way/558279162': plot(13, 0x9ea2a2, (kit) => {
    const front = block({ side: fromWest(174), top: 13, wall: 0xacb0b0, frame: 0x2f6fa5, bands: 0x8f9494, shops: [0xb5a96b, 0x5a4a3c], open: -1 })(kit);
    const L = front.length;
    kit.box(front, 0, L, 3.2, 3.6, 0, 1.2, 0xa8402c);
    kit.pane(front, L * 0.35, L * 0.65, 3.6, 13.6, 0.16, 0xd08a34, 'plaster');
    for (const y of [3.6, 6.7, 9.8]) for (const [a, b] of [[0.04, 0.34], [0.66, 0.96]]) {
      kit.box(front, L * a, L * b, y, y + 1, 0, 1.1, 0xa8402c);
      for (let u = L * a; u + 0.06 < L * b; u += 0.35) kit.box(front, u, u + 0.06, y + 1, y + 2.6, 1.02, 1.08, 0x4a3a34);
    }
  }),
  'way/558279164': low(fromWest(187), 0xb5b0a4, [0x5a666a, 0x4a4238], 0x85878a, [{ from: 0.02, to: 0.98, y: 2.8, high: 1.1, fill: 0xd9dcd9 }]),
  'way/558279166': low(fromWest(198), 0xb5b0a4, [0x2f6fa5, 0x5a666a], 0x85878a, row([0xd9dcd9])),
  'way/558279168': low(fromWest(206), 0x9a958a, [0x4a4238], 0x7a6a58, []),
  'way/558279171': west(217, 6.8, 0x7a9a6c, { wall: 0x86ab74, frame: 0x3f8fae, bands: 0xe3e2dc, shops: [0x33383a], awning: 0x85878a, boards: [{ from: 0, to: 1, y: 6.7, high: 0.5, fill: 0xd07a34 }, { from: 0.1, to: 0.5, y: 3, high: 0.8, fill: 0xe3e2dc }] }),
  'way/558279172': low(fromWest(231), 0x8f5444, [0x3f7a70, 0x5a4238], 0x9a5f48, [{ from: 0.3, to: 0.95, y: 3.2, high: 1.5, fill: 0x2f7f86 }], 1),
  'way/269778439': { height: 13.3, roof: 13.3, far: 0xb5554f, build: aks },
  'way/558279178': west(293, 6.6, 0x9a9488, { wall: 0xaaa498, frame: 0x59666c, shops: [0x2a3f46, 0x3f8fae], open: 1, boards: [{ from: 0.05, to: 0.7, y: 3, high: 1, fill: 0x5a4a3c }] }),
  'way/558279185': plot(6.9, 0xaea28c, arcade),
  'way/558203148': { height: 19.1, roof: 16.05, far: 0x94634e, build: supermarket },
  'way/558203147': shed(fromWest(347)),
  'way/558203149': low(fromWest(363), 0x9a9a92, [0x5a666a, 0x33383a], 0x6b6f70, []),
  'way/558203151': west(374, 6.7, 0xb58a78, { wall: 0xc49a86, frame: 0x4a5560, bands: 0x9a6f60, shops: [0x33383a, 0x7a4a38], awning: 0x7a766c, boards: [{ from: 0.1, to: 0.45, y: 3, high: 1, fill: RED }] }),
  'way/1014265357': west(393, 9.8, 0xb5715a, { wall: 0xc98f78, frame: 0x4a4238, bands: 0x9a5444, shops: [0x33383a] }),
  'way/558203156': low(fromWest(406), 0xa39c8a, [0x4a4238], 0x7a766c, []),
  'way/532857521': west(416, 9.8, 0x93b53f, { wall: 0xa6cb48, frame: 0x59666c, bands: 0x7f9f34, balcony: 0xd9dcd2 }),
  'way/558203159': wallish(fromWest(430), 0x8f877a),
  'way/558203160': west(440, 7, 0xb0aea6, { wall: 0xc3c1b9, frame: 0x2f9a58, bands: 0x9a978e, boards: [{ from: 0.05, to: 0.6, y: 0.9, high: 1.3, fill: 0xb5585a }] }),
  'way/558203161': west(449, 6.7, 0x7f9ac4, { wall: 0x8facd8, frame: 0x33383a, bands: 0xd3b58f, balcony: 0x59666c, shops: [0xd97a94, 0x33383a], open: 1, boards: [{ from: 0, to: 0.95, y: 6.2, high: 1.3, fill: 0xd3d6da }, { from: 0.05, to: 0.6, y: 3, high: 0.7, fill: 0xd9dcdc }] }),
  'way/558203166': latticeHouse(472), 'way/558203167': low(fromWest(481), 0xc9a088, [0x5a666a], undefined, []),
  'way/558203168': west(491, 6.8, 0xc9c4b8, { wall: 0xdcd8ce, frame: 0x7a6a4a, bands: 0x8f3a34, balcony: 0x7a6a4a }),
  'way/558203169': west(511, 6.8, 0xc6b5a4, { wall: 0xd6cdc0, frame: 0x6b7a5c, bands: 0xa8402c, balcony: 0x7a8a6c }),
  'way/558203170': plot(6.5, 0x9a4a3c, (kit) => {
    const side = fromWest(524);
    low(side, 0x8f5a48, [0x8f2f2c, 0x33383a, 0x2f7a5c, 0x33383a], 0x7a4a40, [{ from: 0.02, to: 0.24, y: 2.9, high: 1.3, fill: 0xc2262a }, { from: 0.27, to: 0.5, y: 2.9, high: 1.3, fill: 0xc2262a }, { from: 0.53, to: 0.72, y: 2.9, high: 0.8, fill: 0xb5367a }, { from: 0.76, to: 0.98, y: 2.9, high: 0.9, fill: 0x33383a }], 2).build(kit);
    openFrame(kit, 3.4, 6.5);
  }),
  'way/558190545': low(fromWest(556), 0x6f7a5c, [0x4a4238, 0x2f7a4c], 0x2f7a58, [], 1),
  'way/558190543': low(fromWest(570), 0x8a7a66, [0x5a4238, 0x6b4a38], 0x85878a, [{ from: 0.02, to: 0.4, y: 2.9, high: 1.2, fill: 0xdfe3df }, { from: 0.45, to: 0.95, y: 2.9, high: 1.2, fill: 0xd3c23a }]),
  'way/1014265344': west(585, 9.8, 0xbdab86, { wall: 0xcdbb94, frame: 0x59666c, bands: 0x9a4a3c, balcony: 0x8f7f5c, shops: [0x33383a], boards: row([0x2f8fb8]) }),
  'way/1014265345': west(593, 9.8, 0xc3bd9a, { wall: 0xd3cda8, frame: 0x7a4a30, bands: 0xe0dcc8, balcony: 0x8f8a5c, shops: [0x2f7a4c], open: -1, boards: [{ from: 0.05, to: 0.7, y: 3.1, high: 1.2, fill: 0xd9468f }] }),
  'way/558190541': wallish(fromWest(603), 0xa8503c),
  'way/1014265339': west(624, 6.6, 0xc9963a, { wall: 0xdba844, frame: 0x59666c, bands: 0x9a7a34 }),
  'way/558190539': low(fromWest(639), 0x7a9a86, [0x1f7a4c, 0x1f7a4c, 0x33383a], 0x6b8a94, [], 2),
  'way/558190540': west(637, 9.6, 0x6fd3b0, { wall: 0x7fe0bf, frame: 0x59666c }),
  'way/558190538': west(652, 6.4, 0x93b5c9, { wall: 0xa3c6da, frame: 0x59666c, bands: 0x6f8f9f }),
  'way/558190535': low(fromWest(664), 0x8a4638, [0x5a4238], 0x6b5448, [{ from: 0.1, to: 0.9, y: 3.2, high: 1.3, fill: 0x2f6fa5 }]),
  'way/558190533': low(fromWest(678), 0x94604c, [0x7a4a30, 0x33383a], 0x6b5448, [{ from: 0.1, to: 0.9, y: 2.9, high: 0.8, fill: RED }], 1),
  'way/558190532': west(722, 9.8, 0xd3d5d6, { wall: 0xe6e8e8, frame: 0x59666c, bands: 0x2f62a8, shops: [0x2f4a3f, 0x33383a], open: 1, boards: [{ from: 0.02, to: 0.98, y: 3.1, high: 1.3, fill: 0x2a6fb8, out: 0.5, title: 'আরোগ্য নিকেতন', color: '#ffffff' }] }),
  'way/558190478': west(737, 6.7, 0x9c9c96, { wall: 0xb0b0aa, frame: 0x6b4a3c, shops: [0x33383a, 0x5a7a2f], awning: 0x7a4a3c, boards: [{ from: 0.02, to: 0.45, y: 2.9, high: 0.8, fill: 0xe3e2dc }, { from: 0.55, to: 0.95, y: 3.1, high: 1.2, fill: 0x2f8fa5 }] }),
  'way/558190473': shed(fromWest(747)), 'way/558190475': shed(fromWest(755)),
  'way/558190479': shed(fromWest(780)),
  'way/558190823': low(fromWest(797), 0x5a4c3c, [0x33302c, 0x4a4238], 0x6b5f52, [{ from: 0.03, to: 0.4, y: 2.7, high: 1, fill: 0xd3c23a }], 1),
  'way/558190824': curved(812),
  'way/558190825': west(836, 6.9, 0xd0cfca, { wall: 0xe2e1dc, frame: 0x6b6f70, bands: 0xb5b3aa, balcony: 0xd9d8d2, shops: [0x2f5f6b, 0x4a5a5c, 0x33383a], open: 2, boards: [{ from: 0.35, to: 0.75, y: 3.1, high: 0.9, fill: 0x9cc6cc }] }),
  'way/558190826': low(fromWest(850), 0x7fb3ad, [0x5a8f8a, 0xc9c4b5], 0x8fb5b0, [{ from: 0.02, to: 0.98, y: 2.7, high: 1, fill: 0x3f8f86 }]),
  'way/558190827': plot(6.75, 0x6f9f4a, painCare),
  'way/558190830': low(fromWest(894), 0x7a4a3c, [0x8a4238, 0x5a5148], 0x7a6458, [], 1),
  'way/558190829': low(fromWest(910), 0x6b5a48, [0x4a4238, 0x33383a, 0x5a5148], 0x94604c, [{ from: 0.3, to: 0.6, y: 3.1, high: 1.4, fill: 0x8fb5b5 }], 1),
  'way/558190828': low(fromWest(922), 0xb5b3aa, [0x4a4238, 0xc9c4b5], 0x94604c, []),
  'way/558190833': low(fromWest(942), 0xb0aea6, [0x3f8a34, 0x2f5fa5, 0xb0483a], 0x85878a, [{ from: 0.02, to: 0.98, y: 2.9, high: 1.5, fill: GREEN, title: 'AKIJ BOARD', color: '#ffffff' }]),
  'way/558190834': low(fromWest(950), 0xb0aea6, [0xb0483a, 0xb0483a], 0x85878a, row([GREEN, 0xe3e2dc], 2.9, 1.4)),
  'way/558190835': low(fromWest(963), 0xb9b5ab, [0x33383a, 0x5a4a3c], 0x9a9a92, [{ from: 0.03, to: 0.97, y: 3.5, high: 1.6, fill: 0xd9417a, out: 0.1 }, { from: 0.05, to: 0.5, y: 2.6, high: 0.9, fill: 0xd9d9d0, title: 'লাভলী ফার্নিচার', color: '#5a4a3c' }], 1),
  'way/532693101': west(1005, 6.8, 0xc6c8c8, { wall: 0xd9dbdb, frame: 0x33383a, bands: 0x9aa0a2, shops: [0x33383a, 0x6fa594], open: 0, awning: 0x7a6a58, boards: [{ from: 0.05, to: 0.6, y: 3, high: 0.9, fill: 0xe3e2dc }] }),
  'way/558190845': low(fromWest(1032), 0x6f7478, [0x33383a], undefined, []),
  'way/558190842': shed(fromWest(1042)),
  'way/558190839': west(1088, 9.8, 0xc9c6bf, { wall: 0xdddad2, frame: 0x7a4a3c, bands: 0x8f5a4a, every: 2.4 }),
  'way/558190837': west(1111, 6.7, 0xb5b1a6, { wall: 0xc6c2b7, frame: 0x59666c }),
  'way/1173209989': west(1275, 6.8, 0x5f9fbd, { wall: 0x6fb5d3, frame: 0x59666c, bands: 0xd9dcdc, shops: [0x1f7a4c, 0x1f7a4c, 0xc9c4b5], open: -1, boards: [{ from: 0.05, to: 0.4, y: 2.9, high: 1.2, fill: 0xdfe3df }] }),
  'way/558190929': shed(fromWest(1328)), 'way/558190928': shed(fromWest(1348)),
  'way/1014275277': bare(6.2, fromWest(1393)), 'way/1014275276': shed(fromWest(1414)),
  'way/1014275275': west(1424, 6.7, 0x9a8f80, { wall: 0xaaa090, frame: 0x59666c, bands: 0x7a5a48, shops: [0x33383a], awning: 0x6b5f52 }),
  'way/558190935': west(1450, 6.8, 0x8f8776, { wall: 0x9c9484, frame: 0x2f7a63, shade: 0x857d6d, bands: 0x857d6d, shops: [0x33302c, 0x4a4238, 0x33383a], open: 2, awning: 0x6f6c66, boards: [{ from: 0.05, to: 0.25, y: 3.2, high: 0.9, fill: 0xd9dcdc }, { from: 0.4, to: 0.65, y: 3.2, high: 1, fill: 0x2b3f9a }, { from: 0.68, to: 0.92, y: 3.2, high: 1, fill: 0xb5a96b }] }),

  // East side
  'way/558235012': low(fromEast(36), 0x7a6a58, [0x4a4238], 0x6b6258, []),
  'way/558235010': low(fromEast(51), 0x8a7a66, [0x33302c, 0x5a5148], 0x6b6258, [], 1),
  'way/558235008': low(fromEast(63), 0x7f766a, [0x33302c], 0x2f7a4c, [{ from: 0.05, to: 0.95, y: 3.1, high: 1.5, fill: 0x8fb58a }], 0),
  'way/558235000': low(fromEast(77), 0x8a7a66, [0x4a4238, 0x33302c], 0x6b6258, row([0x2f5fa5, 0xb8323a]), 1),
  'way/558234975': west2(93), 'way/558234974': bare(6.2, fromEast(94)),
  'way/558234989': plot(6.6, 0x9c917f, (kit) => {
    const front = block({ side: fromEast(108), top: 6.6, wall: 0xaa9f8c, frame: 0x4a4238, bands: 0x7a7060, shops: [0x33302c], open: 0 })(kit);
    for (let u = 0; u + 0.3 <= front.length; u += 3) kit.box(front, u, u + 0.3, 0, 6.2, 1.2, 1.5, 0xc9763a);
    kit.box(front, 0, front.length, 3.2, 3.45, 0, 1.6, 0x857a68);
    kit.box(front, 0, front.length, 6.2, 6.6, 0, 1.7, 0x857a68);
  }),
  'way/558234988': bare(6.2, fromEast(122)),
  'way/558234987': plot(6.8, 0x4f4a42, (kit) => {
    const front = block({ side: fromEast(133), top: 6.8, wall: 0x5f594f, frame: 0x3a4a52, shops: [0x33302c, 0x4a4238], open: 0, boards: [{ from: 0, to: 1, y: 2.9, high: 1.2, fill: 0xd0cfc8 }] })(kit);
    for (let u = 0.3; u + 0.35 < front.length; u += 3.4) kit.box(front, u, u + 0.35, 6.8, 9.2, -0.7, -0.35, 0x6f6a60);
  }),
  'way/558234990': low(fromEast(151), 0xc9c6cf, [0x33383a, 0x5a666a], 0x6b6f70, [{ from: 0.02, to: 0.98, y: 2.8, high: 1.5, fill: 0xd3d0e0 }, { from: 0.1, to: 0.35, y: 3, high: 1.1, fill: 0x6b4a9a, out: 0.34 }]),
  'way/558234999': east(166, 6.7, 0xc9c8c2, { wall: 0xdad9d3, frame: 0x59666c, bands: 0xa9a79f, shops: [0x6b4a3c, 0x7a5444], open: -1, awning: 0x857d6d, boards: row([0x5a4a34, 0xb58a34], 2.9, 0.7) }),
  'way/1014493307': low(fromEast(187), 0xb9b7ae, [0x33383a, 0x6b4a3c], 0x6b6f70, [{ from: 0.1, to: 0.9, y: 2.9, high: 1.2, fill: 0x4a4a9a }]),
  'way/558233452': east(203, 9.9, 0x4f93b5, { wall: 0x5fa6c9, frame: 0x59666c, bands: 0x3f7a9a, balcony: 0x4a6a7a, shops: [0x33383a, 0x2f6fa5, 0x33383a], open: 0, awning: 0x7a766c, boards: [{ from: 0.02, to: 0.5, y: 3, high: 1.1, fill: 0x1f6b45 }, { from: 0.54, to: 0.74, y: 4.4, high: 1.4, fill: 0xd8c23a }] }),
  'way/558233451': low(fromEast(215), 0x9a958a, [0x4a4238], 0x7a766c, [{ from: 0.05, to: 0.95, y: 2.9, high: 2.4, fill: 0xb5393a }]),
  'way/558233450': low(fromEast(226), 0x5a5a4a, [0x33302c], 0x4a5a48, [], 0),
  'way/558231064': plot(6.95, 0x93897a, petalHouse),
  'way/558231068': low(fromEast(270), 0x8f8a7c, [0x5a5148], 0x7a766c, [], 0),
  'way/558231116': east(304, 13, 0xc6c7c0, { wall: 0xdadbd4, frame: 0x2f9a78, bands: 0xa9aaa2, balcony: 0x857d6d, shops: [0x2f6fa5, 0x33383a], open: 1, boards: row([0x2a5f9a, 0xd9dcdc], 3, 0.9) }),
  'way/558231121': east(331, 6.8, 0x7fa53a, { wall: 0x93bd46, frame: 0x7a3438, shade: 0x6f9434, shops: [0x33383a], open: 0, boards: [{ from: 0.1, to: 0.9, y: 2.9, high: 1, fill: 0xb8262b }] }),
  'way/558231120': { height: 19.1, roof: 16, far: 0xb0aba2, build: (kit) => {
    unfinished(16, fromEast(343), false)(kit);
    const flank = looking(kit, ...UP);
    kit.pane(flank, 0, flank.length, 0.1, 15.8, 0.16, 0xd9d8d2, 'plaster');
    for (const y of [4.2, 7.3, 10.4, 13.5]) kit.pane(flank, flank.length * 0.55, flank.length * 0.7, y, y + 1.3, 0.2, 0x3f8fae);
  } },
  'way/558231132': plot(12.8, 0xa9a79f, (kit) => {
    const front = block({ side: fromEast(365), top: 12.8, wall: 0xb9b7ae, frame: 0x4a5560, bands: 0x857d6d, balcony: 0x5f6a6c, shops: [0x33383a, 0x4a4238], open: 1 })(kit);
    boards(kit, front, [{ from: 0, to: 0.6, y: 2.8, high: 1.6, fill: 0x9bc23a }, { from: 0.65, to: 0.95, y: 3, high: 0.9, fill: 0x2f6f5c }]);
  }),
  'way/558231134': low(fromEast(381), 0xa8443a, [0xa8443a, 0x5a5148], 0x33383a, [], 1),
  'way/558231135': east(395, 6.8, 0xbdbcb4, { wall: 0xcfcec6, frame: 0x59666c, bands: 0x9a978e, balcony: 0x3f7a86 }),
  'way/558231157': plot(9.8, 0xc9807c, premier),
  'way/558224435': plot(19, 0xd3d4d3, whiteTower),
  'way/558224441': plot(9.9, 0xc9cbca, (kit) => {
    const front = block({ side: fromEast(530), top: 9.9, wall: 0xdcdedd, frame: 0x33383a, bands: 0xb5b8b8 })(kit);
    kit.pane(front, front.length * 0.1, front.length * 0.9, 4, 9, 0.16, 0x24282c, 'plaster');
    for (let y = 4.4; y < 9; y += 0.6) kit.pane(front, front.length * 0.1, front.length * 0.9, y, y + 0.08, 0.18, 0x8f9496, 'plaster');
    kit.box(front, 0, front.length, 2.9, 3.9, 0, 0.35, 0xd6d8d8);
  }),
  'way/1173209978': low(fromEast(559), 0x9c9a92, [0x4a4238], 0x6b6f70, [], 0),
  'way/1014419359': plot(6.9, 0xbdbdb5, (kit) => {
    const front = block({ side: fromEast(574), top: 6.9, wall: 0xd0d0c8, frame: 0x59666c, parapet: 0 })(kit);
    kit.box(front, 0, front.length, 6.6, 7.4, -1, 1.4, 0x5f5f58);
    kit.pane(front, 0.4, front.length - 0.4, 4.1, 5.9, 0.16, 0x4f7a63);
    kit.box(front, 0, front.length, 3.2, 3.5, 0, 0.5, 0x857d6d);
  }),
  'way/558224473': plot(7.2, 0x9aa5ae, (kit) => {
    const front = block({ side: fromEast(590), top: 7.2, wall: 0xaab5be, frame: 0x33383a })(kit);
    kit.box(front, front.length * 0.5, front.length, 3.2, 7.6, 0, 1.6, 0xc6ced3);
    kit.pane(front, front.length * 0.08, front.length * 0.42, 4, 6.4, 0.16, 0x24303a);
  }),
  'way/532856122': low(fromEast(607), 0x5a554c, [0x33302c, 0x4a4238], 0x4a4a46, [{ from: 0.05, to: 0.95, y: 2.8, high: 1, fill: 0x2a5f9a, title: 'ফারুক মটরস', color: '#ffffff' }], 0),
  'way/558224475': low(fromEast(620), 0xd3d6d6, [0x5a666a, 0x33383a], 0x6b6f70, [{ from: 0.1, to: 0.5, y: 2.8, high: 0.9, fill: 0x2a4f9a }]),
  'way/558224479': low(fromEast(633), 0x7a766c, [0x4a4238], 0x6b6258, []),
  'way/558224484': plot(13, 0xc3c6cc, (kit) => {
    const front = block({ side: fromEast(654), top: 13, wall: 0xd6d9df, frame: 0x4a5560, bands: 0x9a5f7f, shade: 0x9a5f7f, shops: [0x33383a, 0x5a7a86, 0x5a666a], open: 1, every: 3.4, boards: [{ from: 0.05, to: 0.45, y: 3, high: 0.8, fill: 0x8fc6d3 }] })(kit);
    for (const face of kit.faces) for (let u = 0.2; u + 0.15 < face.length; u += 0.9) kit.box(face, u, u + 0.15, 13.8, 14.6, -0.2, -0.06, WHITE);
    kit.box(front, 0, front.length, 14.6, 14.75, -0.24, 0, WHITE);
  }),
  'way/558224488': low(fromEast(677), 0xd0d3d6, [0x5a666a, 0x33383a], 0x6b5448, [{ from: 0.05, to: 0.95, y: 2.8, high: 0.8, fill: 0x33466b }], 1),
  'way/558224497': low(fromEast(710), 0x8f8a80, [0x33383a, 0xc9763a], 0x857d6d, [{ from: 0.1, to: 0.6, y: 3, high: 1.7, fill: 0xd3d6d6 }], 0),
  'way/558224501': low(fromEast(722), 0x7a7466, [0x2f6fa5, 0xc9763a], 0x6b6258, [], 1),
  'way/558224505': low(fromEast(737), 0x5a5448, [0x33302c, 0x4a4238], 0x4a4a46, [{ from: 0.1, to: 0.45, y: 2.9, high: 0.8, fill: 0x9ab53a }, { from: 0.5, to: 0.9, y: 2.9, high: 0.8, fill: 0x2b3f8f }], 2),
  'way/557340656': plot(18.85, 0x9c9e9c, greyTower),
  'way/557340660': low(fromEast(778), 0xb5b3aa, [0x33383a, 0x5a666a], 0x6b6f70, [{ from: 0.1, to: 0.6, y: 3, high: 1.4, fill: 0xd0b5b5 }]),
  'way/557340661': low(fromEast(800), 0x8a5f86, [0x7a4a7a, 0x5a5148], 0x6b6258, []),
  'way/557340662': east(815, 12.9, 0xc9cbca, { wall: 0xdddfde, frame: 0x2f8a9a, bands: 0xb0b3b2, balcony: 0xa9b0b0, shops: [0x33383a, 0x5a666a], open: 0, boards: [{ from: 0.05, to: 0.95, y: 3, high: 0.9, fill: 0xb5c6d3 }] }),
  'way/557340663': low(fromEast(839), 0x9a958a, [0x4a4238, 0x33383a, 0x5a666a], 0x857d6d, row([0xd8c23a, 0x2a5f9a]), 1),
  'way/269778443': low(fromEast(888), 0xb5c3cf, [0x33383a, 0x2f62a8, 0x5a666a], 0x857d6d, [{ from: 0.1, to: 0.3, y: 2.8, high: 0.8, fill: 0x2a4f9a }], 2),
  'way/1014493191': low(fromEast(985), 0x8a7a66, [0x5a5148, 0x4a4238], 0x7a766c, [], 1),
  'way/557340747': low(fromEast(1001), 0x9a8a5c, [0xd8a322, 0x2f62a8, 0xd8a322], 0x6b5448, [], -1),
};
function wallish(side: Side, color: number): Landmark { return { height: 2.4, roof: 2.45, far: color, build: wall(side, color, color, 'brick') }; }
/** A stained upper floor with blue shutters over dark shops. */
function west2(at: number): Landmark {
  return plot(6.7, 0xa39d90, house({ top: 6.7, wall: 0xb0aa9c, frame: 0x2f6fc0, bands: 0x7f796c, shops: [0x33302c, 0x4a4238], open: 1, awning: 0x6b6258, boards: [{ from: 0.05, to: 0.7, y: 3, high: 1.2, fill: 0x1f2226 }] }, fromEast(at)));
}
CHANCHRA_ROAD['way/558190845'] = { height: 3.9, roof: 3.25, far: 0x6f7478, build: sittingRoom };

// ---- Along the road, by distance from the end of Mujib Road; measured from the middle of the eastern carriageway ----

const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0, -421.5, 1210.1], [9.2, -424.2, 1218.9], [13.8, -426, 1223.2], [28.4, -429.4, 1237.4], [53.1, -437.2, 1260.7], [67.4, -440.4, 1274.7], [101.7, -450.7, 1307.5], [114.6, -454.2, 1319.9],
  [177.3, -470.6, 1380.3], [235.6, -486.6, 1436.5], [243.5, -488.7, 1444], [297.1, -503.3, 1495.6], [325, -511.4, 1522.3], [389.2, -530.3, 1583.7], [417.2, -537.1, 1610.8], [456.6, -547.7, 1648.8],
  [505.3, -562.4, 1695.2], [547.3, -578.6, 1734], [644.6, -617.6, 1823.1], [668.4, -627.2, 1844.9], [705.9, -642.8, 1878.9], [719.8, -649.2, 1891.3], [753.5, -666.3, 1920.3], [800.1, -696.5, 1955.9],
  [858.7, -732, 2002.5], [923, -773.6, 2051.6], [988.9, -815.3, 2102.5], [1003.5, -824.9, 2113.6], [1049.5, -853.3, 2149.7], [1109.8, -892.1, 2196], [1168.8, -932, 2239.4], [1216.3, -965.3, 2273.3],
  [1268.6, -1003, 2309.4], [1314.7, -1038.3, 2339.2], [1456, -1155, 2418.7], [1465, -1163.9, 2420.1],
];
/** 1 on the west side, -1 on the east. */
type Flank = 1 | -1;
type Spot = readonly [at: number, flank: Flank, away: number];

const place = (projection: GeoProjection) => {
  const origin = projection.project(23.166704, 89.209393);
  return ([at, flank, away]: Spot): Point2D & { yaw: number } => {
    const i = Math.max(1, ROAD.findIndex(([s]) => s >= at));
    const [[s0, x0, z0], [s1, x1, z1]] = [ROAD[i - 1], ROAD[i]];
    const [t, dx, dz] = [(at - s0) / (s1 - s0), (x1 - x0) / (s1 - s0), (z1 - z0) / (s1 - s0)];
    return { x: origin.x + x0 + (x1 - x0) * t - dz * flank * away, z: origin.z + z0 + (z1 - z0) * t + dx * flank * away, yaw: Math.atan2(dx, dz) };
  };
};

interface Extra { id: string; from: number; to: number; flank: Flank; away: number; deep: number; landmark: Landmark }
const kerb = (id: string, from: number, to: number, flank: Flank, far: number, make: (side: Side) => Landmark['build'], { height = 2.2, deep = 0.35, away = flank === 1 ? 14.3 : 6.15, roof }: { height?: number; deep?: number; away?: number; roof?: number } = {}): Extra =>
  ({ id: `chanchra-road/${id}`, from, to, flank, away, deep, landmark: { height, far, roof, build: make(flank === 1 ? fromWest(from) : fromEast(from)) } });
const stall = { height: 2.7, deep: 2.2 };
const shop = { height: 3.4, deep: 4.5, roof: 3.45 };
const back = { away: 15 };
const shops = (wallColor: number, shut: number[], awning: number, list: Boards, open = -1) => (side: Side) => low(side, wallColor, shut, awning, list, open).build;

const EXTRAS: readonly Extra[] = [
  kerb('fence', 256, 264, -1, 0x6b7a70, (side) => wall(side, 0x7a8a80, 0x5a665f, 'tin')),
  kerb('pale-wall', 274, 289, -1, 0xb5b0a4, (side) => wall(side, 0xc3beb2, 0xa39e92, 'plaster')),
  kerb('old-wall', 406, 430, -1, 0x857d6d, (side) => wall(side, 0x94897a, 0x7a7060, 'plaster', 0xc9c1ae)),
  kerb('west-wall', 454, 463, 1, 0x9a8a78, (side) => wall(side, 0xa99a86, 0x857866, 'plaster')),
  kerb('tree-stalls', 534, 539, 1, 0x2f7a58, (side) => stallRow(side, [0x2f7a58, 0x3f8a6c]), stall),
  kerb('brick-wall', 612, 619, 1, 0x94503f, (side) => wall(side, 0xa3563f, 0x8a4636, 'brick')),
  kerb('kiosk', 688, 694, 1, 0xa83a34, (side) => stallRow(side, [0x9a4a3c, 0x6b6258]), stall),
  kerb('police-wall', 863, 867.5, -1, 0x3f6fae, (side) => wall(side, 0x4a7fc0, 0xd3d6da, 'plaster')),
  kerb('east-shops-1', 912, 926, -1, 0x7a4a40, shops(0x7a6458, [0x9a3a34, 0x8f3f38], 0x5a5148, [{ from: 0.02, to: 0.98, y: 2.8, high: 0.9, fill: 0x2f6f4c }]), shop),
  kerb('east-shops-2', 927, 941, -1, 0x7a5a48, shops(0x8a6a58, [0x4a4238, 0x9a3a34, 0x33383a], 0x85604f, [], 2), shop),
  kerb('east-shops-3', 943, 956, -1, 0x6f6658, shops(0x7a7060, [0x33302c, 0x5a5148], 0x6b6258, row([0x2a5f9a, 0xd8c23a]), 1), shop),
  kerb('sand-east', 1048, 1051.4, -1, 0xb3aca0, sand, { height: 1.6, deep: 3.4 }),
  kerb('sand-west', 1060, 1063.4, 1, 0xb3aca0, sand, { height: 1.6, deep: 3.4 }),
  kerb('bamboo-hut', 1067, 1073, 1, 0x6b5a40, timberShed, { height: 2.6, deep: 3 }),
  kerb('tank-wall-1', 1056, 1090, -1, 0x857d6d, (side) => wall(side, 0x8f8a7c, 0x7a7568, 'plaster')),
  kerb('tank-wall-2', 1096, 1108, -1, 0xb58a86, (side) => wall(side, 0xc9b5ad, 0xa8544a, 'plaster'), { away: 6.4 }),
  kerb('tank-wall-3', 1108.5, 1126, -1, 0xb58a86, (side) => wall(side, 0xc9b5ad, 0xa8544a, 'plaster'), { away: 6.4 }),
  kerb('school-gate', 1096, 1103, 1, 0x4a86b0, (side) => wall(side, 0x5a96c0, 0xe3e2dc, 'plaster')),
  kerb('fish-gate', 1128, 1139, 1, 0xd0cfc8, archGate, { height: 5, deep: 0.8 }),
  kerb('cable-wall', 1158, 1183, 1, 0xb3282c, cableWall),
  kerb('corner-shop', 1190, 1202, 1, 0xb0a08c, shops(0xb5a08c, [0xa39880, 0x8f8670], 0x5a5f62, [{ from: 0, to: 0.55, y: 3, high: 0.9, fill: 0xd9dcdc }, { from: 0.55, to: 1, y: 3.2, high: 1.3, fill: 0xc2262a }]), { ...shop, ...back }),
  kerb('workshop', 1206, 1218, 1, 0xc3c6c3, shops(0xd3d6d3, [0x33383a, 0x33302c], 0xc3c6c3, [{ from: 0.02, to: 0.98, y: 3.1, high: 1.1, fill: 0xdfe6df }, { from: 0.1, to: 0.5, y: 3.4, high: 0.5, fill: 0x2f9a5c, out: 0.34 }], 0), { ...shop, ...back }),
  kerb('kixx', 1222, 1236, 1, 0xb5b8b8, shops(0x6f7478, [0x24282c, 0x24282c, 0xc3c6c6], 0x3a3f42, [{ from: 0.01, to: 0.45, y: 3, high: 1.3, fill: 0xdadedf, title: 'Kixx', color: '#1f6fa5' }, { from: 0.5, to: 0.99, y: 3, high: 1.3, fill: 0xdadedf }], 1), { ...shop, ...back }),
  kerb('tin-sheds', 1239, 1256, 1, 0x7a7470, shops(0x7a7060, [0x33302c, 0x5a5148, 0x33383a], 0x85807a, [{ from: 0.4, to: 0.95, y: 3, high: 0.9, fill: 0x2b3f9a }], 2), { ...shop, ...back }),
  kerb('east-hut', 1322, 1330, -1, 0x7aa5a5, shops(0x8fbdbd, [0x6fa5a5], 0x7a5f44, []), { ...shop, deep: 3 }),
  kerb('palm-stall', 1303, 1310, 1, 0x7a6a50, (side) => stallRow(side, [0x2f6fa5, 0x6b6258]), { ...stall, ...back }),
  kerb('tillers-1', 1366, 1384, 1, 0xb3282c, tillers, { height: 1.3, deep: 2 }),
  kerb('tillers-2', 1403, 1412, 1, 0xb3282c, tillers, { height: 1.3, deep: 2 }),
  kerb('tillers-3', 1430, 1445, 1, 0xb3282c, tillers, { height: 1.3, deep: 2 }),
  kerb('rust-hoarding', 1420, 1426, -1, 0x8a4a34, (side) => (kit) => {
    const face = looking(kit, ...side);
    kit.slab(kit.outline, 0, 0.2, 0x7a7266, 'plaster', false);
    for (const u of [0.4, face.length - 0.6]) kit.box(face, u, u + 0.2, 0, 2, -0.3, -0.1, 0x4a4238);
    kit.box(face, 0, face.length, 2, 5.6, -0.25, -0.1, 0x9a4f36, 'tin');
  }, { height: 5.6 }),
];

const line = (flank: Flank, ...at: number[]): Spot[] => at.map((s) => [s, flank, flank === 1 ? 13.7 : 5.35]);
/** Poles with wires between them, each row drawn along with the thing it is named after. */
const LINES: Record<string, readonly Spot[]> = {
  fence: line(-1, 153, 184, 210, 242, 265), 'pale-wall': line(-1, 265, 292, 318, 345, 372), 'old-wall': line(-1, 372, 399, 426, 446), 'west-wall': line(1, 372, 400, 428, 455, 482, 509),
  'tree-stalls': line(1, 509, 536, 561, 588), 'brick-wall': line(1, 588, 615, 642, 669), kiosk: line(1, 669, 696, 722, 744), 'police-wall': line(-1, 770, 797, 824, 848, 875, 902),
  'east-shops-2': line(-1, 902, 929, 957, 984), 'tank-wall-1': line(-1, 1040, 1067, 1094), 'fish-gate': line(1, 1075, 1100, 1125, 1152), 'cable-wall': line(1, 1152, 1179, 1204), kixx: line(1, 1204, 1231, 1257, 1284),
  'tillers-1': line(1, 1326, 1353, 1380, 1400), 'tillers-3': line(1, 1400, 1427, 1450),
};
export const chanchraRoadPoles = (projection: GeoProjection) => Object.values(LINES).flat().map((pole) => ({ ...place(projection)(pole), at: pole.join(' ') }));

export function chanchraRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return EXTRAS.map(({ id, from, to, flank, away, deep, landmark }) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    const outline = (flank === 1 ? corners : corners.reverse()).map(spot).map(({ x, z }) => ({ x, z }));
    const poles = LINES[id.slice('chanchra-road/'.length)];
    if (!poles) return { id, landmark, outline };
    // Where two groups meet, only the first puts up the pole
    const there = poles.flatMap((pole, n) => (standing.has(String(pole)) ? [n] : []));
    for (const pole of poles) standing.add(String(pole));
    return { id, outline, landmark: { ...landmark, build: (kit: LandmarkKit) => {
      landmark.build(kit);
      hangWires(kit, poles.map(spot), poles.slice(1).map((_, n) => [n, n + 1] as const), there);
    } } };
  });
}

type Tree = readonly [at: number, flank: Flank, away: number, kind: TreeKind, size: number];
const KINDS: TreeKind[] = ['mango', 'rain', 'neem', 'mango', 'coconut'];
const green = (from: number, to: number, flank: Flank, step = 9): Tree[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) =>
  [from + i * step, flank, (flank === 1 ? 17.4 : 9) + (i * 7 % 4), KINDS[(i * 3 + Math.round(from)) % 5], 0.95 + (i * 3 % 5) * 0.09]);
/** Trees on the strip of bank between the kerb and the ponds. */
const bank = (from: number, to: number): Tree[] => green(from, to, -1, 12).map(([at, flank, , kind, size]) => [at, flank, 6.7, kind, size * 0.85]);
const palms = (flank: Flank, ...at: number[]): Tree[] => at.map((s, i) => [s, flank, (flank === 1 ? 17 : 9) + (i % 3), 'coconut', 1 + (i % 3) * 0.1]);
const TREES: readonly Tree[] = [
  [114, -1, 8.6, 'mango', 1.1], ...palms(-1, 230, 258), ...green(262, 290, -1, 9), ...green(404, 444, -1, 8), ...palms(1, 252), ...green(385, 387, 1, 12), [424, 1, 18, 'mango', 1], [459, 1, 19, 'mango', 1.1],
  ...green(533, 541, 1, 7), ...green(548, 566, -1, 9), ...green(608, 634, 1, 9), ...palms(1, 630), [668, -1, 9, 'neem', 1], ...green(684, 712, 1, 9), ...green(688, 704, -1, 8),
  [768, 1, 18, 'mango', 1.25], [785, 1, 17, 'mango', 1.2], ...green(820, 828, 1, 8), [861, 1, 17.5, 'mango', 1.3], ...green(863, 865, -1, 10), ...palms(1, 930, 966, 996, 1016), ...bank(958, 976),
  ...green(1014, 1026, 1, 9), ...green(1050, 1082, 1, 10), ...green(1144, 1156, 1, 10), ...bank(1154, 1162),
  ...palms(1, 1292, 1298, 1305, 1313), ...green(1318, 1362, 1, 12), ...bank(1372, 1412), ...palms(1, 1388, 1416, 1434),
];
export function chanchraRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number; at: string })[] {
  const spot = place(projection);
  return TREES.map(([at, flank, away, kind, size]) => ({ ...spot([at, flank, away]), kind, size, at: `${at} ${flank}` }));
}

/** The planted trees above are all there are along this road. */
export function chanchraRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const points = Array.from({ length: 142 }, (_, i) => spot([16 + i * 10, 1, 3.9]));
  const [left, right] = [Math.min(...points.map((p) => p.x)) - 17, Math.max(...points.map((p) => p.x)) + 17];
  const [top, bottom] = [Math.min(...points.map((p) => p.z)) - 17, Math.max(...points.map((p) => p.z)) + 17];
  return (x, z) => x > left && x < right && z > top && z < bottom && points.some((p) => Math.hypot(p.x - x, p.z - z) < 16);
}

// ---- The divider ----

/** Where it runs, between the openings at side roads. */
const DIVIDER: readonly (readonly [from: number, to: number])[] = [
  [33, 61], [74, 94], [109, 168], [184, 235], [251, 288], [304, 312], [318, 382], [406, 444], [456, 472], [636, 742], [872, 946], [962, 990], [1012, 1098], [1150, 1282], [1302, 1332],
];
/** Clear ground between the two carriageways, which begins 3.35 m from the middle of the eastern one. */
const GAP: readonly (readonly [at: number, wide: number])[] = [
  [32, 1.8], [52, 1], [64, 1.6], [96, 0.85], [108, 0.65], [140, 0.8], [180, 1.1], [220, 0.95], [280, 1.2], [300, 1], [316, 0.55], [350, 0.45], [396, 0.05], [416, 0.45], [444, 0.15], [456, 0.4], [496, 0.2],
  [616, 0.05], [640, 0.5], [664, 1], [700, 0.95], [736, 0.4], [748, 0.9], [848, 1.45], [900, 1.2], [990, 1.05], [1004, 0.65], [1048, 1.4], [1088, 1.05], [1108, 1.55], [1140, 1], [1176, 0.6], [1216, 1.85],
  [1256, 1.35], [1268, 1.8], [1288, 1.4], [1316, 1.85], [1332, 0.5], [1340, 0],
];
const gap = (at: number): number => {
  const i = Math.max(1, GAP.findIndex(([s]) => s >= at));
  const [[s0, a], [s1, b]] = [GAP[i - 1], GAP[i]];
  return a + (b - a) * THREE.MathUtils.clamp((at - s0) / (s1 - s0), 0, 1);
};
const middle = (at: number): Spot => [at, 1, 3.35 + gap(at) / 2];
const lengths = ([from, to]: readonly [number, number], step: number): number[] => Array.from({ length: Math.floor((to - from) / step) }, (_, i) => from + (i + 0.5) * step);

/** JASHORE, one letter under the other, white on the black foot of each lamp. */
function pillarTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b1c1d';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = '#e8e8e4';
  ctx.font = '700 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [...'JASHORE'].forEach((letter, i) => ctx.fillText(letter, 32, 26 + i * 34));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One wing of a lamp, one metre to the unit, its root on the pole. */
function wing(inset: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.22 + inset, 0.3 + inset);
  shape.quadraticCurveTo(0.3 + inset, 1.5, 1.35 - inset, 2.35 - inset * 1.6);
  shape.quadraticCurveTo(1.45 - inset, 0.9, 0.5 + inset * 0.4, -0.1 + inset * 1.8);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 8);
}

export interface ChanchraDivider { group: THREE.Group; setNightMode(night: boolean): void; update(x: number, z: number): void }
/** A loose young crown one metre across: a few cards of leaves lit as one round shape. */
function youngCrown(): THREE.BufferGeometry {
  const random = seeded(4711);
  const [positions, normals, uvs, colors, index]: number[][] = [[], [], [], [], []];
  const [out, u, v, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < 16; i++) {
    const [y, turn] = [1 - 2 * (i + 0.5) / 16, i * 2.39996];
    out.set(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y));
    u.set(random() - 0.5, random() - 0.5, random() - 0.5).cross(out).normalize();
    v.crossVectors(out, u);
    const [size, base, shade] = [0.42 + random() * 0.18, positions.length / 3, 0.72 + (y + 1) * 0.14];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.copy(out).multiplyScalar(0.62).addScaledVector(u, a * size).addScaledVector(v, b * size);
      positions.push(p.x, p.y, p.z);
      normals.push(out.x * 0.7, out.y * 0.5 + 0.6, out.z * 0.7);
      uvs.push((a + 1) / 2, (b + 1) / 2);
      colors.push(shade, shade, shade);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  return geometry;
}

export function buildChanchraDivider(projection: GeoProjection, obstacles: ObstacleIndex, coconut: TreeModel, foliage: FoliageMaterials): ChanchraDivider {
  const spot = place(projection);
  const parts = new StreetInstances();
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const pole = new THREE.CylinderGeometry(1, 1, 1, 7);
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const young = youngCrown();
  const [rim, mesh] = [wing(0), wing(0.09)];
  const paint = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
  const glow = new THREE.MeshStandardMaterial({ color: 0xe8d5a8, roughness: 0.6, emissive: 0xffc070, emissiveIntensity: 0.12, side: THREE.DoubleSide });
  const letters = new THREE.MeshStandardMaterial({ map: pillarTexture(), roughness: 0.8 });
  const GREENS = [0xffffff, 0xe3f0c8, 0xd3e6c0, 0xf0f5d0, 0xd9807a, 0xe8f2d6];
  let n = 0;
  for (const run of DIVIDER) {
    for (const at of lengths(run, 2)) {
      const wide = Math.max(0.42, gap(at) - 0.06);
      const { x, z, yaw } = spot(middle(at));
      n++;
      parts.add('kerb', cube, paint, x, 0.26, z, wide, 0.56, 2.02, yaw, n % 2 ? 0xd3a01f : 0x26272a);
      if (wide > 0.55) parts.add('soil', cube, paint, x, 0.55, z, wide - 0.26, 0.04, 2.02, yaw, 0x7a6650);
    }
    for (const at of lengths(run, 6)) {
      const { x, z, yaw } = spot(middle(at));
      obstacles.addBox(x, z, Math.max(0.3, gap(at) - 0.1), 6, yaw, 0.6);
    }
    for (const at of lengths(run, 3)) {
      const [i, { x, z, yaw }] = [Math.round(at * 7.3), spot(middle(at))];
      const tall = 1.5 + (i % 5) * 0.28;
      if (i % 11 === 3) {
        parts.add('palm trunk', coconut.wood, foliage.wood, x, 0.5, z, 0.42, 0.3, 0.42, yaw + Math.PI / 2);
        parts.add('palm leaves', coconut.leaves, foliage.frond, x, 0.5, z, 0.42, 0.3, 0.42, yaw + Math.PI / 2);
        continue;
      }
      parts.add('trunk', pole, paint, x, 0.55 + tall / 2, z, 0.035, tall, 0.035, 0, 0x6b5a48);
      const width = 0.62 + (i % 4) * 0.1;
      parts.add('crown', young, foliage.leaf, x, 0.6 + tall, z, width, 0.95, width, i, GREENS[i % 6]);
      if (i % 3 !== 0) parts.add('crown', young, foliage.leaf, x + Math.sin(yaw) * 0.45, 0.25 + tall, z + Math.cos(yaw) * 0.45, width * 0.8, 0.65, width * 0.8, i * 2, GREENS[(i + 1) % 6]);
      if (i % 7 === 2) parts.add('bush', young, foliage.leaf, x + Math.sin(yaw) * 1.2, 0.95, z + Math.cos(yaw) * 1.2, 0.5, 0.5, 0.5, i, 0xe07aa6);
    }
    const count = Math.max(1, Math.round((run[1] - run[0]) / 32));
    for (let k = 0; k < count; k++) {
      const { x, z, yaw } = spot(middle(run[0] + 1.4 + k * (run[1] - run[0]) / count));
      parts.add('lamp foot', cube, letters, x, 1.4, z, 0.44, 1.75, 0.44, yaw);
      parts.add('lamp pole', pole, steel, x, 4.4, z, 0.065, 8.2, 0.065);
      parts.add('lamp knob', ball, paint, x, 8.55, z, 0.2, 0.2, 0.2, 0, 0xb5504a);
      for (const turn of [0, Math.PI]) {
        parts.add('wing rim', rim, steel, x, 5.9, z, 1, 1.05, 1, yaw + turn);
        parts.add('wing mesh', mesh, glow, x + Math.sin(yaw) * 0.02, 5.9, z + Math.cos(yaw) * 0.02, 1, 1.05, 1, yaw + turn);
        parts.add('wing mesh', mesh, glow, x - Math.sin(yaw) * 0.02, 5.9, z - Math.cos(yaw) * 0.02, 1, 1.05, 1, yaw + turn);
        parts.add('lamp arm', cube, steel, x + Math.cos(yaw + turn) * 0.8, 8.15, z - Math.sin(yaw + turn) * 0.8, 1.6, 0.05, 0.05, yaw + turn, undefined, 0, 0.12);
      }
    }
  }
  const group = parts.build('Chanchra Road divider');
  return {
    group,
    setNightMode: (night) => { glow.emissiveIntensity = night ? 1.1 : 0.12; },
    update: (x, z) => restrictInstances(group, x, z, 380),
  };
}
