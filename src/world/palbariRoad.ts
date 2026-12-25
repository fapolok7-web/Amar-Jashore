import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import type { Face, LandmarkKit } from './landmarkKit';
import { hangWires, hoarding, looking, tarp } from './daratana';
import { block, boards, openFrame, stalls, type Block, type Board, type Side } from './jailRoadEast';
import { sheet, shutters, window } from './mujibRoad';

/**
 * The road from Daratana to Palbari, 2.2 km. Ground plans come from OpenStreetMap; storeys, colours and
 * signs were read off street photographs on Mapillary by SamsulArafin (18 June 2025, CC BY-SA 4.0). Nothing of the
 * photographs themselves is used. Backs and sides nobody photographed are guesses.
 */
const DARK = 0x17191a;
const CREAM = 0xd9cba6;
const RUST = 0x6b3a2a;

/** Which way shop fronts look: on the river side to the south-west, on the other to the north-east. */
const SW: Side = [-0.57, -0.82];
const NE: Side = [0.57, 0.82];

export const house = (options: Omit<Block, 'side' | 'frame'> & { frame?: number }, side: Side): Landmark['build'] => {
  const build = block({ frame: 0x4d5a60, ...options, side });
  return (kit) => { build(kit); };
};
/** A building of the given height up to its flat roof. */
export const plot = (top: number, far: number, build: Landmark['build']): Landmark => ({ height: top + 0.8, roof: top + 0.05, far, build });
const river = (top: number, far: number, options: Omit<Block, 'side' | 'frame' | 'top'> & { frame?: number }) => plot(top, far, house({ top, ...options }, SW));
const inland = (top: number, far: number, options: Omit<Block, 'side' | 'frame' | 'top'> & { frame?: number }) => plot(top, far, house({ top, ...options }, NE));
export const low = (side: Side, wall: number, shut: number[], awning: number | undefined, list: readonly Board[], open = -1): Landmark =>
  ({ height: 3.4, roof: 3.45, far: wall, build: stalls(side, wall, shut, awning, list, open) });

/** Flat glass and few parts: for the towers, whose windows are seen from far below. */
export const tower = (side: Side, top: number, wall: number, glass: number, storey = 3.2) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, top, wall, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, 0, L, top, top + 0.9, -0.18, 0, wall);
    if (L < 2) continue;
    const count = Math.max(1, Math.round(L / 4));
    for (let y = 3.8; y + 2 < top; y += storey) {
      for (let i = 0; i < count; i++) kit.pane(face, L * (i + 0.2) / count, L * (i + 0.8) / count, y + 0.6, y + 2.2, 0.03, glass);
      if (face.nx * side[0] - face.nz * side[1] > 0.5) kit.box(face, 0, L, y - 0.1, y + 0.1, 0, 0.3, 0xb9bfc0);
    }
  }
};

/** One storey let as shops, the columns for the next already standing. */
const columns = (build: Landmark['build']) => (kit: LandmarkKit): void => {
  build(kit);
  const L = looking(kit, ...NE).length;
  const front = looking(kit, ...NE);
  for (let u = 0.6; u < L; u += 4.2) {
    kit.box(front, u, u + 0.4, 3.4, 4.9, -0.8, -0.4, 0x8d8a83);
    for (const k of [0.05, 0.3]) kit.box(front, u + k, u + k + 0.04, 4.9, 6, -0.7, -0.66, RUST);
  }
};

/** Billboards standing on the roof of a row of shops. */
const billboards = (side: Side, build: Landmark['build'], colors: number[]) => (kit: LandmarkKit): void => {
  build(kit);
  const front = looking(kit, ...side);
  const each = front.length / colors.length;
  colors.forEach((color, i) => hoarding(kit, front, i * each + 0.1, (i + 1) * each - 0.1, 4, 5.9, 0.1, color));
};

/** Genesis Hospital: a curtain of dark green glass. */
function genesis(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 19, 0x8b9490, 'plaster', false);
  const front = looking(kit, ...SW);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, 0, L, 19, 19.8, -0.2, 0, 0x59655f);
    if (L < 2) continue;
    kit.pane(face, 0.2, L - 0.2, 3.9, 18.7, 0.03, 0x1c4a40);
    for (let y = 3.9; y < 19; y += 1.55) kit.box(face, 0.2, L - 0.2, y, y + 0.07, 0.02, 0.08, 0x9fb3aa);
    for (let u = 0.2; u < L; u += 1.6) kit.box(face, u, u + 0.06, 3.9, 18.7, 0.02, 0.08, 0x9fb3aa);
  }
  kit.pane(front, 0.4, front.length - 0.4, 0.1, 2.9, 0.03, 0x20282c);
  boards(kit, front, [{ from: 0.04, to: 0.96, y: 3, high: 1.2, fill: 0x17564a, out: 0.6, title: 'GENESIS HOSPITAL' }]);
}

/** Three floors let, the fourth only columns; one brick-red panel from top to bottom. */
function redPanel(kit: LandmarkKit): void {
  const front = block({ side: SW, top: 10, wall: 0xc9c5bb, frame: 0x6b5a4e, balcony: 0x8f8d86, shops: [0x2f6fa5, 0x33383a], parapet: 0,
    boards: [{ from: 0.05, to: 0.5, y: 3, high: 1, fill: 0x2a5f9a }, { from: 0.55, to: 0.95, y: 3, high: 1, fill: 0xd9d5cc }] })(kit);
  kit.box(front, front.length * 0.62, front.length, 4, 10, 0, 1.05, 0x9c3f34);
  openFrame(kit, 10, 13.1);
}

/** Old yellow walls with round arches, roof long gone in places. */
function yellowRuin(kit: LandmarkKit): void {
  const YELLOW = 0xc2a45c;
  kit.slab(kit.outline, 0, 5.6, YELLOW, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, 0, L, 5.2, 5.6, 0, 0.25, 0x8c7a4e);
    if (L < 4) continue;
    const count = Math.floor(L / 4);
    for (let i = 0; i < count; i++) {
      const u = L * (i + 0.5) / count;
      const arch = new THREE.Shape();
      arch.moveTo(u - 0.9, 0.3); arch.lineTo(u + 0.9, 0.3); arch.lineTo(u + 0.9, 2.9); arch.absarc(u, 2.9, 0.9, 0, Math.PI, false);
      kit.plate(face, arch, 0.03, 0.03, 0x241f18);
      if (i % 3 === 1) kit.pane(face, u + 1.1, u + 1.9, 0.2, 2.6, 0.02, 0x8a6048, 'brick');
    }
  }
}

/** Blue-grey: a windowless stair tower beside two floors, air conditioners hung outside. */
function greyBlue(kit: LandmarkKit): void {
  const [WALL, PALE] = [0x8fa3ae, 0xdfe5e6];
  kit.slab(kit.outline, 0, 7.2, WALL, 'plaster', false);
  const front = looking(kit, ...NE);
  const L = front.length;
  for (const face of kit.faces) {
    kit.box(face, 0, face.length, 7.2, 7.5, 0, 0.35, 0x4a555c);
    kit.box(face, 0, face.length, 3.5, 3.65, 0, 0.2, PALE);
  }
  // The stair tower stands on the Palbari end
  kit.box(front, L * 0.68, L, 0, 9.8, -3.4, 0.12, WALL);
  kit.box(front, L * 0.68 - 0.2, L + 0.2, 9.8, 9.95, -3.6, 0.3, 0x4a555c);
  for (const u of [0.08, 0.4]) {
    window(kit, front, L * u, 4.4, 1.9, 1.7, 0x2f3638, PALE);
    kit.box(front, L * u + 2.2, L * u + 3.1, 3.8, 4.4, 0.05, 0.4, 0xd9dcda);
  }
  shutters(kit, front, 0, L, { bay: 2.8, colors: [0x5f9aa5, 0x6e2a2e, 0x3a3f3c], open: 1 });
  sheet(kit, front, L * 0.3, L, 2.6, 1.5, 3.4, 0, 0x7b6f66);
  sheet(kit, front, 0, L * 0.3, 2.5, 1.3, 3.1, 0, 0xc23035);
  boards(kit, front, [{ from: 0, to: 0.3, y: 3.1, high: 0.95, fill: 0xc2242b, out: 0.5 }, { from: 0.72, to: 0.98, y: 3.7, high: 1.1, fill: 0xe3e8e8, title: 'পথিক', color: '#22384a' }]);
}

const PAINTINGS = [0xb8434a, 0x3f8fa8, 0xd9b83e, 0x4d8f5a, 0xd9d3c2, 0xc7683a];
/** Pictures painted by schoolchildren along a boundary wall. */
function paint(kit: LandmarkKit, face: Face, d: number): void {
  const L = face.length;
  kit.box(face, 0, L, 2.05, 2.2, -0.05, d + 0.06, 0x8d877a);
  for (let u = 0.2, n = 0; u + 2.2 < L; u += 2.7, n++) {
    kit.pane(face, u, u + 2.4, 0.4, 1.95, d + 0.01, PAINTINGS[n % 6], 'plaster');
    kit.pane(face, u + 0.3, u + 1.1, 0.5, 1.5, d + 0.02, PAINTINGS[(n + 2) % 6], 'plaster');
    kit.pane(face, u + 1.3, u + 2.1, 0.9, 1.75, d + 0.02, PAINTINGS[(n + 3) % 6], 'plaster');
  }
}
function paintedWall(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 2.1, 0xb9b3a4, 'plaster', false);
  paint(kit, looking(kit, ...NE), 0);
}
function maroonEaves(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 4.5, 0xd6ceba, 'plaster', false);
  for (const face of kit.faces) {
    kit.box(face, 0, face.length, 3.7, 3.95, 0, 0.45, 0x7d2f2c);
    for (let u = 1; u + 1.2 < face.length; u += 3.4) kit.pane(face, u, u + 1.2, 2.3, 3.4, 0.03, 0x2c3436);
  }
  const front = looking(kit, ...NE);
  kit.box(front, 0, front.length, 0, 2.1, 0, 0.12, 0xb9b3a4);
  paint(kit, front, 0.12);
}

/** Portico with four columns under a gable, set into two floors of stained concrete. */
function portico(kit: LandmarkKit): void {
  const front = block({ side: NE, top: 7, wall: 0x9b8d78, frame: 0x4a4239, every: 5, bands: 0x4c4a44, shops: [0x5a2a26, 0x3b3f40, 0x6b6f70], parapet: 0.9, boards: [
    { from: 0.03, to: 0.2, y: 4.2, high: 1.4, fill: 0x1f5f8f }, { from: 0.32, to: 0.4, y: 3.9, high: 2.6, fill: 0xc2242b },
    { from: 0.66, to: 0.8, y: 4, high: 1.2, fill: 0x20302e }, { from: 0.82, to: 0.97, y: 4, high: 1.2, fill: 0x2f62a8 },
  ] })(kit);
  const L = front.length;
  const m = L * 0.52;
  kit.box(front, m - 3, m + 3, 2.9, 3.6, 0, 1.3, 0x4d4a33);
  const gable = new THREE.Shape();
  gable.moveTo(m - 1.6, 3.6); gable.lineTo(m + 1.6, 3.6); gable.lineTo(m, 5); gable.closePath();
  kit.plate(front, gable, 1, 1.25, 0xd6d2c6);
  for (const u of [-2.8, -1.4, 1, 2.4]) kit.box(front, m + u, m + u + 0.4, 0, 2.9, 0.85, 1.25, 0xdedacf);
  kit.pane(front, m - 1, m + 1, 0.1, 2.7, 0.05, DARK, 'plaster');
  // Rusty steel for another floor
  for (let u = L * 0.35; u < L * 0.95; u += 1.4) kit.box(front, u, u + 0.12, 7.9, 11.6, -0.6, -0.48, RUST, 'plaster', -1.2);
  for (const y of [8.6, 9.8, 11]) kit.box(front, L * 0.35, L * 0.95, y, y + 0.1, -1.1, -1, RUST);
}

/** An office like a little temple: white columns, a blue gable with its name. */
function blueGable(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 3.3, 0xc9ccc8, 'plaster', false);
  const front = looking(kit, ...NE);
  const L = front.length;
  for (let i = 0; i < 5; i++) kit.box(front, (L - 0.3) * i / 4, (L - 0.3) * i / 4 + 0.3, 0, 2.7, 0.9, 1.2, 0xdfe3e4);
  sheet(kit, front, -0.2, L + 0.2, 2.65, 1.4, 3.3, 0, 0x7a3a34);
  const gable = new THREE.Shape();
  gable.moveTo(-0.2, 3.1); gable.lineTo(L + 0.2, 3.1); gable.lineTo(L / 2, 5); gable.closePath();
  kit.plate(front, gable, 0.7, 0.85, 0x264f9c);
}

/** A house still going up: brick between concrete, nothing plastered. */
export const unfinished = (top: number, side: Side, tarpaulin: boolean) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, top, 0x9a5f47, 'brick', false);
  const front = looking(kit, ...side);
  for (const face of kit.faces) {
    const L = face.length;
    for (let y = 3; y <= top; y += 3.1) kit.box(face, 0, L, y - 0.25, y, 0, 0.12, 0x9c988e);
    const count = Math.max(1, Math.round(L / 4));
    for (let i = 0; i <= count; i++) kit.box(face, Math.max(0, L * i / count - 0.17), Math.min(L, L * i / count + 0.17), 0, top, 0, 0.1, 0x9c988e);
    for (let y = 0.9; y + 1.6 < top; y += 3.1) for (let i = 0; i < count; i++) if (L > 2) kit.pane(face, L * (i + 0.3) / count, L * (i + 0.7) / count, y, y + 1.4, 0.03, 0x1c1a18, 'plaster');
  }
  openFrame(kit, top, top + 3);
  if (tarpaulin) kit.pane(front, front.length * 0.1, front.length * 0.7, top - 0.4, top + 2.6, 0.2, 0x2f7fb8, 'plaster');
};

/** White and grey, a strip of slate tiles running up between big windows. */
function tiledStrip(kit: LandmarkKit): void {
  const front = block({ side: NE, top: 16.2, wall: 0xdddcd8, frame: 0x8f999c, balcony: 0x7d8589, every: 4.2, storey: 3.2 })(kit);
  kit.box(front, front.length * 0.4, front.length * 0.58, 3.2, 17, 0, 1.1, 0x6f7678);
  for (let y = 3.6; y < 17; y += 0.5) kit.pane(front, front.length * 0.4, front.length * 0.58, y, y + 0.05, 1.12, 0xaab0b0, 'plaster');
  kit.pane(front, 0.4, front.length - 0.4, 0.1, 2.8, 0.05, DARK, 'plaster');
}

/** Weathered floors, green shutters, a garden gone wild on the roof. */
const greenShutters: Landmark['build'] = (kit) => {
  const front = block({ side: NE, top: 15.6, wall: 0xb9b4a6, frame: 0x3f9a62, bands: 0x8b867a, balcony: 0x9a9488, every: 3.8 })(kit);
  for (let u = 0.5; u + 0.8 < front.length; u += 1.6) kit.box(front, u, u + 0.8, 16.3, 17.2, -0.9, -0.2, 0x4a7a3a);
};

/** Shops with flower pots on their roof. */
const pottedShops: Landmark['build'] = (kit) => {
  stalls(NE, 0xc9bfa6, [0x7a3a2e, 0x5a4a3c], 0x9aa3a5, [{ from: 0.05, to: 0.38, y: 2.9, high: 1.7, fill: 0x20252c, out: 1, title: 'বর্ণমালা', color: '#5fa8d8' }], 2)(kit);
  const front = looking(kit, ...NE);
  for (let u = 0.3; u + 0.5 < front.length; u += 0.9) {
    kit.box(front, u, u + 0.4, 3.4, 3.75, -0.5, -0.1, 0xa35a3a);
    kit.box(front, u - 0.1, u + 0.5, 3.75, 4.3, -0.6, 0, 0x3f7a3a);
  }
};

/** Five floors of rounded balconies behind a white wall. */
const roundBalconies: Landmark['build'] = (kit) => {
  const front = block({ side: NE, top: 16.4, wall: 0xe3e5e8, frame: 0x35606a, every: 4.4, storey: 3.2 })(kit);
  const L = front.length;
  for (let y = 3.4; y + 2.8 < 16.4; y += 3.2) {
    const arch = new THREE.Shape();
    arch.moveTo(L * 0.3, y); arch.lineTo(L * 0.7, y); arch.lineTo(L * 0.7, y + 1.5); arch.absellipse(L / 2, y + 1.5, L * 0.2, 1.1, 0, Math.PI, false, 0); arch.closePath();
    kit.plate(front, arch, 0.09, 0.09, 0x2a3034);
    kit.box(front, L * 0.27, L * 0.73, y - 0.15, y, 0, 0.9, 0xeef0f1);
    kit.box(front, L * 0.27, L * 0.73, y + 0.8, y + 0.9, 0.75, 0.9, 0xeef0f1);
    for (let u = L * 0.28; u < L * 0.72; u += 0.35) kit.box(front, u, u + 0.14, y, y + 0.8, 0.77, 0.87, 0xeef0f1);
  }
};

/** A white temple, its small spire picked out in blue. */
const temple: Landmark['build'] = (kit) => {
  const [WHITE, BLUE] = [0xe6e6df, 0x2f8fc4];
  kit.slab(kit.outline, 0, 4.2, WHITE, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, -0.3, L + 0.3, 3.9, 4.2, 0, 0.3, BLUE);
    for (let u = 0.2; u + 0.9 < L; u += 1.3) {
      kit.pane(face, u, u + 0.9, 0.7, 3.2, 0.02, 0xc9c9bf, 'plaster');
      kit.pane(face, u + 0.2, u + 0.7, 1, 2.8, 0.04, 0xf1f1ea, 'plaster');
    }
  }
  const n = kit.outline.length;
  const middle = kit.outline.reduce((sum, p) => ({ x: sum.x + p.x / n, z: sum.z + p.z / n }), { x: 0, z: 0 });
  const front = looking(kit, ...SW);
  // The spire stands towards the road, curving in to a point
  const foot = { x: middle.x + front.nx * 2, z: middle.z + front.nz * 2 };
  const curve = [[1.7, 0], [1.75, 0.8], [1.5, 1.8], [1, 2.7], [0.45, 3.3], [0.01, 3.6]].map(([r, y]) => new THREE.Vector2(r, y));
  kit.geometry(new THREE.LatheGeometry(curve, 8), new THREE.Matrix4().makeTranslation(foot.x, 4.2, foot.z), WHITE);
  const strip = new THREE.BoxGeometry(0.55, 1.9, 0.2);
  for (let k = 0; k < 4; k++) kit.geometry(strip, new THREE.Matrix4().makeRotationY(k * Math.PI / 2 + Math.PI / 8).setPosition(foot.x + Math.sin(k * Math.PI / 2 + Math.PI / 8) * 1.55, 5.4, foot.z + Math.cos(k * Math.PI / 2 + Math.PI / 8) * 1.55), BLUE);
};

/** Lilac grey with cream sills, bay windows looking down both streets of the corner. */
const lilacCorner: Landmark['build'] = (kit) => {
  const [GREY, TRIM] = [0x9a9eae, 0xd9d3bd];
  kit.slab(kit.outline, 0, 10.2, GREY, 'plaster', false);
  const front = looking(kit, ...NE);
  const lane = looking(kit, -0.8, 0.6);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, 0, L, 10.2, 10.35, -0.2, 0.35, TRIM);
    for (let u = 0; u + 0.2 < L; u += 1.1) kit.box(face, u, u + 0.2, 10.35, 10.95, -0.2, 0, TRIM);
    kit.box(face, 0, L, 10.95, 11.1, -0.22, 0.02, TRIM);
    if (L < 2) continue;
    for (const y of [3.5, 6.8]) {
      kit.box(face, 0, L, y, y + 0.18, 0, 0.2, TRIM);
      if (face === front || face === lane) for (let u = 0.6; u + 3 < L; u += 4) {
        kit.box(face, u, u + 3, y + 0.18, y + 1, 0, 0.7, GREY);
        kit.box(face, u - 0.1, u + 3.1, y + 1, y + 1.1, 0, 0.85, TRIM);
        kit.pane(face, u + 0.1, u + 2.9, y + 1.15, y + 2.6, 0.04, 0x232a30);
        kit.box(face, u - 0.1, u + 3.1, y + 2.6, y + 2.8, 0, 0.85, TRIM);
      } else for (let u = 0.8; u + 1.2 < L; u += 3.6) window(kit, face, u, y + 1, 1.2, 1.4, 0x4a5560);
    }
  }
  shutters(kit, front, 0, front.length, { bay: 2.8, colors: [0x2a2c2e, 0x5a7f8a], open: 0 });
  boards(kit, front, [{ from: 0, to: 0.3, y: 2.9, high: 0.7, fill: 0x6a2f7a, out: 0.4 }, { from: 0.34, to: 0.62, y: 2.9, high: 0.7, fill: 0xb8323a, out: 0.4 }, { from: 0.36, to: 0.6, y: 3.9, high: 0.9, fill: 0xb9d5df, out: 0.75 }]);
};

const [MAUVE, POLICE] = [0xb79ea6, 0x24417f];
/** The police lines behind their mauve wall: blue posts, round lamps on every second one. */
function policeWall(kit: LandmarkKit, face: Face, d: number, tint = MAUVE): void {
  const L = face.length;
  kit.box(face, 0, L, 0, 2.2, d - 0.1, d, tint);
  kit.box(face, 0, L, 2.2, 2.3, d - 0.15, d + 0.06, 0x8b7f84);
  const lamp = new THREE.IcosahedronGeometry(0.2, 1);
  const count = Math.max(1, Math.round(L / 3.2));
  for (let i = 0; i <= count; i++) {
    const u = Math.min(L - 0.3, L * i / count);
    kit.box(face, u, u + 0.3, 0, 2.45, d - 0.12, d + 0.08, POLICE);
    if (i % 2) continue;
    const p = kit.point(face, u + 0.15, d - 0.05);
    kit.geometry(lamp, new THREE.Matrix4().makeTranslation(p.x, 2.65, p.z), 0xe6dcc0);
  }
}
const policeStore: Landmark['build'] = (kit) => {
  kit.slab(kit.outline, 0, 3.6, 0xb3aca0, 'plaster', false);
  kit.slab(kit.outline, 3.6, 3.75, 0x7f8584, 'tin');
  policeWall(kit, looking(kit, ...NE), 0.12);
};

/** Three floors with grilles; lime green trim, one side painted turquoise. */
const limeTrim: Landmark['build'] = (kit) => {
  const front = block({ side: SW, top: 10.4, wall: 0x8b9490, frame: 0x3a4246, balcony: 0x4a5256, shops: [0x33383a, 0x7a3a3a, 0x5a666a], open: 1, awning: 0x5b6063, parapet: 0, boards: [
    { from: 0.04, to: 0.3, y: 3.1, high: 1.1, fill: 0x1f7a5f }, { from: 0.35, to: 0.7, y: 3.1, high: 1, fill: 0x2f6fb0 }, { from: 0.74, to: 0.96, y: 3.1, high: 1.2, fill: 0xc9a06a }] })(kit);
  for (const y of [3.4, 6.5, 9.6]) kit.box(front, 0, front.length, y, y + 0.14, 0.9, 1.02, 0x8fc23f);
  for (const face of kit.faces) for (const y of [10.4, 11]) kit.box(face, 0, face.length, y, y + 0.14, -0.2, 0.05, 0x8fc23f);
  const side = looking(kit, -0.8, 0.6);
  kit.pane(side, 0, side.length, 3.6, 10.4, 0.09, 0x1fb3a5, 'plaster');
};

/** Talikhola mosque: rose below, pale blue above, sea green shutters under round arches, a striped minaret. */
const talikhola: Landmark['build'] = (kit) => {
  const [ROSE, PALE, SEA, EDGE] = [0xd9828a, 0xa9c8dc, 0x2f8f86, 0xa8404a];
  kit.slab(kit.outline, 0, 3.6, ROSE, 'plaster', false);
  kit.walls(kit.outline, 3.6, 10.4, PALE);
  kit.slab(kit.outline, 10.3, 10.4, 0xa9a59c);
  const front = looking(kit, 0.95, 0.1);
  for (const face of kit.faces) {
    const L = face.length;
    for (const y of [3.5, 6.9, 10.3]) kit.box(face, 0, L, y, y + 0.16, 0, 0.75, EDGE);
    kit.box(face, 0, L, 10.45, 11.2, -0.18, 0, 0xe3e6e6);
    if (L < 3) continue;
    const count = Math.max(1, Math.round(L / 3.4));
    for (let i = 0; i < count; i++) {
      const m = L * (i + 0.5) / count;
      kit.pane(face, m - 1.1, m + 1.1, 0.7, 2.5, 0.03, 0x4a3f35, 'plaster');
      for (let u = m - 1; u < m + 1.1; u += 0.28) kit.box(face, u, u + 0.05, 0.7, 2.5, 0.03, 0.08, 0xb9a88a);
      for (const y of [4.1, 7.5]) {
        const arch = new THREE.Shape();
        arch.absarc(m, y + 1.5, 0.75, 0, Math.PI, false);
        kit.plate(face, arch, 0.04, 0.04, y < 5 ? 0x6b4a3a : SEA);
        kit.pane(face, m - 1.15, m + 1.15, y, y + 1.4, 0.05, SEA, 'plaster');
        for (const u of [-0.42, 0.36]) kit.pane(face, m + u, m + u + 0.06, y, y + 1.4, 0.06, 0xd9e2e2, 'plaster');
      }
    }
  }
  kit.box(front, front.length * 0.36, front.length * 0.64, 2.65, 3.4, 0, 0.12, 0xe9e4d4);
  kit.sign(front, front.length * 0.37, front.length * 0.63, 2.7, 3.35, 0.14, { title: 'তালিখোলা জামে মসজিদ', color: '#1d6a4a', background: '#e9e4d4' });
  // Minaret on the corner nearest Palbari
  const p = kit.outline.reduce((best, q) => (q.z - q.x * 0.6 < best.z - best.x * 0.6 ? q : best));
  const n = kit.outline.length;
  const c = kit.outline.reduce((sum, q) => ({ x: sum.x + q.x / n, z: sum.z + q.z / n }), { x: 0, z: 0 });
  const [x, z] = [p.x + (c.x - p.x) * 0.2, p.z + (c.z - p.z) * 0.2];
  const put = (shape: THREE.BufferGeometry, y: number, color: number) => kit.geometry(shape, new THREE.Matrix4().makeTranslation(x, y, z), color);
  put(new THREE.CylinderGeometry(1.5, 1.6, 2, 8), 11.4, 0xdfe5e8);
  put(new THREE.CylinderGeometry(1.15, 1.15, 2.4, 8), 13.6, 0xe9e6de);
  for (let k = 0; k < 8; k++) kit.geometry(new THREE.BoxGeometry(0.3, 2.3, 0.12), new THREE.Matrix4().makeRotationY(k * Math.PI / 4).setPosition(x + Math.sin(k * Math.PI / 4) * 1.13, 13.6, z + Math.cos(k * Math.PI / 4) * 1.13), EDGE);
  put(new THREE.CylinderGeometry(1.45, 1.45, 0.25, 8), 14.9, 0xdfe5e8);
  put(new THREE.SphereGeometry(1.15, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), 15, 0x3f7a55);
  put(new THREE.ConeGeometry(0.12, 1, 5), 16.6, 0xd9c35a);
};

/** Eight floors of bare concrete, window openings still empty. */
const concreteShell: Landmark['build'] = (kit) => {
  tower(SW, 25.6, 0x9b9a95, 0x2b2c2d)(kit);
  openFrame(kit, 25.6, 28.4);
};

/** Leaning posts under a tin roof, open towards the road. */
export const timberShed = (side: Side) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, 2.3, 0x4a3f33, 'plaster', false);
  const face = looking(kit, ...side);
  const L = face.length;
  sheet(kit, face, -0.3, L + 0.3, 2.4, 1.3, 3.2, -0.6, 0x7d7a74);
  for (let u = 0.1; u < L; u += 2.2) kit.box(face, u, u + 0.12, 0, 2.5, 1.1, 1.22, 0x6b563c);
  for (let u = 0.3; u < L; u += 0.5) kit.box(face, u, u + 0.12, 0.1, 2.2, 0, 0.05, 0x7a6344);
};

// ---- Fences, walls and gates along the kerb ----

/** Black railings between cream pillars on a brick foot. */
const parkFence = (side: Side) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, 0.55, 0x8f5140, 'brick', false);
  const face = looking(kit, ...side);
  const L = face.length;
  const count = Math.max(1, Math.round(L / 3.4));
  for (let i = 0; i <= count; i++) {
    const u = Math.min(L - 0.36, L * i / count);
    kit.box(face, u, u + 0.36, 0, 2.3, -0.33, 0.03, 0xc9b98f);
  }
  for (const y of [0.75, 1.95]) kit.box(face, 0, L, y, y + 0.05, -0.17, -0.12, 0x25211d);
  for (let u = 0.45; u < L; u += 0.34) kit.pane(face, u, u + 0.05, 0.55, 2.15, -0.12, 0x25211d, 'plaster');
  const back = looking(kit, -side[0], -side[1]);
  for (let u = 0.45; u < L; u += 0.34) kit.pane(back, u, u + 0.05, 0.55, 2.15, -0.15, 0x25211d, 'plaster');
};

/** A solid wall: posts in one colour, panels in another, posters if wished. */
export const wall = (side: Side, color: number, post: number, finish: 'plaster' | 'brick' | 'tin', posters?: number) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, 2, color, finish, false);
  const face = looking(kit, ...side);
  const L = face.length;
  const count = Math.max(1, Math.round(L / 3));
  for (let i = 0; i <= count; i++) kit.box(face, Math.max(0, L * i / count - 0.16), Math.min(L, L * i / count + 0.16), 0, 2.3, 0, 0.08, post);
  kit.box(face, 0, L, 2, 2.12, -0.3, 0.05, 0x7a7468);
  if (posters !== undefined) for (let i = 0; i < count; i++) if (i % 4 !== 3) for (let k = 0; k < 3; k++) kit.pane(face, L * i / count + 0.35 + k * 0.78, L * i / count + 1.03 + k * 0.78, 0.7, 1.6, 0.02, posters, 'plaster');
};

/** Wall of the compound with a sheet-iron gate. */
function creamGate(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 2.5, CREAM, 'plaster', false);
  const face = looking(kit, ...SW);
  const L = face.length;
  for (const y of [0.9, 1.6, 2.3]) kit.box(face, 0, L, y, y + 0.07, 0, 0.04, 0x3f3a34);
  kit.pane(face, L * 0.35, L * 0.35 + 3, 0.05, 2.45, 0.06, 0x8f9a9c, 'tin');
}

/** Fatema Hospital: its name on blue tiles along a deep canopy. */
function fatemaGate(kit: LandmarkKit): void {
  const face = looking(kit, ...NE);
  const L = face.length;
  kit.slab(kit.outline, 0, 2.6, 0x5d5a52, 'plaster', false);
  kit.pane(face, L * 0.3, L * 0.62, 0, 2.6, 0.02, DARK, 'plaster');
  kit.box(face, -0.2, L + 0.2, 2.9, 4.5, -0.8, 0.5, 0xd5cfbd);
  kit.sign(face, L * 0.2, L * 0.72, 3.2, 4.3, 0.53, { title: 'ফাতেমা হাসপাতাল', subtitle: 'FATEMA HOSPITAL', background: '#1f2f63', color: '#ffffff' });
  kit.box(face, L * 0.44, L * 0.52, 4.5, 5.5, 0, 0.3, 0x6b7276);
  kit.pane(face, L * 0.445, L * 0.515, 4.95, 5.1, 0.32, 0xe8d9a0, 'plaster');
  kit.pane(face, L * 0.472, L * 0.488, 4.65, 5.4, 0.32, 0xe8d9a0, 'plaster');
}

/** Gate of the Sheba Sangha girls' school: brown pillars, a beam with its name. */
function schoolGate(kit: LandmarkKit): void {
  const face = looking(kit, ...NE);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.12, 0x8f8a80, 'plaster', false);
  for (const u of [1.4, L - 2]) kit.box(face, u, u + 0.6, 0, 4.7, -0.6, 0, 0x9c7560);
  kit.box(face, 0.4, L - 0.4, 4.7, 6, -0.7, 0.1, 0xa67d68);
  kit.sign(face, 0.6, L - 0.6, 4.8, 5.9, 0.12, { title: 'সেবা সংঘ বালিকা বিদ্যালয়, যশোর', color: '#f0e2d2', background: '#a67d68' });
  for (let u = 2.1; u < L - 2; u += 0.24) kit.box(face, u, u + 0.05, 0.1, 2.5, -0.35, -0.3, 0x5a6f78);
  kit.box(face, 2, L - 2, 2.4, 2.5, -0.36, -0.28, 0x5a6f78);
}

/** White slabs with a red edge, inside the railings where the roads part. */
function memorial(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 0.5, 0xa8604c, 'brick');
  const face = looking(kit, ...SW);
  for (let i = 0; i < 5; i++) {
    const [u, h] = [face.length * (i + 0.3) / 5, 3 + (2 - Math.abs(i - 2)) * 0.6];
    kit.box(face, u, u + 0.7, 0.5, h, -1, -0.6, 0xe6e6e1);
    kit.pane(face, u + 0.55, u + 0.7, 0.5, h, -0.58, 0xb52a30, 'plaster');
  }
}

/** Carts and tables under plastic sheets. */
export const stallRow = (side: Side, sheets: number[]) => (kit: LandmarkKit): void => {
  const face = looking(kit, ...side);
  const L = face.length;
  kit.slab(kit.outline, 0, 2.6, 0x6f6250, 'tin', false);
  const count = Math.max(1, Math.round(L / 3));
  for (let i = 0; i < count; i++) {
    const [u0, u1] = [L * i / count, L * (i + 1) / count - 0.1];
    tarp(kit, face, u0, u1, sheets[i % sheets.length], 1.2);
    kit.box(face, u0 + 0.25, u1 - 0.25, 0, 0.85, 0.2, 0.9, [0x8f3d38, 0x3f5f8a, 0x8a6a45][i % 3]);
  }
};

/** A brick wall with a round arch over its gate. */
function brickArch(kit: LandmarkKit): void {
  wall(SW, 0x99503f, 0x8a4636, 'brick')(kit);
  const face = looking(kit, ...SW);
  const m = face.length * 0.3;
  const ring = new THREE.Shape();
  ring.moveTo(m - 1.7, 0); ring.lineTo(m - 1.7, 2.3); ring.absarc(m, 2.3, 1.7, Math.PI, 0, true); ring.lineTo(m + 1.7, 0);
  ring.lineTo(m + 1.2, 0); ring.lineTo(m + 1.2, 2.3); ring.absarc(m, 2.3, 1.2, 0, Math.PI, false); ring.lineTo(m - 1.2, 0); ring.closePath();
  kit.plate(face, ring, 0, 0.22, 0x8a4030, 'brick');
  kit.pane(face, m - 1.2, m + 1.2, 0.05, 2.4, 0.03, 0x4a5458, 'tin');
}

const policeFence = (tint: number, sign = false) => (kit: LandmarkKit): void => {
  kit.slab(kit.outline, 0, 2.2, tint, 'plaster', false);
  const face = looking(kit, ...NE);
  policeWall(kit, face, 0.02, tint);
  // Clipped conifers in front
  for (let u = 1.6; u < face.length; u += 6.4) {
    const p = kit.point(face, u, 0.5);
    kit.geometry(new THREE.ConeGeometry(0.42, 1.7, 6), new THREE.Matrix4().makeTranslation(p.x, 0.95, p.z), 0x2f5a35);
  }
  if (!sign) return;
  kit.box(face, 1, 1.1, 0, 2.6, 0.2, 0.3, 0x6b4a38);
  kit.box(face, 5, 5.1, 0, 2.6, 0.2, 0.3, 0x6b4a38);
  kit.box(face, 0.8, 5.3, 2.6, 4, 0.2, 0.32, 0x1f3f8f);
  kit.sign(face, 0.9, 5.2, 2.65, 3.95, 0.34, { title: 'পুলিশ লাইন, যশোর', color: '#ffffff', background: '#1f3f8f' });
};

/** Synapse coaching: its name painted large on the wall, a gate beside it. */
function synapse(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 2.7, 0x2f6fa5, 'plaster', false);
  const face = looking(kit, ...NE);
  const L = face.length;
  kit.pane(face, L * 0.58, L - 0.3, 0.1, 2.5, 0.03, 0x33454e, 'tin');
  kit.sign(face, 0.4, L * 0.54, 0.4, 2.5, 0.03, { title: 'সিন্যাপ্স', color: '#f2f2ee', background: '#17202e' });
}

export const PALBARI_ROAD: Record<string, Landmark> = {
  // River side, from Daratana
  'way/573456666': river(6.7, 0xc2a552, { wall: 0xd3b04a, balcony: 0x7d7466, shops: [0x33383a, 0x6e2a2e], boards: [{ from: 0.05, to: 0.95, y: 3, high: 1, fill: 0x2a5f9a }] }),
  'way/573456669': river(6.6, 0xb58885, { wall: 0xc08a86, frame: 0x6e4a44, shops: [0x3a3f3c, 0x4b6b85], boards: [{ from: 0, to: 0.9, y: 3, high: 0.9, fill: 0xd9dfe2 }] }),
  'way/573456660': river(7, 0xb8b2a4, { wall: 0xc6c0b1, balcony: 0xe6e0d2, bands: 0xe6e0d2, shops: [0x4b6b85, 0x3a3f3c, 0x6b6f70], open: 1, parapet: 1.1, boards: [{ from: 0.05, to: 0.6, y: 3, high: 1, fill: 0x2461a3, title: 'ফার্নিচার' }] }),
  'way/573456551': river(3.6, 0xd2c6a4, { wall: CREAM, bands: 0xe8e2d0 }),
  'way/573456552': river(6.9, 0x7f97a4, { wall: 0x6f93a6, bands: 0xdfe5e6, frame: 0x2f3638, shops: [0x33454e, 0x5f7d8a], open: 1 }),
  'way/1013606673': river(9.9, 0x8c9faa, { wall: 0x8ea3b0, balcony: 0x5f7382, shops: [0x33383a, 0x4b6b85], awning: 0x3f6f9a }),
  'way/1013606672': low(SW, 0x857c6c, [0x4a4238, 0x3a3d40], 0x4a78a0, []),
  'way/1119930093': river(6.6, 0xa9a59a, { wall: 0xb5b0a5, shops: [0x33383a], open: 1, boards: [{ from: 0, to: 0.96, y: 3, high: 1.1, fill: 0xd8b83a }, { from: 0.02, to: 0.9, y: 4.3, high: 1.5, fill: 0x27477f }] }),
  'way/1013606670': plot(19, 0x47665d, genesis),
  'way/573556449': plot(33, 0xd3d6d6, tower(SW, 33, 0xdfe1e0, 0x5d6f78)),
  'way/1013606680': low(SW, 0x74858f, [0x5f707b], undefined, [{ from: 0.05, to: 0.6, y: 2.8, high: 1.5, fill: 0x9aa83a }]),
  'way/1013606683': river(6.6, 0xbfae84, { wall: 0xcdb98a, bands: 0x6f6148, frame: 0x4a3f30, every: 3.4 }),
  'way/1013611826': river(6.6, 0xbfae84, { wall: 0xcdb98a, bands: 0x6f6148, frame: 0x4a3f30, every: 3.4 }),
  'way/573942770': river(6.8, 0x9d998f, { wall: 0xa9a59b, balcony: 0x8b9296, shops: [0x5a666a, 0x33383a], open: 1, awning: 0x6b5a4d }),
  'way/573942772': river(6.6, 0x99917f, { wall: 0xa1957f, shops: [0x6b6f70], boards: [{ from: 0, to: 1, y: 3, high: 0.9, fill: 0x3d6b52 }] }),
  'way/573942774': river(7.1, 0xa09c92, { wall: 0xaca89d, balcony: 0x7d8589, shops: [0x5a666a, 0x4d443b], awning: 0x5b6063 }),
  'way/573942778': river(6.8, 0x948e82, { wall: 0x9d978a, bands: 0x7a7468, shops: [0x2c4a86, 0x33383a], open: 2, awning: 0xa23a34, boards: [{ from: 0.2, to: 0.36, y: 3.4, high: 1.2, fill: 0xe0c32e, title: 'সস্তা বাজার', color: '#a3262b' }, { from: 0.5, to: 0.75, y: 3.4, high: 1.1, fill: 0xc9c5b8 }] }),
  'way/573942780': river(12.8, 0x8fbccb, { wall: 0x9fd0e0, frame: 0x4f7f92, every: 4.2, boards: [{ from: 0.1, to: 0.5, y: 4.4, high: 2.2, fill: 0xb98a5a }, { from: 0.1, to: 0.9, y: 3, high: 1, fill: 0x2f6f9f }] }),
  'way/573942849': { height: 13.2, roof: 10.05, far: 0xa87468, build: redPanel },
  'way/573942851': river(9.6, 0xb0b5aa, { wall: 0xb9beb2, balcony: 0x8f9a94, shops: [0xc9c5b8, 0x8f8a80], every: 4, boards: [{ from: 0, to: 0.55, y: 3.2, high: 1, fill: 0xe4e2dc }, { from: 0.58, to: 0.95, y: 3.2, high: 1, fill: 0x7a2f62 }, { from: 0.1, to: 0.7, y: 6.3, high: 1.1, fill: 0xdfe3e6 }] }),
  'way/1013606719': river(9.6, 0x8f8a80, { wall: 0x98938a, frame: 0xd3d0c8, shops: [0x8f2a2c, 0x33383a], boards: [{ from: 0, to: 0.9, y: 3, high: 1.1, fill: 0xb8262b }, { from: 0.72, to: 0.92, y: 5.6, high: 2.6, fill: 0x23427f }] }),
  'way/573942891': low(SW, 0x9a958a, [0x4b4f50, 0x5a4a3c], 0x6b5a4d, [{ from: 0.05, to: 0.4, y: 2.9, high: 1.4, fill: 0x2a4f9a }, { from: 0.45, to: 0.9, y: 2.9, high: 1, fill: 0xd6d9d4 }], 1),
  'way/573942894': low(SW, 0x8f8a80, [0x3a3d40], 0x6b5a4d, [{ from: 0, to: 1, y: 2.9, high: 0.9, fill: 0xb7325c }]),
  'way/573942897': river(16, 0xd0ccbd, { wall: 0xdad6c8, frame: 0x8f8a7c, every: 6 }),
  'way/573943303': river(22, 0xcc9d55, { wall: 0xd8a24a, frame: 0x2f78b8, bands: 0xe6c27a, every: 5, balcony: 0x8a6a3a }),
  'way/573943305': river(6.6, 0x8f8b82, { wall: 0x9d9a92, balcony: 0x6f7376, shops: [0xd8c9a0, 0x6b6f70], boards: [{ from: 0.05, to: 0.95, y: 3.1, high: 1, fill: 0xcfd6d8 }] }),
  'way/573868833': river(9.8, 0xcfccc4, { wall: 0xdedbd2, balcony: 0x8a3038, bands: 0xc7c3b8, shops: [0x6b4a3a, 0x5a666a, 0xb7b2a5], open: 2, boards: [{ from: 0.05, to: 0.3, y: 3.1, high: 1, fill: 0xb8c4c8 }, { from: 0.4, to: 0.6, y: 3.1, high: 1.1, fill: 0x9a3f6a }, { from: 0.66, to: 0.8, y: 3.8, high: 2.2, fill: 0xdfe6ec }] }),
  'way/1013603674': river(9.9, 0xc98f7c, { wall: 0xe09a80, balcony: 0xf0ece4, frame: 0x7a4a3c, bands: 0xf0d8c8, shops: [0x33383a] }),
  'way/573868831': river(9.6, 0x46a9b5, { wall: 0x3fb3c2, frame: 0x7a4a5c, bands: 0xd98a9c, shops: [0x2f6a60, 0x2b5a55], parapet: 0.2, boards: [{ from: 0, to: 0.95, y: 3, high: 1.1, fill: 0x2a5f8f }, { from: 0.55, to: 0.95, y: 4.3, high: 1.2, fill: 0xdfe6ec }] }),
  'way/573868788': river(9.8, 0x979388, { wall: 0xa39f94, balcony: 0x7d7a72, shops: [0x5a666a, 0x33383a] }),
  'way/573868789': river(13, 0xc3c7c7, { wall: 0xd5d8d8, bands: 0x4d565c, frame: 0x3a4246, every: 3.6 }),
  'way/573868790': river(9.8, 0x7d9aa0, { wall: 0x7fa3ab, balcony: 0xe3e8e8, frame: 0xdfe5e6, shade: 0xe3e8e8, every: 3.8 }),
  'way/573868791': river(6.8, 0xccbf9a, { wall: 0xd8cba4, bands: 0xe8dfc2, frame: 0x6b5a44, shade: 0xe8dfc2 }),
  'way/573869074': river(16, 0xd3d8da, { wall: 0xe2e6e7, frame: 0x2f78b8, balcony: 0x9aa6ac, every: 3.8 }),
  'way/573869045': river(6.6, 0x86807a, { wall: 0x938d84, balcony: 0x2f3436, bands: 0x8f4a3e }),
  'way/573869037': low(SW, 0xc3beb0, [0x3a3430, 0x4a4038], 0x7a5a4a, []),
  'way/573906761': river(6.6, 0x8c9ba4, { wall: 0x97a7b0, frame: 0x3f5560 }),
  'way/573906764': river(6.7, 0xb5ad9a, { wall: 0xc0b8a4, balcony: 0x7d7a72 }),
  'way/573907190': river(6.6, 0xb3a887, { wall: 0xbfb392, bands: 0x8f866c }),
  'way/573907191': river(6.6, 0xc7ab58, { wall: 0xd3b45c, frame: 0x6b4a34 }),
  'way/573907192': { height: 4.3, roof: 4.25, far: 0xd3d6d2, build: temple },
  'way/573907195': river(6.8, 0x9c8a80, { wall: 0xaa978c, bands: 0x7a3030, balcony: 0x6b5a50, shops: [0x4a4038] }),
  'way/573907196': river(6.8, 0xa9a698, { wall: 0xb5b1a2, shops: [0x5a666a, 0x33383a] }),
  'way/573907199': river(6.8, 0x99958a, { wall: 0xa5a195, frame: 0x5a554c, bands: 0x7f7a6e, every: 2.6, shops: [0x33383a, 0x5a666a], open: 3, boards: [{ from: 0.05, to: 0.3, y: 3, high: 1, fill: 0x2f4a5a }, { from: 0.34, to: 0.7, y: 3, high: 1, fill: 0xd3d6cf }, { from: 0.75, to: 0.84, y: 2.7, high: 1.6, fill: 0x2a62b0 }] }),
  'way/573907200': low(SW, 0x4fa5b5, [0x3f93a5], undefined, []),
  'way/1013553140': low(SW, 0xcfccc0, [0xc9743a, 0xa9a69a], undefined, []),
  'way/1013553135': { height: 11.2, roof: 10.45, far: 0x7f8f88, build: limeTrim },
  'way/1013553129': low(SW, 0x9a958a, [0x5a4a3c, 0x33383a], 0x7b6f66, [{ from: 0.1, to: 0.8, y: 2.9, high: 1, fill: 0x2f6fb0 }], 1),
  'way/1013553100': low(SW, 0x8f8a7c, [0x4a5a66, 0x33383a], 0x6b5a4d, [{ from: 0.1, to: 0.6, y: 2.9, high: 0.9, fill: 0xb8323a }]),
  'way/1013553104': river(9.8, 0xc6c7c4, { wall: 0xd6d7d4, frame: 0x59666c, balcony: 0x8f989c, shops: [0x5a666a, 0x6b4a3a], awning: 0x7b6f66 }),
  'way/1013553109': low(SW, 0x99503f, [0x7a7a76, 0x5b5148], undefined, []),
  'way/1013553112': river(3.6, 0x9d9a92, { wall: 0xa8a59c }),
  'way/573454497': river(12.9, 0x98978f, { wall: 0xa3a199, frame: 0x3fa9d8, every: 3.4 }),
  'way/573454499': low(SW, 0x7d7264, [0x8a3a34, 0x4a4238], 0x6b5a4d, [{ from: 0, to: 0.9, y: 2.8, high: 0.8, fill: 0xb8323a }]),
  'way/573454891': { height: 28.4, roof: 25.65, far: 0x93928d, build: concreteShell },
  'way/1013553071': river(3.4, 0x8b8578, { wall: 0x968f80 }),
  'way/573454909': river(9.8, 0xc3bb9e, { wall: 0xd0c7a8, frame: 0x7a5a44, balcony: 0x9a5a48, bands: 0x9a5a48 }),
  'way/573454903': river(6.8, 0xb9b8ac, { wall: 0xc6c5b8, frame: 0x59666c }),
  'way/573454915': river(9.9, 0xc9d0d4, { wall: 0xdce1e3, frame: 0x2f78a8, shade: 0x7fb5cf, balcony: 0x2f8fb8, bands: 0x7fb5cf, shops: [0x2f5f7a, 0x33383a, 0x5a666a], open: 2, awning: 0x6b6f70, boards: [{ from: 0.04, to: 0.4, y: 3.1, high: 1, fill: 0x2a5f9a }, { from: 0.45, to: 0.7, y: 3.1, high: 1, fill: 0xd9dfe2 }, { from: 0.74, to: 0.96, y: 3.1, high: 1, fill: 0x2f7a5c }] }),

  // The other side
  'way/573456875': { height: 4.9, roof: 3.45, far: 0x8d8778, build: columns(stalls(NE, 0x9a9486, [0x5a666a, 0x33383a, 0x4a4238], undefined, [
    { from: 0.02, to: 0.17, y: 2.75, high: 1.5, fill: 0xe6e8ea, title: 'KAI', subtitle: 'কাই এ্যালুমিনিয়াম', color: '#24307a' },
    { from: 0.19, to: 0.34, y: 2.75, high: 1.5, fill: 0xe6e8ea, title: 'KAI', subtitle: 'কাই এ্যালুমিনিয়াম', color: '#24307a' },
    { from: 0.36, to: 0.6, y: 2.75, high: 1.4, fill: 0x2a2230 }, { from: 0.63, to: 0.95, y: 2.75, high: 1, fill: 0x9fb6c2 }], 4)) },
  'way/573456879': { height: 4.9, roof: 3.45, far: 0x7a756b, build: columns(stalls(NE, 0x85807a, [0x2a2c2e, 0x3a3d40], undefined, [{ from: 0, to: 0.3, y: 2.9, high: 1.1, fill: 0x2f7a4c }, { from: 0.6, to: 0.95, y: 2.8, high: 0.8, fill: 0xd6d9d4 }], 1)) },
  'way/1013915340': low(NE, 0x8d877a, [0x8a7358, 0x4a5a66], 0x7b6f66, [{ from: 0, to: 0.45, y: 2.8, high: 1.1, fill: 0x2a4a5a }, { from: 0.48, to: 1, y: 2.8, high: 1.2, fill: 0x9fb0b4 }]),
  'way/1013915341': low(NE, 0x9a9486, [0x6d8a94, 0x26282a], undefined, [{ from: 0.02, to: 0.98, y: 2.7, high: 2.3, fill: 0x2a7a80, title: 'গ্যালারী' }], 1),
  'way/573456860': { height: 6, roof: 3.45, far: 0x8a5a50, build: billboards(NE, stalls(NE, 0x857c6c, [0x2a2c2e, 0x5a4a3c], 0xb5323a, [], 0), [0xe0d6c8]) },
  'way/573456850': { height: 5.7, roof: 5.65, far: 0xb39a5e, build: yellowRuin },
  'way/573456838': { height: 9.9, roof: 7.25, far: 0x8798a2, build: greyBlue },
  'way/1014232397': { height: 4.5, roof: 4.55, far: 0xc6bca8, build: maroonEaves },
  'way/1013868903': low(NE, 0xd9d3c2, [0xc9c2ae, 0x6b6f70], 0x9a3a34, []),
  'way/573582641': low(NE, 0xcfb258, [0x8a7a48], undefined, []),
  'way/573582643': low(NE, 0xb9ad8c, [0x5a666a, 0x33383a], 0x6b5c50, [{ from: 0.1, to: 0.6, y: 2.9, high: 1.3, fill: 0xb9d0c2 }], 1),
  'way/573582644': low(NE, 0x8f8a80, [0x33383a, 0x6b4a38], 0x5b6063, [{ from: 0, to: 1, y: 2.9, high: 1, fill: 0xb5323a }]),
  'way/573576796': inland(6.9, 0x6fb0cb, { wall: 0x6fc0de, frame: 0xe6ecee, shade: 0xe6ecee, bands: 0xe6ecee, shops: [0x5a666a, 0x4d443b], open: 1, awning: 0x7b6f66, boards: [{ from: 0.1, to: 0.4, y: 3, high: 1, fill: 0xa63a34 }, { from: 0.45, to: 0.7, y: 3, high: 0.9, fill: 0xd9d5cc }] }),
  'way/573576797': low(NE, 0x857c6c, [0x33383a, 0x4a5a66], 0x5b6063, [{ from: 0.1, to: 0.45, y: 2.9, high: 1.1, fill: 0xd8b83a }, { from: 0.55, to: 0.9, y: 2.9, high: 1.1, fill: 0xd8b83a }]),
  'way/573576798': plot(25, 0xc3c5c3, (kit) => {
    tower(NE, 25, 0xcfd0cc, 0x4fae8c)(kit);
    const front = looking(kit, ...NE);
    kit.box(front, front.length * 0.72, front.length, 6, 14, 0, 0.35, 0xb03a38);
  }),
  'way/573576803': low(NE, 0x5f97a0, [0x3f7797, 0x4a8aa5], 0x6b6f70, []),
  'way/573576804': inland(6.9, 0x74aeb4, { wall: 0x7fc4c8, frame: 0x4a6a70, balcony: 0xdfe8e8, shade: 0xdfe8e8 }),
  'way/573576805': inland(6.6, 0x4f86ad, { wall: 0x4f93c4, balcony: 0x3a6f9c, frame: 0x7a5236, bands: 0x35648c }),
  'way/573576806': inland(6.8, 0x4f86ad, { wall: 0x4f93c4, frame: 0x7a5236, shade: 0xdfe5e6, bands: 0x35648c, shops: [0x33383a, 0x5a666a], open: 1, awning: 0x7b6f66 }),
  'way/573576809': low(NE, 0x5f574a, [0x2a2c2e, 0x3a3530], 0x4f4a42, [{ from: 0.1, to: 0.5, y: 3.3, high: 1.2, fill: 0xb9bf4a, out: 0.9 }, { from: 0.55, to: 0.85, y: 2.9, high: 1.6, fill: 0x9a6fae, out: 0.9 }], 1),
  'way/573576873': inland(13, 0xa3b0b8, { wall: 0xaab9c2, frame: 0x2f78c0, balcony: 0x6e3a36, bands: 0xdfe5e6, every: 3.8 }),
  'way/573576875': plot(6.8, 0x9f9b90, (kit) => {
    const front = block({ side: NE, top: 6.8, wall: 0xb5b2a7, frame: 0x6a4036, bands: 0x5f5b52, shops: [0x6b6f70, 0x7a756b], parapet: 0 })(kit);
    // Lattice of brick around the roof
    for (const face of kit.faces) {
      kit.box(face, 0, face.length, 7.55, 7.7, -0.15, 0, 0x6b5a4a);
      for (let u = 0; u + 0.2 < face.length; u += 0.45) kit.box(face, u, u + 0.2, 6.8, 7.55, -0.12, -0.02, 0x7a6552);
    }
    boards(kit, front, [{ from: 0.1, to: 0.25, y: 3.2, high: 2, fill: 0x4a93b8 }]);
  }),
  'way/573576877': { height: 6, roof: 3.45, far: 0x7d8790, build: (kit) => {
    stalls(NE, 0x8f8674, [0x6b6f70, 0x5f574a], undefined, [])(kit);
    const front = looking(kit, ...NE);
    hoarding(kit, front, 0.1, front.length * 0.48, 3.9, 5.9, 0.1, 0x3f8fc0);
    hoarding(kit, front, front.length * 0.52, front.length - 0.1, 3.9, 5.9, 0.1, 0x3a86b8);
    kit.sign(front, 0.3, front.length * 0.48 - 0.2, 4.4, 5.6, 0.14, { title: 'ST AIR TRAVELS', color: '#f2f6f8', background: '#3f8fc0' });
  } },
  'way/573576882': { height: 7.9, roof: 7.05, far: 0x8f8472, build: portico },
  'way/1013868818': { height: 4.6, roof: 3.35, far: 0xa9b0b4, build: blueGable },
  'way/573588580': { height: 12.4, roof: 9.45, far: 0x94634e, build: unfinished(9.4, NE, true) },
  'way/1013915377': { height: 9.4, roof: 6.45, far: 0x94634e, build: unfinished(6.4, NE, false) },
  'way/573588584': plot(16.2, 0xc9caca, tiledStrip),
  'way/573588586': inland(15.6, 0xd3d8da, { wall: 0xe2e6e7, frame: 0x2f62b8, balcony: 0xb08a5a, every: 3.8 }),
  'way/573588590': { height: 3.4, roof: 3.45, far: 0x94634e, build: (kit) => kit.slab(kit.outline, 0, 3.4, 0x9a5f47, 'brick', false) },
  'way/573588597': { height: 6, roof: 3.45, far: 0x857c6c, build: billboards(NE, stalls(NE, 0x857c6c, [0x3f5f73, 0x8a7a5c, 0x33383a], 0x5b5148, [{ from: 0.05, to: 0.3, y: 2.6, high: 0.9, fill: 0xb8262b }]), [0xc9793a, 0xc9c5a0]) },
  'way/573588596': { height: 12.8, roof: 9.85, far: 0x7f7b72, build: (kit) => {
    block({ side: NE, top: 9.8, wall: 0x8b877d, frame: 0x59666c, balcony: 0x6b675f, every: 4, parapet: 0 })(kit);
    openFrame(kit, 9.8, 12.7);
  } },
  'way/573588591': inland(16.2, 0xc6c9ca, { wall: 0xd9dcdd, frame: 0x6f8088, balcony: 0xeceeee, bands: 0xb5babb, every: 3.6 }),
  'way/573588535': { height: 9.6, roof: 9.65, far: 0x85878a, build: (kit) => {
    kit.slab(kit.outline, 0, 9.6, 0x8f9194, 'plaster', false);
    // Blind walls, ventilation holes in rows
    for (const face of kit.faces) {
      kit.box(face, 0, face.length, 9.2, 9.6, 0, 0.12, 0x6f7174);
      for (const y of [6.2, 6.9]) for (let u = 1; u + 0.4 < face.length; u += 1.3) kit.pane(face, u, u + 0.35, y, y + 0.35, 0.02, 0x2a2c2e, 'plaster');
    }
    const front = looking(kit, ...NE);
    kit.pane(front, front.length * 0.3, front.length * 0.7, 0.05, 2.9, 0.03, 0x4a4d50, 'tin');
  } },
  'way/573588536': inland(19.4, 0xb9bcbc, { wall: 0xcbcdca, frame: 0x2f62c8, every: 4, bands: 0xa9acaa }),
  'way/573588540': { height: 4.3, roof: 3.45, far: 0xa39a86, build: pottedShops },
  'way/1013868827': { height: 16.4, roof: 15.65, far: 0xa8a497, build: greenShutters },
  'way/573588542': inland(6.8, 0x4f86a8, { wall: 0x5a96bd, frame: 0xc9d6dc, bands: 0x35648c, shops: [0x4f86a8, 0x3f6f8f], boards: [{ from: 0.1, to: 0.5, y: 3, high: 0.9, fill: 0xd3dadc }] }),
  'way/573588534': plot(23, 0xb3bab8, tower(NE, 23, 0xc3c9c6, 0x5fae90)),
  'way/573588530': { height: 17.2, roof: 16.45, far: 0xd3d6d9, build: roundBalconies },
  'way/573588529': inland(9.9, 0xbfc0bb, { wall: 0xcfd0ca, frame: 0x59666c, balcony: 0x9aa3a5, shops: [0x5a666a, 0x33383a] }),
  'way/573588519': inland(9.8, 0xa3a29a, { wall: 0xb0afa6, frame: 0x6b5a4c, balcony: 0x8f8d86, shops: [0x7a4a3a, 0x33383a], boards: [{ from: 0.1, to: 0.45, y: 3, high: 0.9, fill: 0xb8323a }] }),
  'way/573588520': inland(12.6, 0xc3bda9, { wall: 0xd2ccb6, frame: 0x59666c, bands: 0xb0a88f, balcony: 0xd9d3bd, shops: [0x5a4a3c, 0x33383a], boards: [{ from: 0.05, to: 0.6, y: 3, high: 0.9, fill: 0x2f5a8a }] }),
  'way/573569778': { height: 11.1, roof: 10.25, far: 0x8f93a3, build: lilacCorner },
  'way/573549331': { height: 3.8, far: 0x8f8a86, build: policeStore },
  'way/573549333': { height: 3.8, far: 0x8f8a86, build: policeStore },
  'way/573488342': inland(4.6, 0xa9623f, { wall: 0xb06a45, frame: 0xd9d3c2 }),
  'way/573455971': low(NE, 0x857c6c, [0x4a4238, 0x33383a, 0x5a4a3c], 0x6b6258, [{ from: 0.02, to: 0.18, y: 3.2, high: 1.2, fill: 0xd3b93a }, { from: 0.22, to: 0.38, y: 3.2, high: 1.4, fill: 0xb9c4c8 }, { from: 0.8, to: 0.94, y: 2.9, high: 1.2, fill: 0xc23a40 }], 2),
  'way/573456017': inland(12.8, 0xc3c7c9, { wall: 0xd6dadb, frame: 0x59666c, balcony: 0x6f5a5a, bands: 0xaab0b2, every: 3.8 }),
  'way/573455977': inland(9.8, 0x3f9f9a, { wall: 0x35b0a8, frame: 0xd9e2e2 }),
  'way/533522319': { height: 11.2, far: 0xb5a3ab, build: talikhola },
  'way/573456141': low(NE, 0xb8788a, [0x9a5f70, 0x5a4a4c], 0xa86a7a, []),
};

// ---- Everything along the kerb is placed by its distance from Daratana ----

/** Middle of the road: metres from the crossing, then metres east and south of it. */
const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [203.5, -174.5, -103.9], [232.4, -201.7, -113.6], [239.5, -208.5, -115.7], [261.1, -225.3, -129.2], [282.3, -242.8, -141.3], [443.6, -376.6, -231.2], [483.9, -408.7, -255.7], [515.7, -437.5, -269.1], [590.8, -508.1, -294.8], [700.6, -603.2, -349.6], [731.2, -627.6, -368.1], [754.4, -641.5, -386.7], [772.9, -655.0, -399.2], [802.9, -678.8, -417.6], [857.2, -723.5, -448.3], [909.5, -768.4, -475.2], [975.0, -825.4, -507.6], [1009.7, -853.9, -527.4], [1027.3, -868.0, -537.8], [1050.9, -888.2, -550.1], [1065.1, -899.3, -558.8], [1106.9, -930.7, -586.6], [1138.0, -951.6, -609.5], [1206.3, -999.0, -658.8], [1282.3, -1044.4, -719.6], [1302.3, -1057.2, -735.0], [1324.8, -1073.9, -750.1], [1354.2, -1097.0, -768.4], [1389.1, -1124.7, -789.5], [1431.0, -1160.2, -811.9], [1509.4, -1225.4, -855.3], [1518.5, -1232.6, -860.8], [1521.9, -1235.4, -862.9], [1622.9, -1317.1, -922.2], [1630.4, -1323.2, -926.6], [1639.8, -1330.6, -932.4], [1685.7, -1366.8, -960.6], [1730.0, -1398.0, -992.1], [1753.4, -1414.2, -1009.0], [1772.9, -1423.2, -1026.3], [1783.0, -1428.3, -1035.0], [1788.2, -1430.3, -1039.8], [1804.6, -1437.4, -1054.6], [1836.3, -1451.1, -1083.2], [1865.7, -1461.4, -1110.7], [1871.1, -1462.8, -1115.9], [1905.7, -1471.9, -1149.3], [1926.4, -1477.2, -1169.3], [1940.6, -1479.5, -1183.3], [1949.9, -1479.2, -1192.6], [2052.8, -1474.0, -1295.4], [2079.9, -1474.3, -1322.5], [2107.8, -1475.8, -1350.3], [2127.8, -1477.6, -1370.3], [2137.3, -1479.4, -1379.6], [2147.8, -1483.8, -1389.1], [2160.1, -1489.7, -1399.9], [2172.4, -1496.8, -1410.0], [2228.6, -1534.7, -1451.4],
];
/** 1 on the river side, -1 on the other. */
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

interface Extra { id: string; from: number; to: number; flank: Flank; away?: number; deep?: number; landmark: Landmark }
const kerb = (id: string, from: number, to: number, flank: Flank, far: number, build: Landmark['build'], more: { height?: number; deep?: number; away?: number } = {}): Extra =>
  ({ id: `palbari-road/${id}`, from, to, flank, away: more.away, deep: more.deep, landmark: { height: more.height ?? 2.2, far, build } });

const REDDISH = 0x9a4038;
const EXTRAS: readonly Extra[] = [
  kerb('park-fence-1', 372, 385, 1, 0x7a6a55, parkFence(SW)), kerb('park-fence-2', 385.3, 397, 1, 0x8a5a48, wall(SW, 0x96604a, 0x8a5644, 'brick')),
  kerb('cream-gate', 398, 411, 1, CREAM, creamGate, { height: 2.5 }),
  kerb('green-fence-1', 427, 452, 1, 0x7a6a55, parkFence(SW)), kerb('green-fence-2', 452.2, 474, 1, 0x7a6a55, parkFence(SW)),
  kerb('memorial', 453, 463, 1, 0xd5d3cc, memorial, { height: 3, away: 13, deep: 2 }),
  kerb('painted-wall', 445, 454, -1, 0xa3806c, paintedWall),
  kerb('hospital-fence', 498, 531, -1, REDDISH, wall(NE, 0xb0a794, REDDISH, 'plaster')),
  kerb('fatema-gate', 532, 545, -1, 0xb3ad9d, fatemaGate, { height: 4.5, deep: 0.8 }),
  kerb('green-stalls', 562, 575, -1, 0x4d6a58, stallRow(NE, [0x3f7a5c, 0x4a8a68]), { height: 2.7, deep: 2.2, away: 10.2 }),
  kerb('school-wall', 597, 618, -1, 0x5f7a64, wall(NE, 0x8f8878, 0x5f7a64, 'plaster')),
  kerb('school-gate', 620, 632, -1, 0x9c7560, schoolGate, { height: 0.5, deep: 0.7 }),
  kerb('tarpaulins', 655, 673, -1, 0x6f6a60, stallRow(NE, [0x4a5f78, 0x33383a, 0x3f7fa8, 0x8f8f86]), { height: 2.7, deep: 1.8, away: 10.2 }),
  kerb('poster-wall-1', 675, 699, -1, 0xb0a08c, wall(NE, 0xc6bba4, REDDISH, 'plaster', 0x3f6fb0)), kerb('poster-wall-2', 699.5, 724, -1, 0xb0a08c, wall(NE, 0xc6bba4, REDDISH, 'plaster', 0x3f6fb0)),
  kerb('mossy-bricks', 813, 836, 1, 0x7f5a48, wall(SW, 0x86584a, 0x7d6a5a, 'brick')),
  kerb('synapse', 818, 830, -1, 0x2c4f70, synapse, { height: 2.7 }),
  kerb('garden-wall-1', 906, 932, 1, 0x9c9584, wall(SW, 0xaaa290, 0x8f8878, 'plaster')), kerb('garden-wall-2', 932.5, 958, 1, 0x9c9584, wall(SW, 0xaaa290, 0x8f8878, 'plaster')),
  kerb('brick-arch', 1127, 1135, 1, 0x8f4c3c, brickArch),
  kerb('building-site', 1168, 1186, 1, 0x7f8c94, wall(SW, 0x8fa0aa, 0x7a6552, 'tin')),
  kerb('white-wall', 1236, 1249, 1, 0xb9b4a6, wall(SW, 0xc9c5b8, 0x8f8a7e, 'plaster')),
  kerb('round-balconies-wall', 1409, 1428, -1, 0xd3d6d9, wall(NE, 0xe0e2e4, 0xb9bfc4, 'plaster')),
  kerb('police-wall-1', 1585, 1612, -1, MAUVE, policeFence(MAUVE)),
  kerb('police-wall-2', 1653, 1680, -1, MAUVE, policeFence(MAUVE)), kerb('police-wall-3', 1680.3, 1707, -1, MAUVE, policeFence(MAUVE), { away: 9.8 }),
  kerb('police-wall-4', 1707.3, 1732, -1, 0xb9bfca, policeFence(0xc3c8d2)), kerb('police-wall-5', 1732.3, 1752, -1, 0xb9bfca, policeFence(0xc3c8d2, true)),
  kerb('green-wall', 1534, 1562, 1, 0x7f9a80, wall(SW, 0xb9c4b5, 0x3f7a55, 'plaster')),
  kerb('timber-shed-1', 1877, 1885, -1, 0x5f5444, timberShed(NE), { height: 3, deep: 2.6, away: 10.8 }),
  kerb('timber-shed-2', 1903, 1908, 1, 0x5f5444, timberShed(SW), { height: 3, deep: 2.4, away: 10.8 }),
  kerb('logs', 1990, 2003, 1, 0x5a4a3a, (kit) => {
    const face = looking(kit, 0.95, 0.1).length > 4 ? looking(kit, 0.95, 0.1) : looking(kit, ...SW);
    for (let k = 0; k < 6; k++) kit.box(face, 0.3 + k * 0.3, face.length - 0.4 - (k % 3), k < 4 ? 0 : 0.45, k < 4 ? 0.45 : 0.9, -0.5 - (k % 4) * 0.5, -0.05 - (k % 4) * 0.5, [0x6b563f, 0x7a6348, 0x5a4836][k % 3]);
  }, { height: 0.9, deep: 2.2, away: 10 }),
  kerb('blue-shed', 2018, 2032, -1, 0x3a4a60, stallRow(NE, [0x2a55b8, 0x2f5fc0]), { height: 2.7, deep: 2, away: 10.6 }),
  kerb('tin-stalls', 2098, 2111, 1, 0x6f675a, timberShed(SW), { height: 3, deep: 2.6, away: 10.8 }),
];

/** Poles with wires between them, each row drawn along with the thing it is named after. */
const LINES: Record<string, readonly Spot[]> = {
  'park-fence-1': [246, 272, 298, 322, 348].map((at) => [at, -1, 8.4]),
  'cream-gate': [348, 376, 402, 430].map((at) => [at, -1, 8.4]),
  'green-fence-1': [394, 420, 446, 470].map((at) => [at, 1, 8.4]),
  'hospital-fence': [508, 534, 562].map((at) => [at, 1, 8.4]),
  'school-wall': [562, 590, 616, 642].map((at) => [at, 1, 8.4]),
  'poster-wall-1': [642, 668, 694, 720, 746].map((at) => [at, 1, 8.4]),
  'mossy-bricks': [746, 772, 798, 824, 850].map((at) => [at, 1, 8.4]),
  'garden-wall-1': [850, 876, 902, 930, 958].map((at) => [at, 1, 8.4]),
  'brick-arch': [1016, 1044, 1076, 1100, 1122, 1148].map((at) => [at, 1, 8.4]),
  'building-site': [1148, 1174, 1200, 1226].map((at) => [at, 1, 8.4]),
  'white-wall': [1226, 1252, 1278, 1304, 1330].map((at) => [at, 1, 8.4]),
  'round-balconies-wall': [1360, 1388, 1412, 1440, 1466].map((at) => [at, -1, 8.4]),
  'green-wall': [1488, 1514, 1540, 1566, 1592].map((at) => [at, 1, 8.4]),
  'police-wall-2': [1592, 1618, 1636, 1672, 1698].map((at) => [at, 1, 8.4]),
  'police-wall-4': [1698, 1724, 1750, 1776, 1802].map((at) => [at, 1, 8.4]),
  'timber-shed-1': [1830, 1856, 1882, 1908, 1934].map((at) => [at, -1, 8.4]),
  'blue-shed': [1986, 2012, 2038, 2064, 2090].map((at) => [at, -1, 8.4]),
  'tin-stalls': [2100, 2126, 2150, 2176].map((at) => [at, 1, 8.4]),
};

export const palbariRoadPoles = (projection: GeoProjection) => Object.values(LINES).flat().map((pole) => ({ ...place(projection)(pole), at: pole.join(' ') }));

export function palbariRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return EXTRAS.map(({ id, from, to, flank, away = 9.4, deep = 0.35, landmark }) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    const outline = (flank === 1 ? corners : corners.reverse()).map(spot);
    const line = LINES[id.slice('palbari-road/'.length)];
    if (!line) return { id, landmark, outline };
    // Where two groups meet, only the first puts up the pole
    const there = line.flatMap((pole, n) => (standing.has(String(pole)) ? [n] : []));
    for (const pole of line) standing.add(String(pole));
    return { id, outline, landmark: { ...landmark, build: (kit: LandmarkKit) => {
      landmark.build(kit);
      hangWires(kit, line.map(spot), line.slice(1).map((_, n) => [n, n + 1] as const), there);
    } } };
  });
}

const TREES: readonly (readonly [at: number, flank: Flank, away: number, kind: TreeKind, size: number])[] = [
  [257, 1, 12.6, 'rain', 1.25],
  [342, -1, 13, 'mango', 1.3], [352, -1, 13, 'neem', 1.2],
  [376, 1, 12.6, 'neem', 1], [384, 1, 13, 'mango', 1.1], [392, 1, 12.6, 'rain', 1.1],
  [430, 1, 12.6, 'neem', 1.2], [440, 1, 12.6, 'neem', 1], [448, 1, 12.6, 'palm', 0.9], [468, 1, 12.6, 'neem', 0.9],
  [443, -1, 13, 'rain', 1.2], [451, -1, 12.6, 'mango', 1.2],
  [488, -1, 13, 'mango', 1.3], [500, -1, 12.6, 'debdaru', 0.9], [505, -1, 12.6, 'debdaru', 1], [510, -1, 12.6, 'debdaru', 0.95],
  [520, -1, 12.6, 'debdaru', 1], [525, -1, 12.6, 'debdaru', 0.95], [529, -1, 13, 'coconut', 1.1],
  [578, -1, 12.6, 'debdaru', 0.9], [583, -1, 12.6, 'debdaru', 1], [588, -1, 12.6, 'coconut', 1.1], [593, -1, 12.6, 'coconut', 1], [600, -1, 12.6, 'mango', 1], [608, -1, 12.6, 'neem', 1], [616, -1, 12.6, 'mango', 1.05],
  [637, -1, 13, 'rain', 1.2], [647, -1, 13, 'mango', 1.1], [658, -1, 14.5, 'rain', 1.3], [670, -1, 14.5, 'mango', 1.3], [681, -1, 12.6, 'rain', 1.2], [692, -1, 12.6, 'mango', 1.3], [703, -1, 12.6, 'rain', 1.25], [714, -1, 12.6, 'mango', 1.2], [723, -1, 13, 'mango', 1.1],
  [816, 1, 12.6, 'coconut', 1.05], [821, 1, 13, 'coconut', 0.95], [827, 1, 12.6, 'mango', 1], [833, 1, 12.6, 'coconut', 0.9], [821, -1, 13, 'mango', 0.9],
  [909, 1, 12.6, 'mango', 1.1], [918, 1, 12.6, 'neem', 1.1], [927, 1, 12.6, 'mango', 1.15], [936, 1, 12.6, 'neem', 1], [945, 1, 12.6, 'mango', 1.1], [954, 1, 12.6, 'neem', 1],
  [1027, -1, 12.6, 'palm', 1], [1036, -1, 12.6, 'debdaru', 0.9],
  [1074, -1, 12.6, 'debdaru', 1.1], [1080, -1, 12.6, 'neem', 1.1], [1087, -1, 12.6, 'mango', 1.1], [1103, -1, 13, 'mango', 0.9],
  [1127, 1, 12.6, 'debdaru', 1.1], [1150, 1, 12.6, 'mango', 0.9],
  [1156, -1, 12.6, 'coconut', 0.9], [1161, -1, 12.6, 'mango', 1.1], [1166, -1, 12.6, 'neem', 0.9],
  [1200, 1, 13, 'mango', 1],
  [1234, 1, 21, 'mango', 0.88], [1237, 1, 20.6, 'neem', 1], [1268, 1, 12.6, 'rain', 1.12], [1269, 1, 12.6, 'mango', 0.94], [1236, -1, 11.8, 'mango', 0.88],
  [1274, -1, 12.6, 'neem', 1.12], [1281, -1, 12.8, 'mango', 0.94], [1289, -1, 13.4, 'coconut', 1.06], [1285, 1, 12.8, 'coconut', 0.92], [1299, 1, 12.2, 'mango', 1.05],
  [1303, 1, 14, 'neem', 1.18], [1313, 1, 12.8, 'coconut', 0.99], [1316, 1, 13, 'mango', 1.11], [1382, -1, 11.4, 'neem', 0.92], [1391, -1, 11.8, 'mango', 1.05],
  [1410, -1, 12.6, 'neem', 0.99], [1361, 1, 12.6, 'mango', 0.97], [1363, 1, 12.6, 'rain', 1.1], [1395, 1, 12.6, 'mango', 1.03],
  [1411, 1, 13.6, 'rain', 1.17], [1418, 1, 14.2, 'neem', 0.97], [1427, 1, 13, 'mango', 1.1], [1435, 1, 13.6, 'rain', 1.23], [1465, 1, 12.6, 'mango', 0.92], [1474, 1, 18.6, 'neem', 1.05],
  [1485, 1, 16.6, 'mango', 1.18], [1428, -1, 12.8, 'mango', 0.84], [1448, -1, 13.4, 'neem', 0.95], [1463, -1, 14, 'mango', 1.06], [1471, -1, 14.2, 'neem', 0.89],
  [1532, 1, 12.8, 'mango', 1.01], [1541, 1, 13.4, 'rain', 1.15], [1550, 1, 14, 'neem', 1.29], [1559, 1, 12.8, 'mango', 1.08], [1568, 1, 13.4, 'mango', 1.22], [1577, 1, 14, 'rain', 1.01],
  [1586, 1, 12.8, 'neem', 1.15], [1591, 1, 12.6, 'mango', 1.29], [1604, 1, 14, 'mango', 1.08], [1586, -1, 12.8, 'coconut', 0.97], [1596, -1, 13.4, 'mango', 1.1],
  [1606, -1, 14, 'coconut', 1.23], [1616, -1, 14.5, 'rain', 1.65], [1625, -1, 17, 'coconut', 1.1], [1681, -1, 12.8, 'mango', 1.06], [1690, -1, 13.4, 'coconut', 1.2],
  [1699, -1, 14, 'rain', 1.34], [1708, -1, 12.8, 'mango', 1.13], [1717, -1, 13.4, 'debdaru', 1.27], [1726, -1, 14, 'mango', 1.06], [1735, -1, 12.8, 'coconut', 1.2],
  [1744, -1, 13.4, 'rain', 1.34], [1686, 1, 13, 'neem', 0.88], [1694, 1, 12.6, 'mango', 1], [1704, 1, 17.4, 'neem', 1.12], [1714, 1, 19, 'mango', 0.94], [1722, 1, 13.4, 'neem', 1.06],
  [1731, 1, 14, 'mango', 0.88], [1756, -1, 12.8, 'rain', 1.06], [1765, -1, 13.4, 'mango', 1.2], [1774, -1, 14, 'mango', 1.34], [1783, -1, 11.8, 'neem', 1.13],
  [1800, -1, 11.4, 'coconut', 1.27], [1808, -1, 14, 'rain', 1.06], [1817, -1, 12.2, 'mango', 1.2], [1826, -1, 13.4, 'mango', 1.34], [1836, -1, 14, 'neem', 1.13],
  [1845, -1, 12.8, 'coconut', 1.27], [1774, 1, 11.4, 'mango', 1.06], [1787, 1, 13.4, 'neem', 1.2], [1800, 1, 16.2, 'rain', 1.34], [1824, 1, 12.8, 'coconut', 1.13],
  [1833, 1, 13.4, 'mango', 1.27], [1842, 1, 14, 'neem', 1.06], [1850, 1, 12.8, 'rain', 1.2], [1860, 1, 13.4, 'coconut', 1.34], [1861, 1, 12.6, 'rain', 1.14], [1876, 1, 13.4, 'mango', 1.3],
  [1901, 1, 12.6, 'rain', 1.46], [1874, -1, 13, 'mango', 1.01], [1896, -1, 13.6, 'neem', 1.15], [1914, -1, 14.2, 'coconut', 1.29], [1928, -1, 13, 'mango', 1.08],
  [1936, -1, 13.6, 'mango', 1.22], [1944, -1, 14.2, 'neem', 1.01], [1948, -1, 12.6, 'coconut', 1.15], [1912, 1, 12.8, 'rain', 1.1], [1930, 1, 12.6, 'mango', 1.25],
  [1960, 1, 12.8, 'rain', 1.17], [1968, 1, 13.4, 'rain', 1.33], [1977, 1, 14, 'mango', 1.1], [1986, 1, 12.8, 'neem', 1.25], [1995, 1, 14.2, 'rain', 1.4], [2008, 1, 14, 'rain', 1.17],
  [2017, 1, 12.8, 'mango', 1.33], [1994, -1, 13, 'mango', 0.97], [2002, -1, 13.6, 'neem', 1.1], [2010, -1, 14.2, 'rain', 1.23], [2036, -1, 13, 'mango', 1.03],
  [2046, -1, 13.6, 'neem', 1.17], [2055, -1, 14.2, 'mango', 0.97], [2064, -1, 13, 'neem', 1.1], [2073, -1, 13.6, 'rain', 1.23], [2088, -1, 12.6, 'mango', 1.03],
  [2095, -1, 13, 'neem', 1.17], [2106, -1, 13.6, 'mango', 0.97], [2117, -1, 14.2, 'neem', 1.1], [2127, -1, 13, 'rain', 1.23], [2044, 1, 13.2, 'neem', 0.92], [2047, 1, 12.6, 'mango', 1.05],
  [2064, 1, 12.6, 'rain', 1.18], [2096, 1, 12.6, 'neem', 0.99], [2106, 1, 15.4, 'mango', 1.11], [2117, 1, 14.4, 'rain', 0.92], [2121, 1, 12.6, 'neem', 1.05], [2170, -1, 13, 'rain', 1.5],
  [2180, -1, 12.2, 'mango', 1.1], [2205, -1, 13, 'mango', 1.2], [2214, -1, 13, 'neem', 1], [2178, 1, 11.4, 'neem', 1], 
];

export function palbariRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = place(projection);
  return TREES.map(([at, flank, away, kind, size]) => ({ ...spot([at, flank, away]), kind, size, at: `${at} ${flank}` }));
}

/** The planted trees above are all there are along this road. */
export function palbariRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const points = Array.from({ length: 199 }, (_, i) => spot([242 + i * 10, 1, 0]));
  const [west, east] = [Math.min(...points.map((p) => p.x)) - 15, Math.max(...points.map((p) => p.x)) + 15];
  const [north, south] = [Math.min(...points.map((p) => p.z)) - 15, Math.max(...points.map((p) => p.z)) + 15];
  return (x, z) => x > west && x < east && z > north && z < south && points.some((p) => Math.hypot(p.x - x, p.z - z) < 14.5);
}
