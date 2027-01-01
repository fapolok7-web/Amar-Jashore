import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import type { Face, LandmarkKit } from './landmarkKit';
import { hangWires, hoarding, looking, railing } from './daratana';
import type { Side } from './jailRoadEast';
import { sheet } from './mujibRoad';
import { stallRow, unfinished, wall } from './palbariRoad';

/**
 * RN Road from Daratana to Monihar, 1.5 km. Ground plans and names come from OpenStreetMap; storeys, colours and signs
 * were read off street photographs on Mapillary by SamsulArafin (18 June 2025) and Shafayat_808 (5 April 2026),
 * CC BY-SA 4.0. Nothing of the photographs themselves is used. They were taken through a rainy windscreen, and nobody
 * photographed the last 150 m before Monihar: much of what stands there is a guess.
 */
/** The middle of the road, by distance from Daratana. */
const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0, 7.4, 3.2], [18.5, 13, 20.8], [25.8, 14.9, 27.9], [34.1, 17.2, 35.9], [41.1, 19.3, 42.5], [54.8, 26.1, 54.4], [71.2, 36.5, 67.1], [82.7, 45.5, 74.3], [86.4, 48.8, 75.9],
  [94.7, 56.4, 79.2], [158, 118.2, 93.2], [203.4, 162.5, 103], [225.2, 184.3, 104.2], [236, 195, 104.9], [245.3, 203.9, 107.6], [253.8, 211.3, 111.8], [262.3, 217.6, 117.5], [272.4, 224.5, 124.9],
  [291.4, 239.5, 136.6], [310.8, 255, 148.3], [329, 271.7, 155.5], [366.9, 309.4, 159.6], [400.8, 343.2, 161.6], [436.8, 379.2, 162.8], [509.7, 452.1, 162.5], [515.7, 458, 161.5], [520.7, 462.5, 159.3],
  [527, 468.1, 156.4], [561.5, 491.9, 131.5], [622.1, 534, 175.1], [638.3, 545.5, 186.5], [653.4, 556.3, 197.1], [688.8, 583.7, 219.5], [703, 595.5, 227.4], [719, 610.7, 232.5], [758.4, 649.1, 241.1],
  [778, 668.4, 244.9], [873.4, 761.8, 264.3], [919.3, 807.3, 270], [920.9, 808.9, 270.1], [936.4, 824.4, 269.1], [972.5, 860.4, 271.8], [1016.6, 902.9, 283.3], [1053.7, 937.5, 296.8], [1059.8, 943.2, 299],
  [1092.2, 972.9, 312], [1158.3, 1028.4, 347.9], [1166.3, 1034.8, 352.7], [1175.8, 1042.1, 358.8], [1248.7, 1095.9, 407.9], [1351.3, 1172.2, 476.5], [1424.8, 1226.5, 526], [1465.6, 1258.5, 551.4], [1489.9, 1276.8, 567.3],
];
/** 1 on the south side, -1 on the north. */
type Flank = 1 | -1;
type Spot = readonly [at: number, flank: Flank, away: number];
const stretch = (at: number) => {
  const i = Math.max(1, ROAD.findIndex(([s]) => s >= at));
  const [[s0, x0, z0], [s1, x1, z1]] = [ROAD[i - 1], ROAD[i]];
  return { x0, z0, t: at - s0, dx: (x1 - x0) / (s1 - s0), dz: (z1 - z0) / (s1 - s0) };
};
const place = (projection: GeoProjection) => {
  const origin = projection.project(23.166704, 89.209393);
  return ([at, flank, away]: Spot): Point2D & { yaw: number } => {
    const { x0, z0, t, dx, dz } = stretch(at);
    return { x: origin.x + x0 + dx * t - dz * flank * away, z: origin.z + z0 + dz * t + dx * flank * away, yaw: Math.atan2(dx, dz) };
  };
};
/** Which way a front looks at the road, by how far down it stands. */
const facing = (at: number, flank: Flank): Side => { const { dx, dz } = stretch(at); return [dz * flank, dx * flank]; };

// ---- Houses, drawn with few triangles: some two hundred of them stand shoulder to shoulder here ----

const [DARK, GLASS, BLUE_GLASS] = [0x17191a, 0x2a3f46, 0x2f5f86];
const [RED, WHITE, BLUE, GREEN, YELLOW] = [0xb8262b, 0xe3e2dc, 0x2a5f9a, 0x1f8a5c, 0xd8c23a];
/** In a row of shops: standing open with goods out front, or a lit window. */
export const [OPEN, SHOW] = [0, -1];

export interface Board { from: number; to: number; y: number; high: number; fill: number; out?: number; title?: string; ink?: string }
export interface Look {
  wall: number;
  frame?: number; glass?: number; every?: number; storey?: number;
  /** Windows one by one, in one strip along each floor, or all glass. */
  front?: 'single' | 'ribbon' | 'curtain';
  shade?: number; bands?: number;
  /** Balconies with a solid front, or with a railing. */
  rail?: number; bars?: number;
  cap?: number;
  shops?: number[]; awning?: number; boards?: Board[];
  /** Upright strips of colour: from, to (fractions of the front). */
  strips?: [number, number, number][];
  /** Signs standing out from the wall over the pavement: where, bottom, top. */
  blades?: [number, number, number, number][];
}
/** Rain, dust and sun on everything: paint some way towards the grey of the street. */
const worn = (color: number, by = 0.2) => new THREE.Color(color).lerp(new THREE.Color(0x8f8a7e), by).getHex();
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
export const sign = (title: string, fill: number, ink = '#ffffff', from = 0.06, to = 0.94, y = 3, high = 0.95): Board => ({ from, to, y, high, fill, title, ink });
/** Unlettered boards side by side. */
export const row = (fills: number[], y = 2.95, high = 0.85): Board[] => fills.map((fill, i) => ({ from: (i + 0.04) / fills.length, to: (i + 0.96) / fills.length, y, high, fill }));

export function put(kit: LandmarkKit, face: Face, list: readonly Board[]): void {
  for (const { from, to, y, high, fill: fresh, out = 0.3, title, ink = '#ffffff' } of list) {
    const fill = worn(fresh, 0.1);
    const [u0, u1] = [from * face.length, to * face.length];
    kit.box(face, u0, u1, y, y + high, out - 0.14, out, fill);
    if (title) kit.sign(face, u0 + 0.06, u1 - 0.06, y + 0.05, y + high - 0.05, out + 0.02, { title, color: ink, background: hex(fill), small: true });
  }
}

export function shopfronts(kit: LandmarkKit, face: Face, colors: readonly number[]): void {
  const count = Math.max(1, Math.round(face.length / 2.9));
  const bay = face.length / count;
  for (let i = 0; i < count; i++) {
    const [a, b, color] = [i * bay + 0.18, (i + 1) * bay - 0.18, colors[i % colors.length]];
    if (color === SHOW) kit.pane(face, a, b, 0.3, 2.6, 0.03, 0x4f6a72);
    else if (color === OPEN) {
      kit.pane(face, a, b, 0.12, 2.6, 0.03, DARK, 'plaster');
      kit.pane(face, a + 0.2, b - 0.2, 1.3, 2.1, 0.05, [0x8a5a3a, 0x5a6a8a, 0x8a8a5a][i % 3], 'plaster');
      if (bay > 2) kit.box(face, a + 0.2, b - 0.9, 0, 0.75, 0.1, 0.55, [0x7a4a38, 0x3f5f7a, 0x8a7a4a][(i + 1) % 3]);
    } else {
      kit.pane(face, a, b, 0.12, 2.6, 0.03, color, 'plaster');
      for (const y of [0.6, 1.1, 1.6, 2.1]) kit.pane(face, a, b, y, y + 0.06, 0.045, new THREE.Color(color).multiplyScalar(0.6).getHex(), 'plaster');
    }
    kit.box(face, Math.max(0, a - 0.32), a, 0, 2.9, 0, 0.1, 0xa9a396);
  }
  kit.box(face, 0, face.length, 2.6, 2.9, 0, 0.14, 0x4a4d4e);
}

function raise(kit: LandmarkKit, side: Side, top: number, look: Look): Face {
  const { frame = 0x59666c, glass = GLASS, every = 3, storey = 3.1, shade, bars } = look;
  const paint = worn(look.wall);
  const [bands, rail, cap = paint] = [look.bands, look.rail, look.cap].map((color) => (color === undefined ? undefined : worn(color)));
  kit.slab(kit.outline, 0, top, paint, 'plaster', false);
  const front = looking(kit, ...side);
  for (const face of kit.faces) {
    const L = face.length;
    const ahead = face === front;
    kit.box(face, 0, L, top, top + 0.8, -0.18, ahead && cap !== paint ? 0.12 : 0, cap);
    if (L < 1.6) continue;
    const turned = face.nx * side[0] - face.nz * side[1];
    for (let y = 3.4, floor = 0; y + 2 < top; y += storey, floor++) {
      if (bands !== undefined && turned > -0.5) kit.box(face, 0, L, y - 0.14, y + 0.14, 0, 0.14, bands);
      if (ahead && look.front === 'ribbon') {
        kit.pane(face, 0.3, L - 0.3, y + 0.8, y + 2.3, 0.04, glass);
        for (let u = 0.3 + 1.5; u < L - 0.5; u += 1.5) kit.pane(face, u, u + 0.07, y + 0.8, y + 2.3, 0.05, frame, 'plaster');
        kit.box(face, 0, L, y + 2.35, y + 2.5, 0, 0.35, shade ?? bands ?? frame);
      } else if (!(ahead && look.front === 'curtain')) {
        const count = Math.max(1, Math.round((L - 0.6) / (turned < -0.5 ? every * 1.4 : every)));
        for (let i = 0; i < count; i++) {
          const u = L * (i + 0.5) / count - 0.7;
          if (u < 0.1) continue;
          if (!ahead) {
            if (turned > -0.5) kit.pane(face, u - 0.08, u + 1.38, y + 0.82, y + 2.28, 0.025, frame, 'plaster');
            kit.pane(face, u, u + 1.3, y + 0.9, y + 2.2, 0.04, glass);
            continue;
          }
          kit.box(face, u - 0.07, u + 1.47, y + 0.83, y + 2.27, 0, 0.05, frame);
          kit.pane(face, u, u + 1.4, y + 0.9, y + 2.2, 0.06, glass);
          kit.pane(face, u + 0.68, u + 0.72, y + 0.9, y + 2.2, 0.07, frame, 'plaster');
          if (shade !== undefined) kit.box(face, u - 0.25, u + 1.65, y + 2.36, y + 2.46, 0, 0.5, shade);
          if ((i * 7 + floor * 3 + Math.round(L)) % 6 === 2 && rail === undefined && bars === undefined) kit.box(face, u + 0.2, u + 1, y + 0.2, y + 0.75, 0.05, 0.4, 0xd3d5d3);
        }
      }
      if (!ahead || (rail === undefined && bars === undefined)) continue;
      kit.box(face, 0, L, y - 0.14, y, 0, 0.95, bands ?? paint);
      if (rail !== undefined) kit.box(face, 0.04, L - 0.04, y, y + 0.85, 0.85, 0.95, rail);
      else {
        for (const h of [0.45, 0.9]) kit.box(face, 0.05, L - 0.05, y + h, y + h + 0.05, 0.86, 0.91, bars!);
        for (let u = 0.05; u < L; u += 1.2) kit.pane(face, u, u + 0.06, y, y + 0.9, 0.92, bars!, 'plaster');
      }
    }
  }
  const L = front.length;
  if (look.front === 'curtain') {
    kit.pane(front, 0.25, L - 0.25, 3.5, top - 0.2, 0.04, glass);
    for (let y = 3.5; y < top; y += storey / 2) kit.pane(front, 0.25, L - 0.25, y, y + 0.08, 0.06, frame, 'plaster');
    for (let u = 0.25; u < L; u += 1.6) kit.pane(front, u, u + 0.07, 3.5, top - 0.2, 0.06, frame, 'plaster');
  }
  for (const [from, to, color] of look.strips ?? []) kit.box(front, L * from, L * to, 3.4, top + 0.8, 0, 0.22, worn(color));
  if (look.shops) shopfronts(kit, front, look.shops);
  if (look.awning !== undefined) sheet(kit, front, 0, L, 2.6, 1.05, 3.2, 0, look.awning);
  put(kit, front, look.boards ?? []);
  for (const [u, y0, y1, color] of look.blades ?? []) kit.box(front, L * u, L * u + 0.14, y0, y1, 0.25, 1.15, worn(color, 0.1));
  // The black water tank no roof here is without
  if (top > 6 && L > 5) kit.geometry(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 8), kit.frame(front, L * 0.3, top + 0.75, -2.2), 0x1e2022);
  return front;
}

export type Extra = (kit: LandmarkKit, front: Face, side: Side) => void;
const made = (flank: Flank) => (at: number, top: number, look: Look, more?: Extra): Landmark => built(facing(at, flank), top, look, more);
export const built = (side: Side, top: number, look: Look, more?: Extra): Landmark => {
  return { height: top + 0.8, roof: top + 0.05, far: look.front === 'curtain' ? look.glass ?? GLASS : look.wall, build: (kit) => {
    const front = raise(kit, side, top, look);
    more?.(kit, front, side);
  } };
};
const [south, north] = [made(1), made(-1)];
const hut = (flank: Flank, at: number, paint: number, shops: number[], awning?: number, boards: Board[] = []) => made(flank)(at, 3.4, { wall: paint, shops, awning, boards });
const [S, N] = [1, -1] as const;

/** For houses on a corner, which show their best on more than one wall: those beside the front. */
const sides = (kit: LandmarkKit, front: Face, side: Side): Face[] => kit.faces.filter((face) => face !== front && face.length > 4 && face.nx * side[0] - face.nz * side[1] > -0.5);
/** A billboard on the roof. */
export const billboard = (fill: number, top: number, from = 0.1, to = 0.9, high = 3.4): Extra => (kit, front) =>
  hoarding(kit, front, front.length * from, front.length * to, top + 1.9, top + 1.9 + high, -0.4, fill);
/** Columns standing on the roof for the floor that may come one day. */
const columns = (top: number): Extra => (kit, front) => {
  for (let u = 0.3; u + 0.35 < front.length; u += 3.6) for (const d of [-0.5, -3.4]) kit.box(front, u, u + 0.32, top, top + 1.9, d, d + 0.32, 0x8d8a83);
};
/** Red lattice mast of a telephone company. */
const mast = (top: number, color = 0xb5483a): Extra => (kit, front) => {
  const [u, d, h] = [front.length * 0.6, -3.5, 13];
  for (const [a, b] of [[0, 0], [1.5, 0], [0, 1.5], [1.5, 1.5]]) kit.box(front, u + a, u + a + 0.1, top, top + h, d + b, d + b + 0.1, color);
  for (let y = top + 1.5; y <= top + h; y += 1.9) for (const b of [0, 1.5]) kit.box(front, u, u + 1.6, y, y + 0.08, d + b, d + b + 0.08, (y - top) % 3.8 < 1.9 ? color : 0xdadad4);
};

// ---- Buildings of their own kind ----

/** Hotel Magpie: peach storeys wrapped in ledges, one long window each, its name halfway up. */
const magpie = south(256, 21.6, { wall: 0xd6b08a, front: 'ribbon', bands: 0xe3c7a6, frame: 0x8f7a66, glass: 0x33474f, shops: [SHOW, OPEN, SHOW], awning: RED,
  boards: [sign('হোটেল ম্যাগপাই', 0x2459a8, '#ffffff', 0.18, 0.72, 11.4, 1.3), sign('pizzaology', 0xc2272d, '#ffffff', 0.04, 0.44, 3.05, 1.2), sign('vivo', 0x2f62c8, '#ffffff', 0.48, 0.68, 3.05, 1.1), { from: 0.71, to: 0.97, y: 3.05, high: 1.1, fill: 0x2f8a86 }],
  blades: [[0.96, 5, 9.5, 0x17191a]] }, (kit, front, side) => {
  for (const face of sides(kit, front, side)) {
    for (let y = 3.4; y + 2 < 21.6; y += 3.1) {
      kit.box(face, 0, face.length, y + 2.35, y + 2.5, 0, 0.35, 0xe3c7a6);
      kit.pane(face, 0.4, face.length - 0.4, y + 0.8, y + 2.3, 0.05, 0x33474f);
      for (let u = 1.9; u < face.length - 0.6; u += 1.5) kit.pane(face, u, u + 0.07, y + 0.8, y + 2.3, 0.06, 0x8f7a66, 'plaster');
    }
    shopfronts(kit, face, [SHOW, 0x5a666a]);
    put(kit, face, [{ from: 0.1, to: 0.9, y: 3, high: 0.9, fill: 0x2f8a86 }]);
  }
  railing(kit, front, 0.1, front.length - 0.1, 22.4, -0.1, 0xd9dcdc);
  for (const u of [0.2, 0.55]) kit.box(front, front.length * u, front.length * u + 0.08, 22.4, 27, -2, -1.92, 0x6b6f70);
});

/** The town's community centre and market: a hall behind tall pillars, its roof curving out over the steps. */
const townHall: Landmark = { height: 9.6, roof: 8.25, far: 0xb9bab4, build: (kit) => {
  const front = looking(kit, ...facing(341, S));
  const L = front.length;
  kit.slab(kit.outline, 0, 8.2, 0xc6c7c1, 'plaster', false);
  kit.pane(front, 0.5, L - 0.5, 0.6, 3.6, 0.04, 0x35505a);
  kit.pane(front, 0.5, L - 0.5, 4.6, 7.4, 0.04, 0x3a5a62);
  for (let u = 0.5; u < L; u += 1.9) kit.pane(front, u, u + 0.1, 0.6, 7.4, 0.06, 0xd9dad4, 'plaster');
  kit.box(front, 0, L, 3.7, 4.5, 0, 0.5, 0xd3d4ce);
  for (let u = 0.3; u + 0.5 < L; u += 4.2) kit.box(front, u, u + 0.5, 0, 8.3, 1, 1.5, 0xb0b1ab);
  for (const [d0, d1, y] of [[-3, -1, 9.2], [-1, 0.6, 8.9], [0.6, 1.6, 8.5], [1.6, 2.2, 7.9]]) kit.box(front, -0.2, L + 0.2, y - 0.4, y, d0, d1, 0xaeb0aa);
  for (const [d, y] of [[1.5, 0.18], [1, 0.36], [0.5, 0.54]]) kit.box(front, 0, L, 0, y, 0, d, 0xa39e92);
  put(kit, front, [sign('যশোর পৌর কমিউনিটি সেন্টার', 0xe6e6e0, '#8a2a2c', 0.2, 0.8, 4.65, 1)]);
  for (const u of [0.1, 0.5, 0.86]) kit.box(front, L * u, L * u + 1, 0.5, 1, 0.3, 0.8, 0xc9702f);
} };

/** Jess Tower: nine storeys of grey-brown concrete banded green, small blue windows, a mast on the roof. */
const jess = south(400, 28.2, { wall: 0x9a9184, bands: 0x4f8a6a, glass: BLUE_GLASS, frame: 0x6f6a60, every: 2.3, shops: [SHOW, OPEN, 0x5a666a], awning: 0x2f6f5c,
  boards: [sign('JESS TOWER', 0x1f5f4a, '#ffffff', 0.15, 0.85, 3.1, 1.3), ...row([RED, WHITE, 0x2f62c8], 4.7, 1)] }, mast(28.2));

/** A mosque over its own shops: pointed windows of green glass, scallops and domes along the roof, a banded minaret. */
const mosque = (at: number, flank: Flank, top: number, paint: number, { trim, tier, shops, title }: { trim: number; tier: number; shops: boolean; title: Board }): Landmark => ({
  height: top + 3, roof: top + 0.05, far: paint, build: (kit) => {
    const side = facing(at, flank);
    kit.slab(kit.outline, 0, top, paint, 'plaster', false);
    const front = looking(kit, ...side);
    for (const face of kit.faces) {
      const L = face.length;
      if (L < 2 || face.nx * side[0] - face.nz * side[1] < -0.5) continue;
      const count = Math.max(1, Math.min(7, Math.round(L / 3.6)));
      for (let y = shops ? 3.4 : 0.4; y + 2.6 < top; y += 3.2) {
        kit.box(face, 0, L, y - 0.1, y + 0.1, 0, 0.16, trim);
        for (let i = 0; i < count; i++) for (const [w, d, color] of [[1.1, 0.03, trim], [0.85, 0.06, 0x2f7a5c]] as const) {
          const u = L * (i + 0.5) / count;
          const arch = new THREE.Shape();
          arch.moveTo(u - w, y + 0.45); arch.lineTo(u + w, y + 0.45); arch.lineTo(u + w, y + 1.6);
          arch.quadraticCurveTo(u + w * 0.8, y + 2.3, u, y + 2.55 - d); arch.quadraticCurveTo(u - w * 0.8, y + 2.3, u - w, y + 1.6); arch.closePath();
          kit.plate(face, arch, d, d, color);
        }
      }
      kit.box(face, 0, L, top, top + 0.5, -0.2, 0.15, trim);
      for (let u = 0; u + 1.1 <= L; u += 1.4) kit.geometry(new THREE.SphereGeometry(0.5, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2), kit.frame(face, u + 0.55, top + 0.5, -0.1), trim);
    }
    const L = front.length;
    kit.geometry(new THREE.SphereGeometry(2, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), kit.frame(front, L * 0.45, top + 0.1, -4), trim);
    const shaft = new THREE.CylinderGeometry(0.75, 0.85, top + 7, 8);
    kit.geometry(shaft, kit.frame(front, L - 1.1, (top + 7) / 2, -1.1), 0xc9cac6);
    for (const y of [top + 1.6, top + 4, top + 6.6]) kit.geometry(new THREE.CylinderGeometry(0.8, 1.35, 0.6, 8), kit.frame(front, L - 1.1, y, -1.1), tier);
    kit.geometry(new THREE.ConeGeometry(0.85, 2, 8), kit.frame(front, L - 1.1, top + 8, -1.1), tier);
    if (shops) { shopfronts(kit, front, [OPEN, 0xa84a6a, OPEN]); sheet(kit, front, 0, L, 2.6, 1.05, 3.2, 0, 0x2f6fb5); }
    put(kit, front, [title]);
  } });

/** A small white temple: steps, a red-edged porch, a ribbed spire. */
const temple = (at: number, title?: Board): Landmark => ({ height: 9, far: 0xd9cfc0, build: (kit) => {
  const front = looking(kit, ...facing(at, S));
  const L = front.length;
  kit.slab(kit.outline, 0, 4.2, 0xe3dac9);
  for (let i = 0; i < 3; i++) {
    const u = L * (i + 0.5) / 3;
    const arch = new THREE.Shape();
    const w = L / 8;
    arch.moveTo(u - w, 0.4); arch.lineTo(u + w, 0.4); arch.lineTo(u + w, 2.1); arch.absarc(u, 2.1, w, 0, Math.PI, false); arch.closePath();
    kit.plate(front, arch, 0.03, 0.03, i === 1 ? 0x5a2a20 : 0x8a4a34);
  }
  kit.box(front, 0, L, 3.7, 4.3, -0.1, 0.5, 0xb5392f);
  kit.box(front, 0, L, 0, 0.35, 0, 0.9, 0xa39e92);
  const [u, d] = [L / 2, -Math.min(3, L / 2)];
  kit.geometry(new THREE.CylinderGeometry(1.3, 1.9, 1.6, 8), kit.frame(front, u, 5, d), 0xe3dac9);
  kit.geometry(new THREE.ConeGeometry(1.4, 3.2, 8), kit.frame(front, u, 7.4, d), 0xc9542f);
  kit.geometry(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5), kit.frame(front, u, 9.5, d), YELLOW);
  if (title) put(kit, front, [title]);
} });

const P = { old: 0xa39c8a, dirty: 0xb5b2a6, cream: 0xd6cba8, pale: 0xd0d1cb, grey: 0xa9aaa5, brick: 0x94503f };

export const RN_ROAD: Record<string, Landmark> = {
  // ---- South side ----
  'way/1173189384': hut(S, 52, 0x5f7a6a, [OPEN], 0x2f6fb5),
  'way/1013962325': hut(S, 76, 0xd9dad6, [OPEN, 0x5a666a], 0x2f6fc8, row([WHITE, BLUE])),
  'way/1173189385': hut(S, 96, 0x8a7a66, [OPEN, 0x4a4238, OPEN], 0x7a6a58, row([YELLOW, WHITE, RED])),
  'way/1173189386': south(112, 6.5, { wall: P.old, bars: 0x4a4238, shops: [OPEN, OPEN, 0x7a3a30], awning: 0x85604f, boards: row([WHITE, YELLOW, 0x2f8a86]) }),
  'way/575183965': { height: 9.6, roof: 6.5, far: P.grey, build: (kit) => {
    const side = facing(135, S);
    const front = raise(kit, side, 6.5, { wall: 0x9a958a, shade: 0x857d6d, shops: [OPEN, 0x33383a, OPEN, 0x5a4238], awning: 0x8a7a66, boards: row([WHITE, RED, YELLOW, BLUE, WHITE]) });
    for (let u = 0.2; u + 0.4 < front.length; u += 3.6) for (const d of [-0.5, -4]) kit.box(front, u, u + 0.35, 6.5, 9.4, d, d + 0.35, 0x8d8a83);
    kit.box(front, 0, front.length, 9.4, 9.65, -4.2, 0.3, 0x9c988e);
  } },
  'way/1014286752': hut(S, 149, 0x8fa3b5, [OPEN, 0x5a666a], 0x7a766c, row([BLUE, WHITE])),
  'way/1014286753': south(159, 6.4, { wall: 0x8fa3b5, frame: 0x4a5a6a, rail: 0x4f7fb5, shops: [OPEN, 0x2f5f86], boards: row([0x2f62a8]) }),
  'way/532869037': south(174, 6.6, { wall: 0x93a8ba, frame: 0x4a5a6a, rail: 0xdfe5e8, shops: [OPEN, SHOW, 0x33383a, OPEN], awning: 0x6b7a86, boards: [sign('নিপুন রেডিও', 0xe3e2dc, '#b8262b', 0.1, 0.55), { from: 0.6, to: 0.95, y: 3, high: 0.95, fill: BLUE }], blades: [[0.95, 3.8, 8, 0x1f4f9a]] },
    (kit, front) => { for (let u = 0.3; u + 0.7 < front.length; u += 1.4) kit.pane(front, u, u + 0.7, 3.52, 4.15, 0.97, 0x3f72b0, 'plaster'); }),
  'way/1014286754': hut(S, 189, 0xc9cac6, [SHOW], undefined, row([0x2f62c8])),
  'way/1173189388': hut(S, 225, 0xb5b2a6, [SHOW, OPEN], 0x2f6fb5, [sign('pizzaology', 0xc2272d)]),
  'way/1173189389': hut(S, 235, 0xb5b2a6, [OPEN, SHOW], undefined, row([YELLOW, 0x17191a])),
  'way/1013962341': magpie,
  'way/1013962340': south(270, 15.8, { wall: 0xc3a98c, front: 'curtain', glass: BLUE_GLASS, frame: 0xb9c3c6, shops: [SHOW], boards: [sign('SONY', 0x17191a), { from: 0.05, to: 0.95, y: 4.3, high: 1, fill: 0xb5367a }], blades: [[0.9, 5.5, 10, RED]] }),
  'way/1064080912': hut(S, 283, 0x6f8f8c, [OPEN, 0x2f7a7a], 0x857d6d, [sign('হোটেল', 0x1f7f7a, '#ffffff', 0.04, 0.5), { from: 0.55, to: 0.95, y: 3, high: 0.95, fill: WHITE }]),
  'way/532870591': south(284, 15.8, { wall: 0xc9cccb, front: 'curtain', glass: BLUE_GLASS, frame: 0x8fa3ad, shops: [SHOW], boards: [sign('শাহ্‌জালাল ইসলামী ব্যাংক', 0x1f7a4c)] }),
  'way/575452914': townHall,
  'way/532874768': south(358, 18.9, { wall: 0xb5a75a, rail: 0xc2562f, bands: 0xd08a34, glass: 0x33474f, shops: [SHOW, 0x5a666a], awning: 0x2f6fb5, boards: [sign('BASIC BANK', 0x1f4f9a)], blades: [[0.03, 6, 10.5, 0x1f4f9a]] }),
  'way/575183961': south(371, 12.7, { wall: 0x8a3a3c, frame: 0xc9c4b5, every: 3.6, bands: 0x6b2a2c, shops: [OPEN, SHOW], boards: row([RED, 0xc9333a], 3, 1.2), strips: [[0.7, 1, 0x2f7f86]] }, (kit, front) => {
    kit.pane(front, front.length * 0.05, front.length * 0.66, 7, 11.5, 0.2, 0xa32a34, 'plaster');
    kit.box(front, front.length * 0.3, front.length * 0.3 + 1.2, 12.7, 16, -2.4, -1.2, 0xd08f9a);
  }),
  'way/532875127': south(384, 12.8, { wall: 0xc9ccca, front: 'ribbon', glass: 0x3f7fb0, frame: 0xdfe3e3, shops: [SHOW, OPEN], boards: [sign('HUT BAZAR', 0xe8e6e0, '#c2272d', 0.05, 0.95, 3.05, 1.3), sign('EXIM BANK', 0x1f6f4a, '#ffffff', 0.1, 0.8, 5.7, 0.9)] }),
  'way/268873789': jess,
  'way/269764187': south(415, 12.8, { wall: 0x93a5b3, front: 'ribbon', frame: 0xc3ced3, bands: 0xb5c3cb, shops: [OPEN, 0x33383a], boards: [sign('ইডেন মার্কেট', 0x1f7a4c), { from: 0.06, to: 0.94, y: 6.1, high: 1, fill: 0x2f8a4c }] }),
  'way/575452870': south(430, 9.7, { wall: P.dirty, shade: 0x8f8a7c, bands: 0x8f8a7c }),
  'way/532877110': hut(S, 429, 0xb5b8b8, [SHOW, OPEN, SHOW], undefined, [sign('MOBILE PLAZA 2', 0x2f4fb8), ...row([0x2f62c8, GREEN, 0xd07a34], 4, 0.7)]),
  'way/575452863': south(454, 9.6, { wall: 0xa9a292, bars: 0x4a4238, shade: 0x857d6d, shops: [OPEN, 0x7a3a30], awning: 0x6b6f70, boards: [sign('OPPO', 0x1f7a4c, '#ffffff', 0.04, 0.34), sign('YAMAHA', 0xc2272d, '#ffffff', 0.38, 0.72), { from: 0.76, to: 0.97, y: 3, high: 0.95, fill: 0x2f8a86 }] }),
  'way/575452862': south(467, 12.7, { wall: 0xcfc8b4, rail: 0xb5ae9a, shops: [SHOW, OPEN], boards: row([RED, WHITE]) }),
  'way/1015038307': south(478, 9.6, { wall: P.dirty, shade: 0x8a7f6c, shops: [OPEN, 0x2f5f6b], awning: 0x7a6a58, boards: row([0x2f62a8]) }, columns(9.6)),
  'way/575452860': south(492, 6.5, { wall: 0xc3bda9, bars: 0x59666c, shops: [OPEN, 0x5a4238, OPEN], awning: 0x2f6fb5, boards: row([YELLOW, WHITE, RED]) }),
  'way/575452861': south(504, 9.6, { wall: 0xa89684, shade: 0x7a6a58, shops: [OPEN], boards: row([0x17191a]) }),
  'way/1014296521': south(521, 12.8, { wall: 0xa9866a, front: 'curtain', frame: 0xd3c3a6, glass: GLASS, strips: [[0, 0.2, 0x9a6f52], [0.8, 1, 0x9a6f52]], shops: [SHOW], boards: [sign('SAMSUNG', 0x17191a, '#ffffff', 0.04, 0.96, 3, 1.2)] }, (kit, front, side) => {
    for (const face of sides(kit, front, side)) {
      kit.pane(face, face.length * 0.18, face.length * 0.82, 3.5, 12.4, 0.08, GLASS);
      for (let y = 5; y < 12.4; y += 1.55) kit.pane(face, face.length * 0.18, face.length * 0.82, y, y + 0.08, 0.1, 0xd3c3a6, 'plaster');
      shopfronts(kit, face, [SHOW]);
      put(kit, face, [sign('SAMSUNG', 0x17191a, '#ffffff', 0.04, 0.96, 3, 1.2)]);
    }
  }),
  'way/1173189435': hut(S, 527.5, 0xb5b2a6, [SHOW], undefined, [sign('vivo', 0x2f62c8)]),
  'way/1014296520': south(530, 13, { wall: 0xc9c2ae, rail: 0xe3e2dc, every: 4, shops: [OPEN], boards: row([RED]) }),
  'way/1014296519': mosque(541, S, 13, 0x5f6264, { trim: 0xe3e4e0, tier: 0x8a4a3a, shops: true, title: sign('চৌরাস্তা জামে মসজিদ', 0x1f5f4a, '#ffffff', 0.15, 0.8, 3.1, 1) }),
  'way/1014296528': hut(S, 594, 0x8f8a7c, [OPEN], 0x2f7a5c, row([RED])),
  'way/1014296527': south(602, 6.5, { wall: 0xb0a592, shade: 0x857d6d, shops: [0x7a3a30], awning: 0x6b6f70, boards: row([RED]) }),
  'way/1014296529': south(611, 12.8, { wall: 0xc6c0b0, bands: 0xa39c8a, rail: 0xd9d4c6, boards: [{ from: 0.02, to: 0.98, y: 6.4, high: 1.4, fill: RED }] }),
  'way/1173189440': hut(S, 612, 0xc9c6bf, [SHOW], undefined, [sign('AARONG', 0xc2602f)]),
  'way/1014296530': south(623, 9.7, { wall: 0xc9c5ba, front: 'ribbon', frame: 0x59666c, shops: [SHOW], boards: [sign('RASHID', 0xe8e6e0, '#c2272d', 0.05, 0.6, 3.05, 1.2), { from: 0.62, to: 0.98, y: 3.05, high: 1.2, fill: RED }] }),
  'way/1014296531': south(635, 6.6, { wall: P.old, shade: 0x2f7a5c, bars: 0x4a4238, shops: [OPEN, 0x2f6f4c], awning: 0x2f7a5c }),
  'way/1019093122': south(654, 31.3, { wall: 0xb0a898, bands: 0x948c7c, glass: GLASS, every: 2.6, shops: [SHOW], boards: [sign('INFINITY', 0xe8e6e0, '#c2272d', 0.1, 0.9, 3.1, 1.3)] }, (kit, front) => {
    kit.pane(front, 0.3, front.length - 0.3, 4.6, 12.6, 0.16, 0x2f6a9a);
    for (let y = 4.6; y < 12.7; y += 1.6) kit.pane(front, 0.3, front.length - 0.3, y, y + 0.1, 0.18, 0xa9c3d0, 'plaster');
  }),
  'way/1014314504': temple(691, sign('সুধীর ঘোষ মন্দির', 0xb5392f, '#ffe9a0', 0.1, 0.9, 4.35, 0.8)),
  'way/1014314505': south(699, 6.4, { wall: 0xc3b08c, shade: 0x8f7f5c, shops: [0x8a4238, OPEN] }),
  'way/1014314508': south(713, 6.5, { wall: 0xbdb5a2, bars: 0x6b4a3c, shops: [OPEN, 0x5a4238, 0xc9a23a], awning: 0x7a6a58, boards: row([YELLOW, WHITE, BLUE]) }),
  'way/1014314509': temple(725),
  'way/575163983': south(734, 6.6, { wall: 0x93bcd3, frame: 0x59666c, strips: [[0.04, 0.12, 0xa8603a], [0.46, 0.54, 0xa8603a], [0.88, 0.96, 0xa8603a]], shops: [OPEN, 0x2f6fa5], boards: row([WHITE, BLUE]) }),
  'way/532890545': south(746, 6.7, { wall: 0xc9d3da, front: 'curtain', glass: 0x4a7a9a, frame: 0xe3e8ea, shops: [SHOW], boards: [sign('INDEX', 0x1f4f9a)] }),
  'way/575163984': south(771, 6.8, { wall: 0xc9d6e0, front: 'ribbon', glass: 0x3f7fb0, frame: 0xffffff, shops: [SHOW, SHOW, OPEN], boards: [sign('WALTON', 0x1f4fa8, '#ffffff', 0.05, 0.6, 3.05, 1.3), { from: 0.62, to: 0.97, y: 3.05, high: 1.3, fill: 0xe3e8ee }] }),
  'way/575163985': hut(S, 792, 0x94897a, [OPEN, 0x6b4a38, 0x33383a, OPEN], 0x857d6d, row([0x2f62a8, WHITE, RED, 0x2f62a8])),
  'way/532891521': hut(S, 804, 0xa39c8a, [0x5a4238, OPEN], undefined, [sign('ASB TRADE', 0x1f5f8a)]),
  'way/575163994': south(814, 9.7, { wall: P.grey, shade: 0x8f918c, rail: 0xb5b6b0, shops: [OPEN, 0x33383a, SHOW], boards: row([WHITE, 0x2f8a86]) }),
  'way/575163993': south(814, 12.8, { wall: 0xb5a78f, bands: 0x948870 }),
  'way/532891753': south(828, 10, { wall: 0xc9c6bb, front: 'curtain', glass: 0x3f8fa8, frame: 0xd3d9d9, shops: [SHOW], boards: [sign('এল. রহমান গ্রীন টাওয়ার', 0xd0502c, '#ffffff', 0.02, 0.98, 3, 1.5)] }),
  'way/575163987': south(838, 6.5, { wall: 0xd8a23a, front: 'ribbon', glass: 0x2f8a8a, shops: [SHOW, OPEN], boards: row([0xd07a34]) }),
  'way/1014314520': hut(S, 854, 0xa8968a, [OPEN, 0x7a4a3c], 0x7a6a58),
  'way/1014314541': south(866, 12.7, { wall: 0xc98a8a, rail: 0xa8444a, bands: 0xd9b5b0, shops: [OPEN, 0x8a3a3c], boards: row([RED]) }),
  'way/1014314542': south(877, 9.6, { wall: 0xd9cfb5, bands: 0xb5a98c, rail: 0xc3b798, shops: [OPEN, 0x5a666a, OPEN], boards: row([0x2f62a8, WHITE]) }),
  'way/1014314543': south(890, 6.6, { wall: 0xd3d1c6, shade: 0x8f8a7c, shops: [OPEN, 0x4a5a6a], awning: 0x857f74, boards: row([WHITE, 0x2f8a86]) }),
  'way/1014314556': south(900, 6.5, { wall: 0xb5bcbc, cap: 0x2f8a86, shops: [SHOW], boards: row([0x2f8a86]), blades: [[0.1, 3.9, 7.4, 0x1f4f9a]] }),
  'way/1014314557': south(910, 6.5, { wall: 0xc9b56a, cap: 0xd8b83a, shops: [OPEN, 0xb0483a], awning: 0xd8b83a, boards: row([YELLOW, RED]), blades: [[0.9, 3.9, 7.4, RED]] }),
  'way/575164018': south(924, 9.7, { wall: 0xb5483f, frame: 0xe3d9cc, bands: 0x8a3430, shops: [SHOW], boards: row([WHITE]) }),
  'way/575164019': south(930, 6.4, { wall: 0xd9d9d3, shops: [OPEN], awning: 0x6b6f70, boards: row([0x2f62a8]) }),
  'way/575164020': south(939, 6.5, { wall: 0xdedfda, shops: [0x5a666a, OPEN], boards: row([0x2f62a8, 0x2f62a8]) }),
  'way/532893808': south(951, 9.7, { wall: 0xd9dad4, bands: 0xa9aaa4, shade: 0xa9aaa4, shops: [0x5a666a, SHOW, OPEN], boards: [sign('জনতা ব্যাংক মহিলা শাখা', 0x1f5fa5)] }),
  'way/575164029': south(969, 6.4, { wall: P.old, shade: 0x857d6d, shops: [OPEN, 0x6b4a38], awning: 0x857f74, boards: row([WHITE, YELLOW]) }),
  'way/575164031': south(985, 6.4, { wall: 0xc9c4b5, shops: [OPEN], awning: 0x2f6fb5, boards: row([RED]) }),
  'way/1044511827': south(1002, 6.4, { wall: 0xdde0d8, frame: 0x2f7a5c, bands: 0x4f9a6f, shops: [0x2f7a4c, OPEN, 0x2f7a4c], boards: row([GREEN, WHITE, GREEN]) }, (kit, front) => {
    const L = front.length;
    const gable = new THREE.Shape();
    gable.moveTo(0, 7.2); gable.lineTo(L, 7.2); gable.lineTo(L / 2, 9); gable.closePath();
    kit.plate(front, gable, -0.2, 0, 0xdde0d8);
  }),
  'way/532894131': south(1005, 18.9, { wall: 0xc3bda9, bands: 0xa39c8a, glass: GLASS, boards: [sign('AL AMIN PLAZA', 0xe3e2dc, '#1f5f4a', 0.1, 0.9, 16, 1.4)] }),
  'way/532895173': south(1023, 6.5, { wall: 0xa9ad9a, shops: [OPEN, 0x2f7a4c, OPEN], boards: [sign('মেসার্স নাহার ট্রেডার্স', 0x1f8a4c, '#ffffff', 0.02, 0.98, 2.95, 1.1)] }),
  'way/575164078': south(1037, 12.7, { wall: 0xd9a0a3, rail: 0xe6c3c3, glass: BLUE_GLASS, shops: [OPEN, 0x33383a], boards: row([0x2f62a8]) }),
  'way/575164077': south(1047, 6.5, { wall: 0xb9b5ab, shops: [OPEN, 0x2f5fa5], boards: row([0x2f62a8, 0x2f62a8]) }),
  'way/575164076': south(1054, 6.4, { wall: 0x8f8878, shops: [OPEN], awning: 0x7d7a74, boards: row([WHITE]) }),
  'way/575164075': hut(S, 1062, 0x7a7568, [OPEN], 0x8a8780),
  'way/575164074': south(1068, 9.6, { wall: 0xc6c9c7, bands: 0xa3a6a4, shops: [0x33383a], boards: row([0x2f62a8], 3, 1.2) }),
  'way/575164073': south(1080, 12.8, { wall: 0xb5b7b3, rail: 0xcfd1cc, shade: 0x8f918c, shops: [OPEN, 0x2f5f86, OPEN, 0x5a4238], awning: 0x857f74, boards: row([0x2f62a8, WHITE, RED, GREEN]) }),
  'way/575164072': south(1092, 9.6, { wall: P.cream, shops: [OPEN], boards: row([0x6b4a9a]) }),
  'way/575164071': south(1101, 9.7, { wall: 0xc3c8cc, cap: 0x2f5fb0, strips: [[0.4, 0.58, 0x6b4a9a]], shops: [SHOW], boards: row([0x2f5fb0]) }),
  'way/575164069': south(1109, 12.8, { wall: 0xa9a292, bands: 0x857d6d, bars: 0x4a4238, shops: [OPEN, 0x7a4a3c], boards: row([WHITE]) }),
  'way/575164068': south(1118, 9.6, { wall: 0x8fb58a, rail: 0xa9c9a3, shops: [OPEN, 0x2f6f4c], boards: row([GREEN]) }),
  'way/575164066': south(1127, 9.6, { wall: P.cream, strips: [[0.42, 0.58, 0x7a4a34]], shops: [OPEN, 0x7a4a34], awning: 0x85604f, boards: row([RED, WHITE]) }),
  'way/575164063': hut(S, 1137, 0xa39c8a, [OPEN], 0x6b6f70, row([0x2f62a8])),
  'way/575164062': south(1146, 15.8, { wall: 0x8f9294, rail: 0x3f6fa8, glass: GLASS, shops: [OPEN, 0x33383a], boards: row([0x2f62a8, WHITE]) }),
  'way/532895889': south(1157, 12.7, { wall: 0xc9c9c2, shade: 0x9a9a92, shops: [OPEN], awning: RED, boards: [sign('মনু পান বিতান', 0xe3e2dc, '#b8262b')] }),
  'way/1014314570': south(1184, 16, { wall: 0x9aa3ab, shade: 0x7f8890, strips: [[0, 0.34, 0x2456a8]], bands: 0x7f8890, shops: [SHOW, OPEN, 0x33383a, OPEN], boards: row([0xc9333a, WHITE, 0xc9333a], 3, 1.1) }),
  'way/1014314600': south(1202, 12.8, { wall: 0x9c9d98, bands: 0x7a7b76, shops: [OPEN], boards: row([0x5a4a9a]) }),
  'way/1014314601': hut(S, 1211, 0x8a8375, [OPEN, 0x4a4238], 0x6b6f70),
  'way/1014314602': south(1219, 9.7, { wall: 0xa3a49f, rail: 0xb9bab4, bands: 0x8a8b86, shops: [0x33383a, OPEN], boards: row([0x3f62c8, WHITE]) }),
  'way/1014314604': south(1230, 9.7, { wall: 0xa9aaa5, rail: 0xbdbeb8, bands: 0x8a8b86, shops: [OPEN, 0x2f5f86, OPEN], boards: row([0x2f62a8, 0x2f62a8]) }),
  'way/532899332': south(1243, 12.8, { wall: 0x9fa29f, rail: 0xb9bcb8, shops: [OPEN, SHOW, 0x33383a], boards: [sign('জয়নাল মটরস', 0x1f5fa5, '#ffffff', 0.03, 0.55), { from: 0.58, to: 0.97, y: 3, high: 0.95, fill: WHITE }] }),
  'way/572544005': south(1258, 12.8, { wall: 0x8a9a52, bands: 0x7a2f30, frame: 0xd3d3c3, shade: 0x7a2f30, shops: [OPEN, 0x33383a], boards: row([WHITE, YELLOW, 0x2f62a8]) }),
  'way/572544008': south(1271, 12.8, { wall: 0x9c9d98, shade: 0x7f807b, shops: [OPEN, 0x5a4238, OPEN], awning: 0x6b6f70, boards: row([WHITE, 0x2f8a86]) }, (kit, front) => {
    kit.box(front, 0, front.length * 0.7, 12.8, 15.7, -5, -0.3, P.brick, 'brick');
  }),
  'way/572544007': south(1290, 12.7, { wall: 0xb5a3a3, bars: 0x4a4a4e, bands: 0x9a8888, shops: [0x33383a, OPEN, 0xc2454f], boards: row([WHITE, 0xc9333a, 0x2f62a8]) }),
  'way/572544006': south(1307, 9.7, { wall: P.pale, shade: 0xa39c8a, shops: [OPEN, 0x2f5f86], boards: [sign('HOTEL SHAMS', 0x8a2a3c, '#ffe9a0', 0.05, 0.6), { from: 0.63, to: 0.96, y: 3, high: 0.95, fill: BLUE }] }),
  'way/532899971': south(1310, 18.9, { wall: 0xcfc3a9, bands: 0x9a4a3c, every: 2.6, boards: [sign('হোটেল শামস্ ইন্টারন্যাশনাল', 0x8a2a3c, '#ffe9a0', 0.05, 0.95, 14, 1.4)] }),
  'way/572544031': south(1324, 9.6, { wall: 0xb5b2a6, bars: 0x59666c, shops: [OPEN, 0x4a4238], awning: 0x85604f, boards: row([RED, WHITE]) }),
  'way/572544032': south(1342, 6.5, { wall: 0xa39c8a, shade: 0x857d6d, shops: [OPEN, 0x33383a, OPEN], awning: 0x6b6f70, boards: row([0x2f62a8, YELLOW]) }),
  'way/572544068': south(1365, 9.7, { wall: 0xa9b0b3, bands: 0x8a9194, shops: [OPEN, SHOW, 0x5a666a], boards: row([WHITE, 0x2f62a8, RED]) }),
  'way/1014314641': hut(S, 1377, 0x8a7a66, [OPEN], 0x7a6a58), 'way/1014314640': hut(S, 1383, 0x94897a, [0x4a4238], 0x6b6f70),
  'way/572544079': south(1387, 6.4, { wall: 0xb0a592, shops: [OPEN], boards: row([RED]) }),
  'way/572544078': hut(S, 1392, 0x8f877a, [OPEN], 0x857f74), 'way/572544077': hut(S, 1396, 0x7f8a8c, [0x33383a], 0x6b6f70),
  'way/532900686': south(1405, 9.7, { wall: 0xd3d6d3, front: 'ribbon', glass: 0x3a5a62, bands: 0xb5b8b5, shops: [SHOW, OPEN], boards: [sign('eMudi', 0x2f8a4c, '#ffffff', 0.05, 0.6, 3, 1.1), { from: 0.63, to: 0.97, y: 3, high: 1.1, fill: 0xd07a34 }] }),
  'way/572544070': hut(S, 1419, 0x94897a, [OPEN], 0x7a6a58),
  'way/532901343': hut(S, 1434, 0x9aa0a0, [OPEN, 0x2f5f86, OPEN], 0x6b6f70, [sign('কামাল মটরস', 0x1f5fa5, '#ffffff', 0.05, 0.6), { from: 0.63, to: 0.97, y: 3, high: 0.95, fill: YELLOW }]),
  'way/572544091': south(1448, 6.5, { wall: 0xb5ac8c, shade: 0xc9a23a, shops: [OPEN, 0x5a666a], boards: row([WHITE, RED]) }),
  'way/532901620': south(1461, 9.7, { wall: 0xc3bda9, shade: 0x857d6d, shops: [OPEN, SHOW], awning: 0x857f74, boards: [sign('কনিকা হোটেল এন্ড রেস্টুরেন্ট', 0xe3e2dc, '#1f4f9a')] }),

  // ---- North side ----
  'way/575191311': hut(N, 48, 0x8a7a66, [OPEN, 0x4a4238], 0x85604f, row([0x2f62a8, WHITE])),
  'way/1014073831': hut(N, 59, 0x9a8f80, [OPEN], 0x6b6f70, row([RED])),
  'way/1014040048': north(71, 9.7, { wall: 0x6f6a60, bars: 0x33302c, shade: 0x57534a, shops: [OPEN, 0x4a4238, OPEN], awning: 0x6b5f52, boards: [sign('হোটেল রাজ', 0x6b3a8a), { from: 0.1, to: 0.5, y: 6.3, high: 0.8, fill: WHITE }] }),
  'way/1014040049': north(92, 9.6, { wall: 0xa9a292, shade: 0x857d6d, shops: [0x6b4a38], boards: row([0xc9702f]) }),
  'way/1014040050': north(110, 9.8, { wall: 0xcdbb98, front: 'ribbon', frame: 0x6b5a4e, bands: 0xb5a37f, shops: [SHOW, SHOW, 0x5a4a3c], boards: [sign('দর্জিবাড়ি', 0xe8e6e0, '#1c1c1c', 0.04, 0.5, 3, 1.3), sign('Bata', 0xd0222b, '#ffffff', 0.54, 0.76, 3, 1.3), { from: 0.79, to: 0.97, y: 3, high: 1.3, fill: WHITE }] }),
  'way/1173189398': hut(N, 124, 0x8f877a, [OPEN], 0x2f6fb5),
  'way/1014079038': hut(N, 133, 0x9a9488, [0x5a4238, OPEN], 0x7a766c),
  'way/1014079021': north(148, 12.8, { wall: 0x9ca1a3, front: 'curtain', glass: BLUE_GLASS, frame: 0xa9b9c3, shops: [SHOW, OPEN], boards: row([RED, WHITE]) }),
  'way/532868817': north(166, 15.8, { wall: 0xb5bcc0, front: 'curtain', glass: 0x2f6a9a, frame: 0xc3d0d6, strips: [[0, 0.14, 0xc9cdce], [0.86, 1, 0xc9cdce]], shops: [SHOW, OPEN], boards: [sign('কাসেম টাওয়ার', 0xe3e2dc, '#1f4f9a')] }),
  'way/1014073785': north(175, 9.6, { wall: 0xc6c3b9, shops: [OPEN], boards: row([0x2f62a8]) }),
  'way/269764189': north(190, 12.8, { wall: 0xdcdcd6, bands: 0xb9b9b2, every: 3.4, shops: [SHOW, 0x5a666a, SHOW], boards: [sign('IFIC ব্যাংক', 0xb8262b, '#ffffff', 0.05, 0.6, 3, 1.2), { from: 0.64, to: 0.96, y: 3, high: 1.2, fill: WHITE }] }),
  'way/575191279': north(206, 18.9, { wall: 0xcf7f5c, every: 2.6, strips: [[0.2, 0.34, 0x3f8a6c], [0.66, 0.8, 0x3f8a6c]], bands: 0xb5694a, shops: [SHOW, OPEN], boards: row([WHITE]) }),
  'way/575191280': north(231, 9.8, { wall: 0xa8404f, front: 'ribbon', frame: 0xd9a8ae, bands: 0x8a3040, shops: [SHOW, OPEN, SHOW], boards: row([RED, 0xc9333a, WHITE], 3, 1.2) }),
  'way/575243315': north(247, 12.8, { wall: 0x3f9a98, strips: [[0.6, 1, 0xd08f9f]], bands: 0x2f7a78, shops: [OPEN], boards: row([YELLOW]) }),
  'way/532870334': north(265, 9.7, { wall: P.dirty, frame: 0x4a4238, bands: 0x94917f, strips: [[0, 0.03, 0x8f8c80], [0.32, 0.35, 0x8f8c80], [0.65, 0.68, 0x8f8c80], [0.97, 1, 0x8f8c80]], shops: [OPEN, 0x33383a, OPEN, 0x5a4238], awning: 0x857f74, boards: [sign('রূপালী ব্যাংক', 0x1f5f8a, '#ffffff', 0.05, 0.5), { from: 0.54, to: 0.95, y: 3, high: 0.95, fill: RED }] }, mast(9.7)),
  'way/575243323': north(289, 9.7, { wall: 0xaaa79b, frame: 0x4a4238, bands: 0x8a877b, shops: [OPEN, 0x4a4238], awning: 0x857f74, boards: [sign('vivo', 0x2f62c8, '#ffffff', 0.05, 0.4), { from: 0.44, to: 0.95, y: 3, high: 0.95, fill: 0xd0502c }], blades: [[0.03, 4, 9, 0x2456b8]] }),
  'way/532872323': north(314, 15.8, { wall: 0xc9ccc6, bands: 0x4f8a6a, glass: GLASS, boards: [sign('আল-আরাফাহ্ ইসলামী ব্যাংক', 0x1f7a4c, '#ffffff', 0.04, 0.96, 4.4, 1.2)] }),
  'way/575243326': hut(N, 318, 0xa39c8a, [OPEN, 0x5a4238, OPEN], 0x7a766c, row([RED, WHITE, 0x2f62a8])),
  'way/532873314': north(334, 18.9, { wall: 0xcdc6b5, rail: 0xa9a08a, glass: GLASS, boards: [sign('HOTEL R.S', 0x1f4f9a, '#ffffff', 0.1, 0.9, 14, 1.4)] }),
  'way/575243327': north(340, 9.6, { wall: 0x7f8272, shade: 0x62655a, bands: 0x62655a, shops: [OPEN, 0x4a4238], awning: 0x6b6f70, boards: row([YELLOW, WHITE]) }),
  'way/575243328': north(355, 9.7, { wall: 0xb0aea2, bars: 0x4a4238, shops: [OPEN, 0x33383a, OPEN], boards: row([0x2f62a8, RED, WHITE]) }),
  'way/532874808': north(375, 18.9, { wall: 0x55595c, bands: 0x8fc0d9, glass: GLASS, frame: 0x8fa3ad, shops: [SHOW], boards: [sign('রুচিরা ইলেকট্রনিক্স', 0x1f5fa5)] }),
  'way/575452843': north(390, 12.7, { wall: 0x7a4540, shade: 0x5f3430, shops: [OPEN, 0x33383a], boards: row([WHITE, RED]) }),
  'way/575452836': north(402, 6.5, { wall: P.old, bars: 0x4a4238, shops: [OPEN], awning: 0x85604f, boards: row([0x2f8a86]) }),
  'way/575452835': north(413, 15.8, { wall: 0xd9cfb0, bands: 0xb9ae8c, shops: [0x5a666a, OPEN], boards: row([0x2f62a8]) }, (kit, front) => {
    kit.box(front, 0, front.length * 0.55, 15.8, 18.8, -6, -0.6, 0xd9cfb0);
    kit.pane(front, front.length * 0.15, front.length * 0.4, 16.7, 18, -0.57, GLASS);
  }),
  'way/532877248': north(431, 18.9, { wall: 0xc9bd9f, front: 'ribbon', bands: 0xa8603a, shops: [SHOW, OPEN], boards: [sign('MIDTOWN HOTEL', 0x8a2a2c, '#ffe9a0', 0.06, 0.94, 3.05, 1.2)] }),
  'way/1015038308': north(488, 18.9, { wall: 0xe0d9d0, rail: 0xb0605a, bands: 0xb0605a, shops: [OPEN, SHOW, 0x5a666a], boards: row([RED, WHITE, 0x2f62a8]) }),
  'way/532881059': north(561, 9.7, { wall: 0x8a4a3c, frame: 0xd3c3a6, shops: [SHOW], boards: [sign('ফোঁড়', 0xe8e6e0, '#b8262b')] }),
  'way/616216773': hut(N, 567, 0x8f5444, [OPEN], 0x85604f, row([WHITE])),
  'way/616216770': hut(N, 577, 0x94604c, [OPEN, 0x6b4a38], 0x857f74, row([RED])),
  'way/616216769': north(586, 6.5, { wall: 0x8a3f3c, shade: 0x6b302e, shops: [OPEN, 0x4a4238], boards: row([RED]) }),
  'way/616216768': north(598, 12.7, { wall: 0xa8444a, frame: 0xd9c3b9, bands: 0x8a3034, shops: [SHOW, OPEN], boards: row([WHITE, RED]) }),
  'way/616217578': north(608, 9.6, { wall: 0x7f4a3c, frame: 0x4a4238, shade: 0x6b3c30, shops: [OPEN], boards: row([YELLOW]) }),
  'way/616217576': hut(N, 616, 0x9a8f80, [OPEN], 0x6b6f70), 'way/616217577': hut(N, 625, 0x8f8a7c, [0x33383a, OPEN], 0x7a766c, row([0x2f62a8, RED])),
  'way/532882871': north(637, 18.9, { wall: 0xc3c8ca, front: 'ribbon', glass: 0x3a5f7a, bands: 0xa3abb0, shops: [SHOW], boards: [sign('যমুনা ব্যাংক', 0x1f5fa5, '#ffffff', 0.06, 0.94, 3.05, 1.2)] }),
  'way/616217575': north(661, 9.7, { wall: 0x85807a, shade: 0x6b6660, bands: 0x6b6660, shops: [OPEN, 0x33383a, 0x7a3a30, OPEN], awning: 0x6b6f70, boards: row([WHITE, RED, 0x2f62a8, YELLOW]) }),
  'way/616217574': north(681, 18.9, { wall: 0xd6cba8, rail: 0xb9ae8c, shops: [SHOW], boards: row([0x1f5f4a]) }),
  'way/616217573': north(692, 15.8, { wall: 0x6f6a66, bands: 0x8f8a86, shops: [OPEN, SHOW], boards: row([WHITE, RED]) }),
  'way/532889918': north(705, 18.9, { wall: 0xc9cdce, front: 'curtain', glass: 0x3a5f6a, frame: 0xd9dcdc, shops: [SHOW], boards: [sign('ডাচ্-বাংলা ব্যাংক', 0x1f6fae)] }),
  'way/616217571': north(716, 9.6, { wall: 0xb5a98f, shops: [OPEN], awning: 0x85604f, boards: row([GREEN]) }),
  'way/532890391': north(731, 6.5, { wall: 0xb9bcb9, shops: [SHOW, OPEN], boards: [sign('JAN COMPUTER', 0x1f4f9a)] }),
  'way/532890396': north(743, 9.7, { wall: 0xc6c0b0, front: 'ribbon', shops: [SHOW], boards: [sign('VISION', 0xc2272d, '#ffffff', 0.05, 0.95, 3, 1.2)] }),
  'way/616217567': north(762, 12.8, { wall: 0xa85a4a, bands: 0xd3b5a3, rail: 0xc9a08f, shops: [OPEN, SHOW, 0x5a4238, OPEN], boards: row([RED, WHITE, 0x2f62a8, RED]) }),
  'way/532891365': north(796, 9.7, { wall: 0xbdb8a8, shade: 0x94917f, shops: [OPEN, 0x2f6f4c, OPEN, 0x33383a, SHOW], boards: [sign('কৃষি পার্টস', 0x1f7a3c, '#ffffff', 0.02, 0.34), ...row([0, 0, RED, YELLOW, WHITE, 0x2f62a8]).slice(2)] }),
  'way/616217565': north(829, 6.5, { wall: 0xa8503f, bars: 0x4a4238, shops: [OPEN, 0xa83a34, OPEN, 0xa83a34, 0x33383a], awning: 0x8f3f38, boards: row([RED, WHITE, RED, YELLOW, RED]) }),
  'way/532891930': north(851, 15.8, { wall: 0xd9c98c, rail: 0xc3b273, shops: [SHOW, OPEN], boards: [sign('সুন্দরবন কুরিয়ার', 0x1f5fa5, '#ffffff', 0.05, 0.95, 3.05, 1.2)] }),
  'way/532892109': hut(N, 866, 0x8f8a7c, [OPEN, 0x5a4238, OPEN], 0x6b6f70, [sign('আলম হার্ডওয়্যার', 0xe3e2dc, '#b8262b')]),
  'way/616217562': north(885, 9.6, { wall: 0xb9b3a0, shade: 0x8f8a7c, shops: [OPEN, 0x33383a, OPEN], boards: row([0x2f62a8, WHITE, YELLOW]) }),
  'way/616217559': north(903, 9.7, { wall: 0xc3c0b5, bands: 0xa39f92, shops: [0x33383a, OPEN], boards: row([RED, WHITE]) }),
  'way/532893307': north(920, 9.7, { wall: 0xc9ccce, front: 'ribbon', frame: 0x8a9194, shops: [SHOW], boards: [sign('TRANSCOM DIGITAL', 0x1f4f9a, '#ffffff', 0.03, 0.97, 3, 1.1)] }),
  'way/1013815992': hut(N, 969, 0x8f8a7c, [OPEN, 0x33383a], 0x7a766c, row([WHITE])),
  'way/532893898': north(980, 6.6, { wall: 0x4f9aa5, bars: 0xd3dfe0, shops: [OPEN, 0x2f6f7a], boards: [sign('সেলিম মেশিনারী', 0x1f5fa5)] }),
  'way/654442401': north(991, 18.9, { wall: 0xc2964f, bands: 0xa37c3c, rail: 0xb58a44 }),
  'way/654442400': north(995, 9.6, { wall: 0xc9a468, shade: 0x94703a, shops: [OPEN, SHOW, 0x5a4238], boards: row([0x2f8a86, WHITE, RED]) }),
  'way/654442404': hut(N, 1012, 0x94897a, [OPEN], 0x6b6f70, row([0x2f62a8])),
  'way/654442406': north(1021, 21.9, { wall: 0xd6d8d6, bands: 0xb0b3b1, every: 2.6, shops: [SHOW], boards: row([0x2f8a86], 3, 1.2) }),
  'way/654442407': north(1032, 18.9, { wall: 0xa9adae, rail: 0xc3c7c8, shops: [SHOW, OPEN], boards: row([WHITE]) }),
  'way/532895261': north(1048, 15.8, { wall: 0xcfd3d3, front: 'ribbon', glass: 0x3a5f6a, bands: 0x2f8a86, shops: [SHOW, 0x5a666a], boards: [sign('ঢাকা ব্যাংক', 0x1f7f78, '#ffffff', 0.05, 0.95, 3.05, 1.3)] }),
  'way/532895416': north(1068, 15.8, { wall: 0xc0664a, bands: 0x9a4c38, strips: [[0.72, 0.94, 0xd99aa3]], shops: [SHOW, OPEN], boards: [sign('মিউচুয়াল ট্রাস্ট ব্যাংক', 0xe3e2dc, '#b8262b', 0.03, 0.97, 3.05, 1.2)] }),
  'way/579159590': north(1087, 9.7, { wall: 0xb5bcb9, shade: 0x8f9693, shops: [OPEN, 0x2f5f86], awning: 0x2f8a86, boards: row([0x2f8a86, WHITE]) }),
  'way/1013799991': north(1097, 9.6, { wall: 0xc9c3b0, shops: [OPEN, 0x33383a], boards: row([0x2f62c8]) }),
  'way/1015086361': hut(N, 1109, 0x8fa3a8, [OPEN, OPEN], 0x2f7fa5, row([0x2f62a8, WHITE], 2.95, 1.4)),
  'way/579159543': north(1138, 12.8, { wall: 0x9fa08f, bands: 0x7f8072, shade: 0x7f8072, shops: [OPEN, 0x2f6f4c, OPEN, 0x33383a, OPEN], awning: 0x2f7a5c, boards: row([GREEN, RED, GREEN, YELLOW, GREEN, WHITE]) }),
  'way/532898514': hut(N, 1163, 0x94897a, [OPEN, 0x5a4238], 0x6b6f70, [sign('TAZIM', 0x1f5fa5)]),
  'way/532898515': north(1173, 15.8, { wall: 0x7f8486, bands: 0x62676a, shops: [OPEN, SHOW], boards: [sign('QUALITY', 0xc2272d)] }),
  'way/532898684': north(1184, 9.7, { wall: 0xb5b2a6, rail: 0x94917f, shops: [OPEN], boards: [sign('ARK AUTO', 0xd8c23a, '#1c1c1c')] }),
  'way/1013799996': north(1198, 6.5, { wall: 0x3f6fa8, frame: 0xc9d6e0, shops: [OPEN, 0x2f5f86, OPEN], boards: row([WHITE, 0x2456b8, YELLOW]) }),
  'way/579159547': north(1200, 15.8, { wall: 0x3a66a8, bands: 0x6f93c3 }),
  'way/1013799997': north(1216, 9.6, { wall: 0xa9a292, shade: 0x857d6d, shops: [0x33383a, OPEN], awning: 0x857f74, boards: row([RED, WHITE]) }),
  'way/1013799998': hut(N, 1226, 0x8f877a, [OPEN], 0x7a6a58), 'way/1013799999': north(1232, 6.4, { wall: P.old, shops: [OPEN, 0x33383a], awning: 0x6b6f70, boards: row([YELLOW]) }),
  'way/1013800000': hut(N, 1241, 0x9a8f80, [OPEN, 0x5a4238], 0x6b6f70, row([0x2f62a8])),
  'way/578034328': hut(N, 1256, 0x85807a, [0x33383a, OPEN], 0x857f74, row([WHITE, GREEN])),
  'way/1013799987': north(1264, 6.5, { wall: 0xb0a592, shops: [OPEN], boards: row([RED]) }),
  'way/1013799986': hut(N, 1274, 0x8a7a66, [OPEN, 0x4a4238, OPEN], 0x85604f, row([YELLOW, WHITE])),
  'way/1013799985': hut(N, 1283, 0x94897a, [0x2f5f86, OPEN], 0x6b6f70, row([0x2f62a8])),
  'way/1013799984': hut(N, 1292, 0x7f8a8c, [OPEN, 0x33383a, OPEN], 0x857f74, row([WHITE, RED])),
  'way/578034321': north(1305, 9.7, { wall: 0xb9b5a8, bands: 0x94917f }, billboard(0x2f62b8, 9.7)),
  'way/1013799983': hut(N, 1302, 0x8f877a, [OPEN, 0x5a4238], 0x7a766c, row([0x2f8a86])),
  'way/1013799982': north(1316, 6.5, { wall: 0xa9a292, shade: 0x857d6d, shops: [OPEN, 0x33383a, OPEN], awning: 0x6b6f70, boards: row([WHITE, 0x2f62a8, YELLOW]) }),
  'way/579159534': north(1328, 12.7, { wall: 0xc6c0ac, rail: 0xa9a08a, shops: [OPEN], boards: row([RED]) }),
  'way/579159533': hut(N, 1335, 0x94897a, [OPEN], 0x7a6a58),
  'way/579159532': north(1341, 9.6, { wall: 0xa9b0b3, shops: [OPEN], boards: row([0x2f62a8]) }),
  'way/579159531': north(1350, 6.5, { wall: 0xc3bda9, shade: 0x94917f, shops: [OPEN, 0x5a666a], boards: row([YELLOW, WHITE]) }),
  'way/532900053': north(1350, 12.8, { wall: 0xcfd3cc, bands: 0x4f8a6a, boards: [sign('ইসলামী ব্যাংক', 0x1f7a4c, '#ffffff', 0.04, 0.96, 7.4, 1.4)] }),
  'way/532900402': north(1367, 9.7, { wall: 0xc3c6c6, front: 'ribbon', shops: [SHOW, SHOW, OPEN], boards: [sign('NATION MOTORS', 0xc2272d, '#ffffff', 0.05, 0.7, 3, 1.1), { from: 0.73, to: 0.97, y: 3, high: 1.1, fill: WHITE }] }),
  'way/579159527': hut(N, 1380, 0x8f877a, [OPEN, 0x33383a], 0x6b6f70, row([0x2f62a8])),
  'way/578034312': hut(N, 1392, 0x9a9488, [OPEN, 0x5a4238, OPEN], 0x857f74, row([RED, WHITE, GREEN])),
  // Brick storeys in a bare concrete frame over busy shops, the corner of the road to the north
  'way/578034311': { height: 9.4, roof: 6.3, far: P.brick, build: (kit) => {
    const side = facing(1422, N);
    unfinished(6.3, side, false)(kit);
    const front = looking(kit, ...side);
    shopfronts(kit, front, [OPEN, 0x33383a, OPEN]);
    sheet(kit, front, 0, front.length, 2.6, 1.05, 3.2, 0, 0x6b6f70);
    put(kit, front, [{ from: 0.55, to: 0.85, y: 3.1, high: 1.3, fill: 0x2456b8 }, { from: 0.3, to: 0.52, y: 3.1, high: 0.9, fill: 0xc9e0d6 }, { from: 0.06, to: 0.26, y: 3.1, high: 0.9, fill: RED }]);
    kit.box(front, 0, front.length, 6.4, 9, -6, -0.4, 0xa0604a, 'brick');
  } },
  'way/532901560': mosque(1446, N, 9.6, 0xd9dcd6, { trim: 0x4f9a7a, tier: 0x2f7a5c, shops: false, title: sign('বাসস্ট্যান্ড জামে মসজিদ', 0x1f6f4a, '#ffffff', 0.2, 0.7, 6.9, 1.1) }),
};

// ---- Along the kerb ----

interface Kerb { id: string; from: number; to: number; flank: Flank; away: number; deep: number; landmark: Landmark }
const kerb = (id: string, from: number, to: number, flank: Flank, far: number, make: (side: Side) => Landmark['build'], { height = 2.3, deep = 0.35, away = 9.75 } = {}): Kerb =>
  ({ id: `rn-road/${id}`, from, to, flank, away, deep, landmark: { height, far, build: make(facing((from + to) / 2, flank)) } });
const stall = { height: 2.7, deep: 2 };

/** White boards with red letters over the way in, hung between two orange posts. */
const policeGate = (side: Side): Landmark['build'] => (kit) => {
  const face = looking(kit, ...side);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.08, 0x8f8c82, 'plaster', false);
  for (const u of [0, L - 0.5]) {
    kit.box(face, u, u + 0.5, 0, 5.6, -0.5, 0, 0xd0702f);
    kit.pane(face, u + 0.06, u + 0.44, 1, 1.7, 0.02, 0xe3d9cc, 'plaster');
  }
  kit.box(face, 0, L, 4.5, 5.9, -0.3, 0, WHITE);
  kit.sign(face, 0.3, L - 0.3, 4.6, 5.8, 0.03, { title: 'পুলিশ প্লাজা', color: '#c2272d', background: '#e3e2dc', small: true });
  kit.pane(face, 0.6, L * 0.5 - 0.05, 0.1, 2.3, -0.3, 0x2f6fb5, 'tin');
  kit.pane(face, L * 0.5 + 0.05, L - 0.6, 0.1, 2.3, -0.3, 0x2f6fb5, 'tin');
};

const EXTRAS: readonly Kerb[] = [
  kerb('police-gate', 82, 89, S, WHITE, policeGate, { height: 6, deep: 0.6 }),
  kerb('kiosks-north', 130, 139, N, 0x2f6fb5, (side) => stallRow(side, [0x2f6fb5, 0x85604f, 0xb0403a]), stall),
  kerb('vendors', 314, 321, S, 0xb0403a, (side) => stallRow(side, [0x2f6fb5, 0xd8a23a, 0xb0403a]), stall),
  kerb('corner-wall', 440, 446, S, 0xb5b0a4, (side) => wall(side, 0xbdb8aa, 0x9a9488, 'plaster')),
  kerb('palm-wall', 456, 467, N, 0xb5b0a4, (side) => wall(side, 0xb5b0a4, 0x94897a, 'plaster', 0xc9c1ae)),
  kerb('chowrasta-stalls', 585, 591, S, 0x2f6fb5, (side) => stallRow(side, [0x2f6fb5, 0xb0403a]), stall),
  kerb('tree-wall-1', 660, 672, S, 0x94503f, (side) => wall(side, 0xa3563f, 0x8a4636, 'brick')),
  kerb('tree-wall-2', 674, 686, S, 0x94503f, (side) => wall(side, 0xa3563f, 0x8a4636, 'brick')),
  kerb('kiosk-722', 722, 726, N, 0x6b6258, (side) => stallRow(side, [0x6b6258]), stall),
  kerb('brown-gate', 843, 849, S, 0x6b4a3c, (side) => wall(side, 0x7a5240, 0xc9c4b5, 'tin')),
  kerb('kiosk-874', 874, 877, N, 0x2f6fb5, (side) => stallRow(side, [0x2f6fb5]), stall),
  kerb('kiosk-897', 897, 902, S, 0xb0403a, (side) => stallRow(side, [0xb0403a, 0x6b6258]), stall),
  kerb('rain-tree-wall', 946, 953, N, 0x857d6d, (side) => wall(side, 0x8f8878, 0x7a7466, 'plaster')),
  kerb('parts-stall', 1115, 1121, N, 0x2f7a5c, (side) => stallRow(side, [0x2f7a5c, 0x6b6258]), stall),
  kerb('kiosk-1175', 1175.5, 1179.5, S, 0x2f6fb5, (side) => stallRow(side, [0x2f6fb5]), stall),
  kerb('kiosks-1391', 1391, 1397, S, 0x6b6258, (side) => stallRow(side, [0x6b6258, 0xb0403a]), stall),
  kerb('bus-stalls', 1443, 1450, N, 0xb0403a, (side) => stallRow(side, [0xb0403a, 0x2f6fb5]), stall),
];

/** Spots that fall on a side road, and where the pole goes instead. */
const ASIDE: Record<string, number> = { '1 200': 198, '1 1465': 1463, '-1 159': 162, '-1 244': 241, '-1 443': 446, '-1 940': 943 };
/** Poles down one side, a span apart. */
const line = (flank: Flank, from: number, to: number): Spot[] => { const spans = Math.round((to - from) / 29); return Array.from({ length: spans + 1 }, (_, i) => { const at = Math.round(from + (to - from) * i / spans); return [ASIDE[`${flank} ${at}`] ?? at, flank, 7.5]; }); };
/** The wires are drawn along with the thing they pass. */
const LINES: Record<string, readonly Spot[]> = {
  'police-gate': line(S, 74, 200), vendors: line(S, 255, 345), 'corner-wall': line(S, 345, 500), 'chowrasta-stalls': line(S, 575, 660), 'tree-wall-2': line(S, 660, 747), 'brown-gate': line(S, 747, 870),
  'kiosk-897': line(S, 870, 1060), 'kiosk-1175': line(S, 1060, 1260), 'kiosks-1391': line(S, 1260, 1465),
  'kiosks-north': line(N, 74, 300), 'palm-wall': line(N, 300, 500), 'kiosk-722': line(N, 575, 800), 'kiosk-874': line(N, 800, 940), 'rain-tree-wall': line(N, 940, 1085), 'parts-stall': line(N, 1085, 1260), 'bus-stalls': line(N, 1260, 1440),
};

export function rnRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return EXTRAS.map(({ id, from, to, flank, away, deep, landmark }) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    const outline = (flank === S ? corners : corners.reverse()).map(spot).map(({ x, z }) => ({ x, z }));
    const poles = LINES[id.slice('rn-road/'.length)];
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
const TREES: readonly Tree[] = [
  [83, S, 13.5, 'rain', 1.1], [90, S, 15, 'mango', 1.1], [318, S, 15, 'rain', 1.1],
  [442, S, 12, 'mango', 1.1], [443, N, 12.5, 'coconut', 1.1], [449, N, 14, 'coconut', 1], [455, N, 12.5, 'mango', 1.1], [462, N, 14, 'coconut', 1.15], [467, N, 13, 'neem', 1],
  [576, S, 15, 'neem', 1], [662, S, 13, 'mango', 1.2], [670, S, 15, 'rain', 1.1], [678, S, 13, 'neem', 1.1], [685, S, 15, 'mango', 1.15], [757, S, 13.5, 'rain', 1.3],
  [846, S, 14, 'mango', 1.05], [931, N, 13.5, 'rain', 1.3], [937, N, 15, 'rain', 1.25], [947, N, 13, 'rain', 1.35], [953, N, 15, 'mango', 1.2], [960, N, 15, 'neem', 1.1],
  [1167, S, 14, 'neem', 1.1], [1249, N, 14, 'coconut', 1], [1353, S, 14, 'mango', 1.15], [1442, N, 12, 'neem', 1],
];
export function rnRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = place(projection);
  return TREES.map(([at, flank, away, kind, size]) => ({ ...spot([at, flank, away]), kind, size }));
}

/** The trees above are all there are along this road. */
export function rnRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const points = Array.from({ length: 145 }, (_, i) => spot([40 + i * 10, 1, 0]));
  const [left, right] = [Math.min(...points.map((p) => p.x)) - 14, Math.max(...points.map((p) => p.x)) + 14];
  const [top, bottom] = [Math.min(...points.map((p) => p.z)) - 14, Math.max(...points.map((p) => p.z)) + 14];
  return (x, z) => x > left && x < right && z > top && z < bottom && points.some((p) => Math.hypot(p.x - x, p.z - z) < 13);
}
