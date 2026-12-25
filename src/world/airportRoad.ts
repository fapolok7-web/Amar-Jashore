import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { Landmark } from './landmarks';
import type { LandmarkKit } from './landmarkKit';
import { hangWires, looking, railing } from './daratana';
import { block, boards, type Block, type Side } from './jailRoadEast';
import { window } from './mujibRoad';
import { house, low, plot, stallRow, unfinished, wall } from './palbariRoad';

/**
 * From Arabpur to the airport, 3.7 km. No free street photograph of this road was found, so only the ground plans
 * (OpenStreetMap), the names of a few places and their positions are real; the looks of the houses are guesses in
 * the manner of the neighbouring roads. The gate, bridge and statue of the BAF Museum are modelled after photographs by
 * Srabony56 on Wikimedia Commons (5 July 2022, CC BY-SA 4.0).
 */
const [ROAD_SOUTH, ROAD_NORTH]: [Side, Side] = [[0, -1], [0, 1]];
const EAST: Side = [0.94, -0.34];
const DARK = 0x17191a;

type Look = Omit<Block, 'side' | 'frame' | 'top'> & { frame?: number };
const north = (top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, ROAD_SOUTH));
const south = (top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, ROAD_NORTH));

/** Quarters of the cantonment: cream plaster, maroon bands and sunshades, a flat roof with its water tank. */
const quarters = (top: number, side: Side): Landmark => plot(top, 0xcfc19b, (kit) => {
  const front = block({ side, top, wall: 0xd9cba4, frame: 0x7a2f2c, bands: 0x7a2f2c, shade: 0x7a2f2c, every: 3.8, parapet: 0.6 })(kit);
  kit.box(front, front.length * 0.45, front.length * 0.55, 0, top + 0.6, 0, 0.5, 0x7a2f2c);
  kit.pane(front, front.length * 0.46, front.length * 0.54, 0.1, 2.6, 0.52, DARK, 'plaster');
});

/** Trust Complex: shops, offices and the rooftop restaurant everybody knows. */
function trustComplex(kit: LandmarkKit): void {
  const top = 12.9;
  const front = block({ side: ROAD_SOUTH, top, wall: 0xd5d2c6, frame: 0x3a4a55, bands: 0x4a5c3a, every: 3.6, parapet: 0, shops: [0x5a666a, 0x33383a], open: 2, boards: [
    { from: 0.3, to: 0.7, y: 2.9, high: 1.2, fill: 0x2f4a2c, title: 'TRUST COMPLEX', color: '#f2ead0' }] })(kit);
  const L = front.length;
  kit.pane(front, L * 0.4, L * 0.6, 4.2, top - 0.4, 0.14, 0x2f5a6a);
  // The restaurant under its light roof
  for (const face of kit.faces) {
    railing(kit, face, 0.05, face.length - 0.05, top, -0.1, 0x3a3f42);
    for (let u = 0.3; u < face.length; u += 4) kit.box(face, u, u + 0.16, top, top + 2.9, -0.9, -0.74, 0x6b4a38);
  }
  kit.slab(kit.outline, top + 2.9, top + 3.05, 0x8a3f34, 'tin');
  boards(kit, front, [{ from: 0.28, to: 0.72, y: top + 1.7, high: 1.2, fill: 0x5a2a22, title: 'চিলেকোঠা', color: '#f6d98a', out: 0.1 }]);
}

/** Take Off Restaurant beside the runway. */
function takeOff(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 3.6, 0xdfe3e4, 'plaster', false);
  const front = looking(kit, 0.5, -0.87);
  const L = front.length;
  for (const face of kit.faces) {
    kit.box(face, -0.3, face.length + 0.3, 3.5, 3.8, -0.2, 0.7, 0x2a4f86);
    if (face !== front) for (let u = 0.8; u + 1.5 < face.length; u += 3) window(kit, face, u, 1, 1.5, 1.4, 0x3a4a55);
  }
  kit.pane(front, 0.4, L - 0.4, 0.2, 2.9, 0.03, 0x243840);
  for (let u = 0.4; u < L; u += (L - 0.8) / 6) kit.box(front, u - 0.05, u + 0.05, 0.2, 2.9, 0.02, 0.1, 0xe3e6e7);
  boards(kit, front, [{ from: 0.18, to: 0.82, y: 3.85, high: 1.3, fill: 0x2a4f86, title: 'TAKE OFF RESTAURANT', color: '#ffffff', out: 0.5 }]);
}

/** Two pillars and a beam with the name of Cantonment College. */
function collegeGate(kit: LandmarkKit): void {
  const face = looking(kit, ...ROAD_NORTH);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.1, 0x8f8a80, 'plaster', false);
  for (const u of [0, L - 1]) kit.box(face, u, u + 1, 0, 5, -0.7, 0, 0x7a2f2c);
  kit.box(face, -0.3, L + 0.3, 5, 6.3, -0.8, 0.1, 0xd9cba4);
  kit.sign(face, 0.3, L - 0.3, 5.1, 6.2, 0.12, { title: 'ক্যান্টনমেন্ট কলেজ, যশোর', color: '#6a1f1f', background: '#d9cba4' });
  for (let u = 1.1; u < L - 1; u += 0.3) kit.box(face, u, u + 0.05, 0.1, 2.3, -0.4, -0.35, 0x3a4630);
}

// ---- BAF Museum: gate, footbridge and statue ----

const MUSEUM_SIDE: Side = [0.563, 0.827];
const [WHITE, SKY] = [0xe6ecef, 0x9cc4e0];

/** Two white arcs passing each other over tall posts, the name hanging where they cross. */
function museumGate(kit: LandmarkKit): void {
  const face = looking(kit, ...MUSEUM_SIDE);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.12, 0xa5604a, 'brick', false);
  const arc = (centre: number, rx: number, ry: number, from: number, to: number, d: number, color: number) => {
    const edge = (thick: number) => Array.from({ length: 13 }, (_, i) => {
      const a = from + (to - from) * i / 12;
      return new THREE.Vector2(centre + Math.cos(a) * (rx - thick), Math.sin(a) * (ry - thick));
    });
    const shape = new THREE.Shape([...edge(0), ...edge(0.6).reverse()]);
    kit.plate(face, shape, d - 0.35, d, color);
    // The back is seen as well when leaving the museum
    const back = looking(kit, -MUSEUM_SIDE[0], -MUSEUM_SIDE[1]);
    const turned = new THREE.Shape([...edge(0), ...edge(0.6).reverse()].map(({ x, y }) => new THREE.Vector2(L - x, y)));
    kit.plate(back, turned, -0.02, 0, color);
  };
  const m = L * 0.52;
  arc(m, m, 8.4, Math.PI, Math.PI * 0.36, 0, WHITE);
  arc(m, L - m, 7.4, Math.PI * 0.64, 0, 0.4, SKY);
  const post = (u: number, height: number) => kit.box(face, u - 0.2, u + 0.2, 0, height, -0.3, 0.1, WHITE);
  for (const [u, h] of [[0.06, 3.7], [0.14, 5.4], [0.24, 7.4], [0.44, 9.4], [0.6, 9.4], [0.8, 6.6], [0.88, 5.2], [0.95, 3.4]]) post(L * u, h);
  for (const u of [0.44, 0.6]) kit.box(face, L * u - 0.35, L * u + 0.35, 9.4, 9.8, -0.4, 0.2, SKY);
  kit.box(face, L * 0.44, L * 0.6, 4.7, 5.9, -0.1, 0.12, 0x1c2430);
  kit.sign(face, L * 0.445, L * 0.595, 4.8, 5.8, 0.15, { title: 'BAF MUSEUM', color: '#f2f5f7', background: '#1c2430' });
  // Slatted fence between the posts, open in the middle
  for (const [u0, u1] of [[0.02, 0.44], [0.6, 0.98]]) for (let y = 0.4; y < 2.2; y += 0.35) kit.box(face, L * u0, L * u1, y, y + 0.1, -0.15, -0.08, 0x4a5458);
}

/** A white statue of a woman with a water pot, on a brick plinth. */
function statue(kit: LandmarkKit): void {
  const n = kit.outline.length;
  const c = kit.outline.reduce((sum, p) => ({ x: sum.x + p.x / n, z: sum.z + p.z / n }), { x: 0, z: 0 });
  kit.slab(kit.outline, 0, 1.1, 0x9a5f47, 'brick');
  const put = (shape: THREE.BufferGeometry, y: number, side = 0, out = 0, turn = 0) =>
    kit.geometry(shape, new THREE.Matrix4().makeRotationZ(turn).setPosition(c.x + side, y, c.z + out), 0xdedcd3);
  const robe = [[0.52, 0], [0.42, 0.5], [0.36, 1.1], [0.4, 1.6], [0.28, 2], [0.34, 2.4], [0.3, 2.7], [0.1, 2.85]].map(([r, y]) => new THREE.Vector2(r, y));
  put(new THREE.LatheGeometry(robe, 9), 1.1);
  put(new THREE.SphereGeometry(0.21, 9, 7), 4.12);
  put(new THREE.CylinderGeometry(0.08, 0.07, 0.95, 6), 4.1, 0.38, 0, -0.25);
  put(new THREE.CylinderGeometry(0.07, 0.08, 0.8, 6), 3.35, -0.42, 0, -0.45);
  put(new THREE.SphereGeometry(0.36, 9, 7).scale(1, 0.85, 1), 4.72, 0.3);
  put(new THREE.CylinderGeometry(0.24, 0.16, 0.22, 9), 5.08, 0.3);
}

/** Planked footbridge between turned white balusters, water below. */
function footbridge(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 0.06, 0x3f7378, 'plaster', false);
  const face = looking(kit, ...MUSEUM_SIDE);
  const m = face.length / 2;
  const depth = kit.faces.reduce((longest, f) => (f === face || Math.abs(f.nx * face.nx + f.nz * face.nz) > 0.7 ? longest : Math.max(longest, f.length)), 0);
  const steps = 12;
  // The deck rises towards the middle
  const deck = (i: number) => 0.35 + Math.sin(Math.PI * i / steps) * 1.1;
  for (let i = 0; i < steps; i++) {
    const [d0, d1] = [-depth * i / steps, -depth * (i + 1) / steps];
    const y = deck(i + 0.5);
    kit.box(face, m - 1.4, m + 1.4, y - 0.15, y, d1, d0, i % 2 ? 0x9a6a44 : 0x8c5f3c);
    for (const u of [m - 1.6, m + 1.45]) {
      kit.box(face, u, u + 0.18, y + 0.75, y + 0.9, d1, d0, WHITE);
      for (const k of [0.2, 0.7]) kit.box(face, u + 0.03, u + 0.15, y - 0.1, y + 0.75, d0 + (d1 - d0) * k - 0.07, d0 + (d1 - d0) * k + 0.07, WHITE);
    }
  }
  for (const d of [0, -depth + 0.5]) for (const u of [m - 1.85, m + 1.35]) kit.box(face, u, u + 0.5, 0, 1.9, d - 0.5, d, WHITE);
}

export const AIRPORT_ROAD: Record<string, Landmark> = {
  // North side of the bazaar at Arabpur
  'way/572772917': low(ROAD_SOUTH, 0x8f8a80, [0x33383a, 0x2f6a60], 0x5b6063, [{ from: 0.1, to: 0.8, y: 2.9, high: 0.9, fill: 0xb8323a }], 0),
  'way/572772918': low(ROAD_SOUTH, 0xa9a294, [0x4a4238], 0x6b5f52, [{ from: 0.05, to: 0.9, y: 2.9, high: 0.9, fill: 0x2a5f9a }]),
  'way/572772919': north(9.8, 0xb5a08c, { wall: 0xc7af96, frame: 0x4a3a30, balcony: 0x7a4a3c, bands: 0xe3d8c6, shops: [0x33383a], open: 0, boards: [{ from: 0.08, to: 0.92, y: 3, high: 1.1, fill: 0x7a2630, title: 'HANABI', color: '#ffe9c9' }] }),
  'way/572772920': north(9.6, 0xb5b3aa, { wall: 0xc3c0b6, frame: 0x59666c, bands: 0x8f8c84 }),
  'way/572772921': north(6.8, 0x7fa09c, { wall: 0x8fb5b0, frame: 0x4a5a58, balcony: 0xdfe5e2, shops: [0x5a666a, 0x33383a], awning: 0x6b6f70, boards: [{ from: 0.1, to: 0.5, y: 3.1, high: 0.9, fill: 0xd8b83a }] }),
  'way/572772922': north(9.8, 0xc6c2b2, { wall: 0xd6d2c0, frame: 0x6b4a38, bands: 0xa9a08a }),
  'way/572772923': north(9.6, 0xb08070, { wall: 0xc48f7e, frame: 0xdfe0da, bands: 0xe3d6cc, balcony: 0xe3d6cc }),
  'way/572772925': low(ROAD_SOUTH, 0x9a958a, [0x3a6f9a, 0x33383a], 0x7b6f66, [{ from: 0.05, to: 0.5, y: 2.9, high: 1, fill: 0x2f7a4c }, { from: 0.55, to: 0.95, y: 2.9, high: 1, fill: 0xc2303a }], 1),
  'way/572772926': { height: 12.4, roof: 9.35, far: 0x94634e, build: unfinished(9.3, ROAD_SOUTH, false) },
  'way/572772927': north(9.8, 0xc3c6c6, { wall: 0xd5d8d7, frame: 0x59666c, balcony: 0x6f8088, bands: 0xa9b0b2, shops: [0x33383a, 0x5a666a, 0x7a3a34], open: 1, awning: 0x5b6063, boards: [{ from: 0.05, to: 0.35, y: 3.1, high: 1, fill: 0x2f6fa5 }, { from: 0.4, to: 0.65, y: 3.1, high: 1, fill: 0xc9973a }] }),
  'way/572772901': low(ROAD_SOUTH, 0x857c6c, [0x5a4a3c, 0x33383a], 0x6b5f52, [{ from: 0.1, to: 0.6, y: 2.9, high: 0.9, fill: 0xb8323a }], 0),
  'way/572817049': low(ROAD_SOUTH, 0x8f8a7c, [0x4a5a66, 0x33383a], 0x7b6f66, []),
  'way/572817050': low(ROAD_SOUTH, 0x94604c, [0x5a666a], 0x6b5f52, [{ from: 0.1, to: 0.8, y: 2.9, high: 0.8, fill: 0x2f7a5c }], 1),
  // The cantonment
  'way/572817045': { height: 16.2, roof: 12.95, far: 0xc6c3b5, build: trustComplex },
  'way/572816504': quarters(12.9, EAST), 'way/572816505': quarters(6.7, EAST), 'way/572816503': quarters(6.7, EAST),
  'way/572816502': quarters(12.9, EAST), 'way/572816497': quarters(6.7, EAST),
  'way/562490083': quarters(3.6, ROAD_SOUTH), 'way/562490084': quarters(3.6, ROAD_SOUTH), 'way/562427615': quarters(6.7, ROAD_SOUTH), 'way/1064080944': quarters(6.7, ROAD_SOUTH),
  // Beside the airport
  'way/569242398': plot(6.6, 0xc9d3da, house({ top: 6.6, wall: 0xdbe3e8, frame: 0x2a4f86, bands: 0x7fa5c4, shade: 0x7fa5c4 }, EAST)),
  'way/568456816': plot(15.9, 0xc3ced5, house({ top: 15.9, wall: 0xd3dde3, frame: 0x2a4f86, bands: 0x7fa5c4, balcony: 0x5f7f98, every: 4 }, [-0.94, 0.34])),

  // South side, from the crossing
  'way/572817035': south(6.9, 0xbdb7a6, { wall: 0xcbc4b1, frame: 0x59666c, balcony: 0x8f989c, shops: [0x33383a, 0x5a666a], open: 1, awning: 0x5b6063, boards: [{ from: 0.05, to: 0.55, y: 3.1, high: 1, fill: 0xb8262b }] }),
  'way/572817036': low(ROAD_NORTH, 0x9a958a, [0x33383a, 0x4b6b85], 0x3f6f9a, [{ from: 0.1, to: 0.7, y: 2.9, high: 1, fill: 0x2a5f9a }], 0),
  'way/572817037': south(9.8, 0xa9b3a0, { wall: 0xbac6b0, frame: 0x4a5a48, balcony: 0xdfe3d8, bands: 0xdfe3d8, shops: [0x5a666a, 0x33383a, 0x2f6a60], open: 2, awning: 0x6b6f70, boards: [{ from: 0.04, to: 0.3, y: 3.1, high: 1, fill: 0xc9743a }, { from: 0.36, to: 0.62, y: 3.1, high: 1, fill: 0x2a5f8f }] }),
  'way/572817038': low(ROAD_NORTH, 0x857c6c, [0x4a4238, 0x33383a], 0x6b5f52, []),
  'way/572817039': south(6.7, 0xb5a078, { wall: 0xc7b084, frame: 0x5a4a3a, bands: 0xe3d3ab, shops: [0x5a4a3c, 0x33383a], awning: 0x7b6f66 }),
  'way/572817040': low(ROAD_NORTH, 0x9a958a, [0x33383a, 0x5a666a, 0x7a3a34], 0x5b6063, [{ from: 0.05, to: 0.28, y: 2.9, high: 1, fill: 0x2f7a4c }, { from: 0.34, to: 0.6, y: 2.9, high: 1, fill: 0xd8b83a }, { from: 0.68, to: 0.95, y: 2.9, high: 1, fill: 0x2a5f9a }], 3),
  'way/572817041': south(6.8, 0xb5b8b8, { wall: 0xc6c9c8, frame: 0x59666c, balcony: 0x7a4a3c, shops: [0x33383a, 0x5a666a] }),
  'way/572817042': south(12.8, 0xbdb7a6, { wall: 0xcbc4b1, frame: 0x59666c, balcony: 0x8f989c, bands: 0xa39c88 }),
  'way/572817044': south(6.7, 0xa9705c, { wall: 0xb97c66, frame: 0x4a3a34, bands: 0xe3d3c6, shops: [0x4a4238, 0x33383a] }),
  'way/572816499': quarters(16, ROAD_NORTH), 'way/1014580030': quarters(6.7, ROAD_NORTH), 'way/1014580031': quarters(9.8, ROAD_NORTH),
};

// ---- Along the kerb, by distance from the Arabpur crossing ----

const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0, -1724.1, -531.7], [38.2, -1761.9, -537.3], [94.8, -1817.7, -546.5], [153.5, -1876.4, -550.2], [164.8, -1887.6, -550.2], [196.7, -1919.5, -550.4], [298.6, -2021.5, -551.1], [381.8, -2101.3, -574.2], [418.7, -2135.2, -588.9],
  [2682.6, -4187.4, -443.5], [2946.8, -4416.4, -575.2],
];
/** 1 on the right of someone driving to the airport. */
type Flank = 1 | -1;
type Spot = readonly [at: number, flank: Flank, away: number];

const place = (projection: GeoProjection) => {
  const origin = projection.project(23.166704, 89.209393);
  return ([at, flank, away]: Spot): Point2D => {
    const i = Math.max(1, ROAD.findIndex(([s]) => s >= at));
    const [[s0, x0, z0], [s1, x1, z1]] = [ROAD[i - 1], ROAD[i]];
    const [t, dx, dz] = [(at - s0) / (s1 - s0), (x1 - x0) / (s1 - s0), (z1 - z0) / (s1 - s0)];
    return { x: origin.x + x0 + (x1 - x0) * t - dz * flank * away, z: origin.z + z0 + (z1 - z0) * t + dx * flank * away };
  };
};

/** Where the museum stands: the middle of its gate, and the turn that makes +z look at the road. */
export const MUSEUM = { x: -5710, z: -798, yaw: Math.atan2(0.563, -0.827) };
/** A spot in the museum grounds: `along` the road towards the west, `back` from the gate. */
export const museumSpot = (along: number, back: number): Point2D => ({
  x: MUSEUM.x + Math.cos(MUSEUM.yaw) * along - Math.sin(MUSEUM.yaw) * back,
  z: MUSEUM.z - Math.sin(MUSEUM.yaw) * along - Math.cos(MUSEUM.yaw) * back,
});

/** Kept free of crops. */
export const MUSEUM_GROUND: Point2D[] = [[-34, -4], [34, -4], [34, 58], [-34, 58]].map(([along, back]) => museumSpot(along, back));

interface Extra { id: string; landmark: Landmark; outline: (spot: (at: Spot) => Point2D) => Point2D[] }
const kerb = (id: string, from: number, to: number, flank: Flank, far: number, build: Landmark['build'], { height = 2.2, away = 6.4, deep = 0.35, roof }: { height?: number; deep?: number; away?: number; roof?: number } = {}): Extra => ({
  id: `airport-road/${id}`, landmark: { height, far, build, roof },
  outline: (spot) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    return (flank === 1 ? corners : corners.reverse()).map(spot);
  },
});
const museum = (id: string, along: number, back: number, width: number, depth: number, height: number, far: number, build: Landmark['build']): Extra => ({
  id: `airport-road/${id}`, landmark: { height, far, build },
  outline: () => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => museumSpot(along + u * width / 2, back + v * depth / 2)),
});

const EXTRAS: readonly Extra[] = [
  kerb('bazaar-stalls', 167, 185, -1, 0x6f6a60, stallRow(ROAD_NORTH, [0x3f7a6c, 0x6b6f70, 0x4a5f78]), { height: 2.7, deep: 2, away: 7.2 }),
  kerb('cantonment-wall-1', 226, 260, 1, 0xc6b991, wall(ROAD_SOUTH, 0xd3c59c, 0x7a2f2c, 'plaster')),
  kerb('cantonment-wall-2', 260.3, 294, 1, 0xc6b991, wall(ROAD_SOUTH, 0xd3c59c, 0x7a2f2c, 'plaster')),
  kerb('college-gate', 215, 227, -1, 0x9a6f5a, collegeGate, { height: 0.3, deep: 0.8, away: 8 }),
  kerb('college-wall', 228, 262, -1, 0xc6b991, wall(ROAD_NORTH, 0xd3c59c, 0x7a2f2c, 'plaster')),
  kerb('take-off', 2726, 2742, 1, 0xc3ccd3, takeOff, { height: 5.2, roof: 3.65, away: 13, deep: 9 }),
  museum('museum-gate', 0, 0, 28, 0.8, 0.3, 0xc9d3d9, museumGate),
  museum('museum-statue', -9, 9, 1.8, 1.8, 5, 0xcfccc2, statue),
  museum('museum-bridge', 0, 21, 9, 13, 0.1, 0x55797c, footbridge),
];

const LINES: Record<string, readonly Spot[]> = {
  'bazaar-stalls': [50, 74, 98, 123, 148.5, 174].map((at) => [at, 1, 5.7]),
  'cantonment-wall-1': [174, 200, 226, 252, 278, 304].map((at) => [at, 1, 5.7]),
};
export const airportRoadPoles = (projection: GeoProjection) => Object.values(LINES).flat().map((pole) => ({ ...place(projection)(pole), at: pole.join(' ') }));

export function airportRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return EXTRAS.map(({ id, landmark, outline }) => {
    const line = LINES[id.slice('airport-road/'.length)];
    if (!line) return { id, landmark, outline: outline(spot) };
    const there = line.flatMap((pole, n) => (standing.has(String(pole)) ? [n] : []));
    for (const pole of line) standing.add(String(pole));
    return { id, outline: outline(spot), landmark: { ...landmark, build: (kit: LandmarkKit) => {
      landmark.build(kit);
      hangWires(kit, line.map(spot), line.slice(1).map((_, n) => [n, n + 1] as const), there);
    } } };
  });
}
