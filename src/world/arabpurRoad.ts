import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import { LandmarkKit, type Face } from './landmarkKit';
import { hangWires, looking } from './daratana';
import { block, boards, openFrame, stalls, type Block, type Side } from './jailRoadEast';
import { sheet, shutters, window } from './mujibRoad';
import { house, low, plot, stallRow, timberShed, unfinished, wall } from './palbariRoad';

/**
 * From Palbari round the bend and down the bypass to Arabpur, 1.4 km. Ground plans come from OpenStreetMap; storeys,
 * colours and signs were read off street photographs on Mapillary by mozammel (17 November 2022) and SamsulArafin
 * (18 June 2025), CC BY-SA 4.0. Nothing of the photographs themselves is used. South of the bend they show the
 * west side only, so the houses opposite are left as the city makes them.
 */
const DARK = 0x17191a;
const CONCRETE = 0x9c988e;
const BLUE_GLASS = 0x2f62b8;

/** Which way the fronts look: at the crossing, along the link, and down the bypass. */
const CROSSING: Side = [-0.64, -0.76];
const LINK: Side = [-0.27, -0.96];
const EAST: Side = [0.99, 0.14];
const OPPOSITE: Side = [0.55, 0.83];

type Look = Omit<Block, 'side' | 'frame' | 'top'> & { frame?: number };
const link = (top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, LINK));
const west = (top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, EAST));

/** White balusters under a rail, along the edge of a roof. */
function balustrade(kit: LandmarkKit, face: Face, y: number, color: number): void {
  for (let u = 0.1; u + 0.16 < face.length; u += 0.7) kit.box(face, u, u + 0.16, y, y + 0.75, -0.2, -0.04, color);
  kit.box(face, 0, face.length, y + 0.75, y + 0.9, -0.25, 0.03, color);
}

/** Royal Community Center: steel blue, painted pictures between the floors, a low gable on the roof. */
function royal(kit: LandmarkKit): void {
  const [BLUE, EDGE] = [0x4f93ae, 0x37708a];
  kit.slab(kit.outline, 0, 13, BLUE, 'plaster', false);
  const front = looking(kit, ...CROSSING);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, 0, L, 13, 13.9, -0.2, 0.05, EDGE);
    if (L < 2) continue;
    for (const y of [3.4, 6.6, 9.8]) {
      kit.box(face, 0, L, y - 0.1, y + 0.1, 0, 0.18, EDGE);
      if (face !== front) for (let u = 1; u + 1.3 < L; u += 3.4) window(kit, face, u, y + 1, 1.3, 1.3, 0xd9e2e6);
    }
  }
  const L = front.length;
  const gable = new THREE.Shape();
  gable.moveTo(0, 13.9); gable.lineTo(L, 13.9); gable.lineTo(L / 2, 15.2); gable.closePath();
  kit.plate(front, gable, -0.2, 0.05, EDGE);
  shutters(kit, front, 0, L, { bay: 2.8, colors: [0x2f7fb0, 0x33454e], open: 1 });
  boards(kit, front, [
    { from: 0.12, to: 0.88, y: 10.4, high: 1.9, fill: 0xb06a4a }, { from: 0.18, to: 0.5, y: 10.6, high: 1.5, fill: 0xd9b83e, out: 0.34 },
    { from: 0.12, to: 0.88, y: 7.1, high: 2, fill: 0x20303e, title: 'রয়েল কমিউনিটি সেন্টার', color: '#e8c94a' },
    { from: 0.12, to: 0.88, y: 4, high: 1.8, fill: 0x8f3d44 }, { from: 0.55, to: 0.84, y: 4.2, high: 1.4, fill: 0x3f8fa8, out: 0.34 },
  ]);
}

/** Orange plaster on the corner of the crossing: blue windows, a dark band over the shops, terrace above. */
function orangeCorner(kit: LandmarkKit): void {
  const [ORANGE, PALE] = [0xc47a3c, 0xe3cfae];
  kit.slab(kit.outline, 0, 6.9, ORANGE, 'plaster', false);
  const fronts = [looking(kit, ...EAST), looking(kit, 0.14, -0.99)];
  for (const face of kit.faces) {
    const L = face.length;
    balustrade(kit, face, 6.9, PALE);
    if (L < 2) continue;
    kit.box(face, 0, L, 6.6, 6.9, 0, 0.35, PALE);
    for (let u = 0.8; u + 1.4 < L; u += 3) window(kit, face, u, 4.4, 1.4, 1.4, 0x2f78c0, PALE);
    if (!fronts.includes(face)) continue;
    shutters(kit, face, 0, L, { bay: 2.7, colors: [0x33383a, 0x2f6a60, 0x5a666a], open: 1 });
    kit.box(face, 0, L, 2.8, 3.7, 0, 0.9, 0x3a3f42);
  }
  fronts.forEach((face, i) => boards(kit, face, [
    { from: 0.03, to: 0.24, y: 2.85, high: 0.95, fill: 0xc2303a, out: 1.05 }, { from: 0.27, to: 0.48, y: 2.85, high: 0.95, fill: i ? 0x1f5f8f : 0x17564a, out: 1.05 },
    { from: 0.52, to: 0.7, y: 2.85, high: 0.95, fill: 0xd9dcd6, out: 1.05 }, { from: 0.74, to: 0.97, y: 2.85, high: 0.95, fill: 0x1f6b45, out: 1.05 },
  ]));
}

/** The school's grey hall: a dark grille across the front, its green board below. */
function schoolHall(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 4.8, 0x8f8c85, 'plaster', false);
  const front = looking(kit, ...EAST);
  const L = front.length;
  for (const face of kit.faces) {
    kit.box(face, 0, face.length, 3.9, 4.8, 0, 0.3, 0xa5a29a);
    for (let u = 0.3; u < face.length; u += 0.6) kit.pane(face, u, u + 0.08, 3.95, 4.75, 0.31, 0x7a776f, 'plaster');
  }
  kit.pane(front, 0.2, L - 0.2, 0.7, 3.8, 0.02, 0x2a2624, 'plaster');
  for (let u = 0.4; u < L - 0.2; u += 0.4) kit.box(front, u, u + 0.05, 0.7, 3.8, 0.02, 0.07, 0x4a4440);
  kit.box(front, 0.1, L - 0.1, 1.4, 2.8, 0.1, 0.24, 0x145a3a);
  kit.sign(front, 0.15, L - 0.15, 1.45, 2.75, 0.26, { title: 'ইন্টারন্যাশনাল স্কুল এন্ড কলেজ', color: '#f0f2ea', background: '#145a3a' });
}

/** Six floors of bare brick with small concrete balconies, the shops below already let. */
function brickTower(kit: LandmarkKit): void {
  const top = 19;
  kit.slab(kit.outline, 0, top, 0x95604c, 'brick', false);
  const front = looking(kit, ...EAST);
  for (const face of kit.faces) {
    const L = face.length;
    if (L < 1.5) continue;
    const count = Math.max(1, Math.round(L / 4));
    for (let y = 3.5; y <= top; y += 3.1) {
      kit.box(face, 0, L, y - 0.15, y + 0.1, 0, 0.1, CONCRETE);
      if (y + 2.4 > top) continue;
      for (let i = 0; i < count; i++) {
        kit.pane(face, L * (i + 0.28) / count, L * (i + 0.72) / count, y + 0.7, y + 2.2, 0.03, 0x1c1a18, 'plaster');
        if (face !== front || i % 2) continue;
        kit.box(face, L * (i + 0.1) / count, L * (i + 0.9) / count, y - 0.1, y + 0.05, 0, 1, CONCRETE);
        kit.box(face, L * (i + 0.1) / count, L * (i + 0.9) / count, y + 0.05, y + 0.85, 0.88, 1, 0x8a5a48, 'brick');
      }
    }
  }
  shutters(kit, front, 0, front.length, { bay: 2.8, colors: [0x5a666a, 0x33383a], open: 1 });
  boards(kit, front, [{ from: 0.02, to: 0.3, y: 2.9, high: 1, fill: 0x20252c }, { from: 0.34, to: 0.62, y: 2.9, high: 1, fill: 0xc9743a }, { from: 0.66, to: 0.97, y: 2.9, high: 1, fill: 0x3a4a44 }]);
}

/** Whitewashed cube with a taller stair tower at one end. */
function whiteCube(kit: LandmarkKit): void {
  const front = block({ side: EAST, top: 6.8, wall: 0xc9cdd2, frame: 0x3a4a5a, parapet: 0.6, shops: [0x5a666a, 0x33383a], boards: [
    { from: 0.05, to: 0.4, y: 3, high: 1.1, fill: 0x2a5f9a }, { from: 0.45, to: 0.8, y: 3, high: 1.1, fill: 0xc9743a }] })(kit);
  kit.box(front, 0, front.length * 0.36, 6.8, 9.6, -4, 0.05, 0xc9cdd2);
  kit.pane(front, front.length * 0.12, front.length * 0.26, 7.5, 8.9, 0.08, 0x27363c);
}

/** The old bank house: red edges, tall glass above, blue doors on a raised step. */
function redTrim(kit: LandmarkKit): void {
  const [WHITE, RED, DOOR] = [0xd3d2cd, 0xb5402f, 0x2f7fc0];
  kit.slab(kit.outline, 0, 7, WHITE, 'plaster', false);
  const front = looking(kit, ...EAST);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, -0.1, L + 0.1, 6.9, 7.15, -0.3, 0.45, RED);
    kit.box(face, 0, L, 3.3, 3.5, 0, 0.3, RED);
    if (L < 2) continue;
    const count = Math.max(1, Math.round(L / 3.2));
    for (let i = 0; i <= count; i++) kit.box(face, Math.max(0, L * i / count - 0.15), Math.min(L, L * i / count + 0.15), 0, 6.9, 0, 0.12, face === front ? RED : WHITE);
    for (let i = 0; i < count; i++) {
      const [u0, u1] = [L * i / count + 0.3, L * (i + 1) / count - 0.3];
      kit.pane(face, u0, u1, 4.2, 6.5, 0.03, 0x33424a);
      kit.box(face, (u0 + u1) / 2 - 0.04, (u0 + u1) / 2 + 0.04, 4.2, 6.5, 0.02, 0.08, WHITE);
      if (face !== front) continue;
      if (i % 2) window(kit, face, u0 + 0.4, 1.1, 1.4, 1.4, 0x4a4238);
      else {
        kit.pane(face, u0 + 0.3, u1 - 0.3, 0.2, 2.6, 0.03, DARK, 'plaster');
        for (const u of [u0 - 0.1, u1 - 0.5]) kit.box(face, u, u + 0.6, 0.2, 2.6, 0.03, 0.1, DOOR);
      }
    }
  }
  const L = front.length;
  kit.box(front, 0, L, 0, 0.2, 0, 0.6, 0xa9a59b);
  boards(kit, front, [{ from: 0.36, to: 0.6, y: 3.5, high: 0.75, fill: 0x1d2f45, out: 0.45 }, { from: 0.42, to: 0.52, y: 4.6, high: 1.9, fill: 0x3f9fd0, out: 0.2 }]);
  // Plants kept on the roof
  for (let u = 1; u + 0.8 < L; u += 2.1) kit.box(front, u, u + 0.7, 7.15, 7.9, -1.2, -0.5, 0x4a7a3a);
}

/** Old rose-brown floors with pilasters and green shutters. */
function rosePilasters(kit: LandmarkKit): void {
  const [ROSE, BROWN] = [0xb07a66, 0x6e4438];
  kit.slab(kit.outline, 0, 6.9, ROSE, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    for (const y of [3.4, 6.7]) kit.box(face, 0, L, y, y + 0.22, 0, 0.3, BROWN);
    if (L < 2) continue;
    const count = Math.max(1, Math.round(L / 3.2));
    for (let i = 0; i <= count; i++) kit.box(face, Math.max(0, L * i / count - 0.22), Math.min(L, L * i / count + 0.22), 0, 6.9, 0, 0.2, BROWN);
    for (let i = 0; i < count; i++) for (const y of [0.9, 4.3]) kit.pane(face, L * (i + 0.3) / count, L * (i + 0.7) / count, y, y + 1.5, 0.03, 0x2f5a4a, 'plaster');
  }
}

/** The green direction signs that span the whole bypass, held by two lattice pillars. */
const PILLAR = (kit: LandmarkKit): void => {
  for (const face of kit.faces) for (let y = 0; y < 7.6; y += 0.95) kit.box(face, 0, face.length, y, y + 0.12, -0.05, 0.02, 0x6f7a7c);
  kit.slab(kit.outline, 0, 0.5, 0x9a968c, 'plaster', false);
  for (const face of kit.faces) kit.box(face, 0, 0.12, 0, 8.4, -0.12, 0, 0x6f7a7c);
};
function gantry(kit: LandmarkKit): void {
  PILLAR(kit);
  const face = looking(kit, ...EAST);
  for (const y of [6.3, 8.2]) kit.box(face, 0.2, 0.4, y, y + 0.16, 0, 19, 0x6f7a7c);
  for (let d = 1; d < 19; d += 2) kit.box(face, 0.24, 0.34, 6.4, 8.3, d, d + 0.1, 0x6f7a7c);
  // What drivers coming up from Arabpur read
  const [near, far] = [kit.point(face, 0.3, 0), kit.point(face, 0.3, 19)];
  const board = LandmarkKit.facesOf([far, near, { x: near.x, z: near.z - 1 }])[0];
  [[1, 6.6], [7.1, 12], [12.5, 18]].forEach(([u0, u1], i) => {
    kit.box(board, u0, u1, 6.2, 8.4, 0.12, 0.22, 0x12573c);
    if (!i) kit.sign(board, u0 + 0.1, u1 - 0.1, 6.3, 8.3, 0.24, { title: 'ঢাকা', subtitle: 'DHAKA', color: '#f2f5f2', background: '#12573c' });
    kit.pane(LandmarkKit.facesOf([near, far, { x: near.x, z: near.z + 1 }])[0], 19 - u1, 19 - u0, 6.2, 8.4, 0.12, 0x5f686a, 'plaster');
  });
}

/** A whitewashed arch over the lane to the mosque. */
function archGate(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 0.1, 0x8f8a80, 'plaster', false);
  const face = looking(kit, ...EAST);
  const L = face.length;
  const m = L / 2;
  const half = L / 2 - 0.7;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.lineTo(0.7, 0); shape.lineTo(0.7, 3); shape.absarc(m, 3, half, Math.PI, 0, true); shape.lineTo(L - 0.7, 0); shape.lineTo(L, 0);
  shape.lineTo(L, 4); shape.absellipse(m, 4, m, 1.9, 0, Math.PI, false, 0); shape.closePath();
  kit.plate(face, shape, -0.35, 0, 0xc6c3ba);
  const ring = new THREE.Shape();
  ring.absarc(m, 3, half + 0.35, 0, Math.PI, false); ring.absarc(m, 3, half + 0.05, Math.PI, 0, true); ring.closePath();
  kit.plate(face, ring, 0, 0.06, 0x3f6f5a);
}

/** Panels of blue and cream between red posts, faded by the rain. */
const panelWall: Landmark['build'] = (kit) => {
  wall(EAST, 0x7fa9bd, 0xa8443a, 'plaster')(kit);
  const face = looking(kit, ...EAST);
  const count = Math.max(1, Math.round(face.length / 3));
  for (let i = 1; i < count; i += 3) kit.pane(face, face.length * i / count + 0.2, face.length * (i + 1) / count - 0.2, 0.2, 1.9, 0.02, 0xc9b98f, 'plaster');
};

/** Concrete blocks in red and white where the verge drops away. */
const crashBarrier: Landmark['build'] = (kit) => {
  const face = looking(kit, ...EAST);
  kit.slab(kit.outline, 0, 0.85, 0xdad8d0, 'plaster', false);
  for (let u = 0; u + 0.7 <= face.length; u += 1.4) kit.pane(face, u, u + 0.7, 0.02, 0.85, 0.02, 0xb8322c, 'plaster');
};

/** Split bamboo between thin posts. */
const bamboo: Landmark['build'] = (kit) => {
  kit.slab(kit.outline, 0, 1.5, 0x6f5d41, 'plaster', false);
  const face = looking(kit, ...EAST);
  for (let u = 0.1; u + 0.1 < face.length; u += 0.45) kit.box(face, u, u + 0.09, 0, 1.75 + (Math.round(u * 7) % 3) * 0.1, 0, 0.05, 0x8f7a54);
};

/** The rose house with deep balconies behind the red shops, which the map does not know. */
const roseHouse = house({ top: 10, wall: 0xc98f8c, frame: 0x5a4a4a, balcony: 0xe3d3cf, bands: 0xe3d3cf, shade: 0xe3d3cf, every: 3.4 }, EAST);
/** One old storey under a dark flat roof. */
const creamHouse: Landmark['build'] = (kit) => {
  kit.slab(kit.outline, 0, 3.6, 0xc7b48c, 'plaster', false);
  for (const face of kit.faces) {
    kit.box(face, 0, face.length, 3.45, 3.7, 0, 0.5, 0x4a5248);
    for (let u = 0.8; u + 1.2 < face.length; u += 2.8) kit.pane(face, u, u + 1.2, 1, 2.5, 0.03, 0x6b3a2a, 'plaster');
  }
};

export const ARABPUR_ROAD: Record<string, Landmark> = {
  // From the crossing at Palbari, north side
  'way/533521979': { height: 14, roof: 13.05, far: 0x4c8ca6, build: royal },
  'way/573454998': plot(6.6, 0xb8ab88, (kit) => {
    house({ top: 6.6, wall: 0xc9bb94, frame: 0x5a4a3a, bands: 0x8f7f5f, shops: [0x4a4238, 0x33383a], open: 1, parapet: 0 }, CROSSING)(kit);
    for (const face of kit.faces) sheet(kit, face, -0.3, face.length + 0.3, 6.5, 0.9, 7.2, -0.6, 0x7a3f34);
  }),
  'way/573455000': low(CROSSING, 0x857c6c, [0x4a4238, 0x33383a], 0x6b6258, [{ from: 0.1, to: 0.4, y: 2.9, high: 0.9, fill: 0xb8323a }], 1),
  'way/573455024': low(CROSSING, 0xb9a65e, [0x6b6f70, 0x33383a], 0x7b6f66, [{ from: 0.05, to: 0.5, y: 2.9, high: 1, fill: 0xd9d5cc }], 0),
  'way/573455026': { height: 12.6, roof: 9.65, far: 0x94634e, build: unfinished(9.6, CROSSING, false) },
  'way/573455033': link(9.8, 0xc3c1b4, { wall: 0xd3d0c0, frame: 0x59666c, balcony: 0x9aa3a5, shops: [0xc9a83a, 0x5a666a], open: 1, boards: [{ from: 0.05, to: 0.6, y: 3, high: 1, fill: 0xd8b83a }] }),
  'way/573455035': link(13, 0x6f97aa, { wall: 0x7aa7bc, frame: 0x3a5563, balcony: 0xe3e8e8, bands: 0xdfe5e6, every: 3.6 }),
  'way/573455037': link(6.7, 0x5f93ae, { wall: 0x6aa3c0, frame: 0xdfe5e6, balcony: 0xe3e8e8, shops: [0x33454e, 0x5a666a] }),
  'way/573455039': link(6.6, 0xb5b0a2, { wall: 0xc3beb0, frame: 0x59666c, shops: [0x5a666a, 0x33383a], awning: 0x6b6f70 }),
  'way/573455041': link(6.8, 0xc3c7c7, { wall: 0xd3d7d7, frame: 0x59666c, shops: [0x33383a, 0x4b6b85], boards: [{ from: 0.05, to: 0.9, y: 3, high: 0.9, fill: 0x4a2f7a }] }),
  'way/573455043': link(9.8, 0xccd0d0, { wall: 0xdcdfde, frame: 0x59666c, balcony: 0x8f989c, shops: [0x5a666a, 0x6b4a3a] }),
  'way/573455046': link(9.8, 0xbcb9ae, { wall: 0xcac7bb, frame: 0x6b5a4c, bands: 0xa9a598, shops: [0x33383a, 0x5a666a] }),
  'way/558296082': plot(13, 0xccced0, (kit) => {
    const front = block({ side: LINK, top: 13, wall: 0xdcdedd, frame: BLUE_GLASS, bands: 0xb9bdbd, every: 2.8 })(kit);
    kit.box(front, front.length * 0.7, front.length, 4, 11, 0, 0.25, 0xb8262b);
  }),
  // The turquoise house opposite the crossing
  'way/573456363': plot(6.8, 0x4a9fa5, house({ top: 6.8, wall: 0x4fb0b5, frame: 0xdfe8e8, balcony: 0xdfe8e8, shade: 0xdfe8e8 }, OPPOSITE)),

  // Round the bend and down the bypass, west side
  'way/572773415': west(12.9, 0xc6c9c9, { wall: 0xd5d8d7, frame: 0x59666c, balcony: 0x8f989c, every: 3.8, shops: [0x5a666a, 0x33383a], awning: 0x6b6f70 }),
  'way/572773414': west(9.7, 0x8f908d, { wall: 0x9b9c99, frame: 0xe3e6e8, bands: 0x7f807c, shade: 0x85867f, shops: [0x33383a, 0x4b6b85], boards: [{ from: 0.05, to: 0.9, y: 3, high: 0.9, fill: 0x2f7a5c }] }),
  'way/572773355': plot(6.9, 0xa07060, rosePilasters),
  'way/572773359': low(EAST, 0x6f675a, [0x4a4238, 0x33383a, 0x5a4a3c], 0x6b5f52, [{ from: 0.05, to: 0.3, y: 2.9, high: 1.1, fill: 0x2a5f9a }, { from: 0.55, to: 0.75, y: 2.9, high: 1, fill: 0x3f93b5 }], 2),
  'way/572773360': low(EAST, 0x7a7062, [0x33383a, 0x5a4a3c], 0x5f574a, [{ from: 0.4, to: 0.9, y: 2.9, high: 0.8, fill: 0x8f8a80 }], 0),
  'way/1014553639': { height: 3.4, roof: 3.45, far: 0x5f5444, build: timberShed(EAST) },
  'way/572773332': low(EAST, 0x9a958a, [0x2f6a60, 0x4a4238], 0x6b6f70, [{ from: 0.05, to: 0.7, y: 2.9, high: 1, fill: 0x2f7a5c }], 1),
  'way/572773331': { height: 7.9, roof: 7.05, far: 0xc6bfb6, build: redTrim },
  'way/1014553640': low(EAST, 0x94604c, [0x3f8fb8, 0x33383a], 0x6b5a4d, [{ from: 0.1, to: 0.6, y: 2.4, high: 1.2, fill: 0x2f7fb8 }], 1),
  'way/572773329': plot(9.7, 0xc6c8c8, (kit) => {
    house({ top: 9.7, wall: 0xd6d8d7, frame: 0x59666c, balcony: 0x9a3a34, bands: 0x33383c, shops: [0x33383a, 0x5a666a] }, EAST)(kit);
    const front = looking(kit, ...EAST);
    kit.box(front, 0, front.length, 9.7, 10.6, 0, 0.12, 0x26292c);
    kit.pane(front, front.length * 0.78, front.length * 0.96, 3.8, 9.5, 0.16, 0x3f93c0, 'plaster');
  }),
  'way/572773327': west(9.8, 0xa3ab8c, { wall: 0xb5bd9c, frame: 0x4a5a48, balcony: 0x7a7f6a, bands: 0xd3d3bd }),
  'way/572773308': plot(9.6, 0x8a4a40, (kit) => {
    kit.slab(kit.outline, 0, 9.6, 0x95483e, 'brick', false);
    for (const face of kit.faces) {
      const L = face.length;
      for (const y of [3.3, 6.4, 9.5]) kit.box(face, 0, L, y, y + 0.2, 0, 0.3, 0xb9b0a2);
      if (L > 2) for (const y of [4.2, 7.3]) for (let u = 0.8; u + 1.3 < L; u += 2.9) window(kit, face, u, y, 1.3, 1.4, 0x3f8fc8);
    }
    const front = looking(kit, ...EAST);
    shutters(kit, front, 0, front.length, { bay: 2.7, colors: [0x3a6f8f, 0x33383a], open: 1 });
    sheet(kit, front, 0, front.length, 2.6, 1.05, 3.2, 0, 0x6b6f70);
    boards(kit, front, [{ from: 0.05, to: 0.35, y: 3.1, high: 0.9, fill: 0xc9973a }, { from: 0.6, to: 0.9, y: 3.1, high: 0.9, fill: 0x2a6f9a }]);
  }),
  'way/572773309': low(EAST, 0x9a958a, [0x33383a, 0x5a666a], undefined, [{ from: 0.1, to: 0.8, y: 2.8, high: 0.9, fill: 0x2a5f9a }]),
  'way/572773265': plot(12.6, 0xa8653f, (kit) => {
    const front = block({ side: EAST, top: 12.6, wall: 0xb96f45, frame: 0x4a3a30, balcony: 0x8a8d8c, shade: 0x8f8a80, parapet: 0.4 })(kit);
    kit.box(front, 0, front.length, 9.5, 12.7, 0, 1, 0x8f908c);
  }),
  'way/572773264': west(12.8, 0xb5b0a2, { wall: 0xc3beaf, frame: 0x59666c, balcony: 0x7d8589, bands: 0xa39f92, every: 3.8 }),
  'way/572773262': west(9.8, 0x9d998e, { wall: 0xaba79b, frame: 0x59666c, bands: 0x89857a }),
  'way/572773261': west(12.7, 0x8b98a1, { wall: 0x98a6b0, frame: 0x46555e, balcony: 0x6f7c85, every: 3.8 }),
  'way/572773259': plot(6.8, 0x8595a0, (kit) => {
    const front = block({ side: EAST, top: 6.8, wall: 0x92a3af, frame: 0x3f4d56, balcony: 0xc3ced4, bands: 0xc3ced4, shops: [0x4a555c, 0x33383a] })(kit);
    for (let u = 0.1; u + 0.3 < front.length; u += (front.length - 0.5) / 4) kit.box(front, u, u + 0.3, 0, 6.8, 0.65, 0.95, 0xc3ced4);
  }),
  'way/572773258': low(EAST, 0x9a958a, [0x4a4238], 0x7a3a34, []),
  'way/572773254': plot(9.8, 0xb0ada4, (kit) => {
    const front = block({ side: EAST, top: 9.8, wall: 0xbfbcb3, frame: 0x4a5a5f, balcony: 0x7a4a3c, bands: 0x8f8c84, every: 3.4 })(kit);
    // Louvred screen over the stairs
    const L = front.length;
    kit.pane(front, L * 0.36, L * 0.52, 3.8, 6.2, 0.05, 0x4a3a30, 'plaster');
    for (let y = 3.9; y < 6.2; y += 0.3) kit.box(front, L * 0.36, L * 0.52, y, y + 0.08, 0.05, 0.16, 0x9a8a76);
  }),
  'way/572773252': west(9.9, 0xcaccc9, { wall: 0xdadcd8, frame: 0x2f7a80, bands: 0xb5b8b4, shade: 0xb5b8b4 }),
  'way/572773136': west(6.7, 0xb5b3ab, { wall: 0xc3c1b8, frame: 0x2f7a80 }),
  'way/572773135': plot(9.8, 0x7f8c96, (kit) => {
    block({ side: EAST, top: 9.8, wall: 0x8c9aa5, frame: 0x3f4d56, bands: 0xa9b0b4, parapet: 0 })(kit);
    for (const face of kit.faces) for (const u of [0, face.length - 0.35]) kit.box(face, u, u + 0.35, 0, 9.8, 0, 0.12, 0xa9b0b4);
  }),
  'way/572773134': low(EAST, 0x6e4a40, [0x5a3a34, 0x7a4a40], 0x7d6a5f, [{ from: 0.1, to: 0.35, y: 2.8, high: 1, fill: 0xb8262b }]),
  'way/572773144': plot(6.9, 0xb39a70, (kit) => {
    block({ side: EAST, top: 6.9, wall: 0xc9ab78, frame: 0x5a4a3a, balcony: 0x8a6f4a, shops: [0x5a4a3c, 0x33383a], open: 1, awning: 0x5b5148, parapet: 0 })(kit);
    for (const face of kit.faces) kit.box(face, 0, face.length, 6.9, 7.9, -0.2, 0.08, 0x9a5a48, 'brick');
  }),
  'way/572773143': west(9.7, 0xc3c7cb, { wall: 0xd0d4d8, frame: 0x46525c, balcony: 0x7d8589, shops: [0x33383a, 0x5a666a], open: 0, awning: 0x5b6063, boards: [{ from: 0.05, to: 0.3, y: 3.1, high: 1.1, fill: 0x2f6fa5 }, { from: 0.36, to: 0.6, y: 3.1, high: 1.1, fill: 0xb8323a }] }),
  'way/572773142': { height: 9.6, roof: 6.85, far: 0xbdc1c6, build: whiteCube },
  'way/572773141': { height: 19.2, roof: 19.05, far: 0x8f604e, build: brickTower },
  'way/572773082': plot(9.8, 0x4aa0c4, house({ top: 9.8, wall: 0x45a9d3, frame: 0x2f6f90, balcony: 0x3a8fb8, bands: 0x2f86b0, shops: [0x2f86b8, 0x3f93c0], open: 1, awning: 0x3a4a44, boards: [{ from: 0.1, to: 0.7, y: 3.1, high: 1, fill: 0x2a5f8f }] }, EAST)),
  'way/572773117': west(16, 0xa5a7a6, { wall: 0xb3b5b3, frame: BLUE_GLASS, bands: 0x969896, every: 3.8 }),
  'way/572773083': plot(12.8, 0xc6c9c9, (kit) => {
    block({ side: EAST, top: 12.8, wall: 0xd6d9d8, frame: 0x59666c, balcony: 0xdfe2e2, bands: 0xb0b5b5, every: 3.8, parapet: 0 })(kit);
    for (const face of kit.faces) balustrade(kit, face, 12.8, 0xe3e6e5);
  }),
  'way/1014553646': west(9.7, 0xc3c7c9, { wall: 0xd3d7d8, frame: 0x3a4a55, balcony: 0xb5bcbf, bands: 0x7f898e, shade: 0xb5bcbf }),
  'way/1014567915': west(16.2, 0x8a7060, { wall: 0x98796a, frame: 0x4a3a34, balcony: 0x7a6256, bands: 0xaa9486, every: 4 }),
  'way/572772957': west(6.8, 0xc9ccce, { wall: 0xdadddf, frame: 0x8a3a30, parapet: 0.5, shops: [0x3a6a50, 0x33383a], boards: [{ from: 0.05, to: 0.45, y: 3.1, high: 1.1, fill: 0x9fc4dc }, { from: 0.55, to: 0.9, y: 3.1, high: 0.9, fill: 0x3f7fb0 }] }),
  'way/572773057': west(6.7, 0xb5b8b8, { wall: 0xc3c6c5, frame: 0x59666c, shops: [0x5a666a, 0x4a4238], awning: 0x6b5f52 }),
  'way/572773051': plot(4.8, 0x7f7d76, schoolHall),
  'way/572773052': low(EAST, 0x85807a, [0x5a666a], undefined, []),
  'way/572773056': west(9.7, 0xb0ada2, { wall: 0xbebbb0, frame: 0x59666c, balcony: 0x8f8d86 }),
  'way/572773043': { height: 15.4, roof: 12.45, far: 0x94634e, build: unfinished(12.4, EAST, false) },
  'way/572773041': low(EAST, 0x8f8a80, [0x5a4a3c, 0x33383a], 0x5b6063, [{ from: 0.1, to: 0.8, y: 2.9, high: 0.9, fill: 0xb8323a }], 0),
  'way/572773040': plot(9.8, 0x8b8f93, (kit) => {
    house({ top: 9.8, wall: 0x9a9ea1, frame: 0x59666c, bands: 0x7f8386, shops: [0x33383a] }, EAST)(kit);
    const front = looking(kit, ...EAST);
    kit.pane(front, 0.4, front.length - 0.4, 3.9, 9.4, 0.14, 0x1f3f78);
    for (let y = 5.2; y < 9.3; y += 1.4) kit.box(front, 0.4, front.length - 0.4, y, y + 0.08, 0.14, 0.2, 0xb5babb);
  }),
  'way/572773039': low(EAST, 0x9a958a, [0x33383a], 0x3f6f9a, []),
  'way/572773038': plot(12.8, 0x94796a, (kit) => {
    house({ top: 12.8, wall: 0xa39b90, frame: 0x59666c, balcony: 0x7a6a5f, bands: 0x8f887d }, EAST)(kit);
    const front = looking(kit, ...EAST);
    kit.box(front, 0, front.length * 0.3, 3.4, 12.8, 0, 1, 0x95604c, 'brick');
  }),
  'way/572773037': low(EAST, 0xa9a59b, [0x3a6f9a, 0x33383a], 0x3f7fb5, [{ from: 0.1, to: 0.5, y: 2.9, high: 0.9, fill: 0xd9dcd6 }], 1),
  'way/572773033': low(EAST, 0x9a958a, [0xa63a34], 0x3f7fb5, []),
  'way/572773031': west(9.7, 0xb5b5ad, { wall: 0xc3c3ba, frame: 0x59666c, balcony: 0x8f9290, bands: 0x9a9a92, shops: [0x33383a], awning: 0x3f7fb5 }),
  'way/572773030': west(6.6, 0xaaaaa2, { wall: 0xb9b9b0, frame: 0x59666c, shops: [0x33383a, 0xa63a34], open: 1, awning: 0x3f7fb5 }),
  'way/572772954': plot(6.9, 0xc48a7c, (kit) => {
    const front = block({ side: EAST, top: 6.9, wall: 0xdb9582, frame: BLUE_GLASS, bands: 0xc9c9c6, shade: 0xc9c9c6 })(kit);
    const L = front.length;
    kit.box(front, 0, L, 6.6, 7.0, 0, 0.35, 0xc9c9c6);
    kit.pane(front, L * 0.44, L * 0.56, 3.6, 6.5, 0.14, 0x2f78c0);
    kit.pane(front, L * 0.36, L * 0.64, 0.05, 2.7, 0.04, 0x3a3f42, 'tin');
  }),
  'way/572772939': low(EAST, 0xa9a294, [0x33383a, 0x4a4238], 0x6b5f52, []),
  'way/572772942': low(EAST, 0x9a958a, [0x4a5a66, 0x33383a], 0x7b6f66, [{ from: 0.1, to: 0.6, y: 2.9, high: 0.9, fill: 0x2f7a4c }]),
  'way/572772910': plot(9.9, 0x8a463c, (kit) => {
    block({ side: EAST, top: 9.9, wall: 0x9a463a, frame: 0xdfe5e6, balcony: 0xe6e6e0, shade: 0x2f9aa5, bands: 0xd9d6cc, shops: [0x5a666a, 0x33383a], every: 3.4, parapet: 0 })(kit);
    for (const face of kit.faces) balustrade(kit, face, 9.9, 0xe6e6e0);
  }),
  'way/572772908': low(EAST, 0x94604c, [0x6b6f70, 0x33383a], undefined, [{ from: 0.1, to: 0.9, y: 2.8, high: 1, fill: 0xb8323a }], 1),
  'way/572772907': { height: 18.4, roof: 18.45, far: 0x9a968c, build: (kit) => {
    // Bricked up at the foot, only floors and columns above
    kit.slab(kit.outline, 0, 3.1, 0x9a5f47, 'brick', false);
    for (let y = 3.1; y < 18; y += 3.06) openFrame(kit, y, y + 3.06);
    boards(kit, looking(kit, ...EAST), [{ from: 0.1, to: 0.7, y: 2.2, high: 1.1, fill: 0xb8262b }]);
  } },
  'way/572772906': low(EAST, 0xb98a5a, [0x33383a, 0x2f6a60], 0x4a4f52, [{ from: 0.05, to: 0.35, y: 2.9, high: 1, fill: 0x2a5f9a }, { from: 0.4, to: 0.65, y: 2.9, high: 1, fill: 0x1f6b45 }, { from: 0.7, to: 0.95, y: 2.9, high: 1, fill: 0xc2303a }], 1),
  'way/572772914': { height: 7.8, roof: 6.95, far: 0xb87a46, build: orangeCorner },
};

// ---- Along the kerb, by distance from Palbari ----

const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0, -1534.7, -1451.4], [79.7, -1595.9, -1502.4], [107.2, -1621.5, -1512.7], [135.1, -1647.5, -1522.8], [214.1, -1723.6, -1543.8], [293.1, -1799.6, -1565.4], [309.9, -1815.7, -1570.1], [313.9, -1819.6, -1570.8], [318.9, -1824.7, -1570.5], [323, -1828.6, -1569.6], [327.4, -1832.5, -1567.5], [331.6, -1836.1, -1565.4], [337.4, -1840.4, -1561.4], [340.7, -1842.7, -1559.1], [345.3, -1846, -1555.8], [353.5, -1851.1, -1549.5], [357.5, -1853.4, -1546.1], [362.9, -1856.2, -1541.5], [380.8, -1862.8, -1524.9], [419.7, -1858, -1486.3], [497.8, -1848.8, -1408.7], [545.9, -1842.5, -1361.1], [704.5, -1819, -1204.3], [749.5, -1814.4, -1159.4], [924.5, -1789.4, -986.2], [929, -1788.5, -981.9], [1197.6, -1751, -715.9], [1383.7, -1724.1, -531.7],
];
/** 1 on the north and west side, -1 opposite. */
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

interface Extra { id: string; from: number; to: number; flank: Flank; away: number; deep: number; landmark: Landmark }
const kerb = (id: string, from: number, to: number, flank: Flank, far: number, build: Landmark['build'], { height = 2.2, away = 9.4, deep = 0.35, roof }: { height?: number; deep?: number; away?: number; roof?: number } = {}): Extra =>
  ({ id: `arabpur-road/${id}`, from, to, flank, away, deep, landmark: { height, far, build, roof } });
const shed = { height: 2.7, deep: 2, away: 10.2 };

const EXTRAS: readonly Extra[] = [
  kerb('crossing-stalls', 56, 72, -1, 0x6f6a60, stallRow(OPPOSITE, [0x7d7a74, 0x6b6f70, 0x5f574a]), shed),
  kerb('link-stalls', 98, 112, -1, 0x6f6a60, stallRow(OPPOSITE, [0x8f8f86, 0x4a5f78]), shed),
  kerb('fruit-stalls', 204, 219, 1, 0x4d6a58, stallRow(LINK, [0x3f7a6c, 0x4a5f78, 0x3f7a5c]), shed),
  kerb('red-roof', 276, 288, -1, 0x7a4036, timberShed([0.27, 0.96]), { height: 3, deep: 2.6, away: 10.8 }),
  kerb('gantry', 435.4, 436, 1, 0x5f7a6c, gantry, { height: 8.4, deep: 0.6 }),
  kerb('gantry-foot', 435.4, 436, -1, 0x6f7a7c, PILLAR, { height: 8.4, deep: 0.6 }),
  kerb('tin-sheds', 439, 454, 1, 0x6f675a, timberShed(EAST), { height: 3, deep: 2.2, away: 10.9 }),
  kerb('palm-stalls', 565, 580, 1, 0x7d6a5a, stallRow(EAST, [0x6b6f70, 0x3f7a5c, 0x5f574a]), shed),
  kerb('bamboo', 611, 623, 1, 0x7d6a48, bamboo),
  kerb('clothes-stalls', 659, 666, 1, 0x4a5a6a, stallRow(EAST, [0x7d7a74, 0x3f6f9a]), shed),
  kerb('brick-stall', 841, 850, 1, 0x7a5848, stallRow(EAST, [0x33383a, 0x5b5148]), shed),
  kerb('mosque-arch', 867, 872, 1, 0xc6c3ba, archGate, { height: 0.3, deep: 0.5 }),
  kerb('cream-house', 888, 895, 1, 0xb8a882, creamHouse, { height: 3.7, roof: 3.65, away: 10.2, deep: 5.5 }),
  kerb('panel-wall', 960, 983, 1, 0x86a0a8, panelWall),
  kerb('red-shops', 988, 1001, 1, 0x7a4036, stalls(EAST, 0x7a4038, [0x5a2f2a, 0x33383a], 0x6b4a44, [{ from: 0.05, to: 0.4, y: 2.9, high: 1.2, fill: 0x3f8f5a }, { from: 0.5, to: 0.9, y: 2.9, high: 1, fill: 0xc23a40 }], 1), { height: 3.4, roof: 3.45, away: 10.2, deep: 4 }),
  kerb('rose-house', 988, 1001, 1, 0xb98a86, roseHouse, { height: 10.8, roof: 10.05, away: 16, deep: 10 }),
  kerb('steel-carts', 1083, 1097, 1, 0x7d6248, stallRow(EAST, [0xc9743a, 0x4a5f78, 0x6b6f70]), shed),
  kerb('poster-wall', 1128, 1152, 1, 0xa39a8a, wall(EAST, 0xb5ac9a, 0x8f887a, 'plaster', 0xb8323a)),
  kerb('low-bricks', 1176, 1181, 1, 0x8a5a48, wall(EAST, 0x96604a, 0x8a5644, 'brick')),
  kerb('barrier', 1354, 1362, 1, 0xc98a84, crashBarrier, { height: 0.85 }),
];

const row = (from: number, to: number, flank: Flank): Spot[] => Array.from({ length: Math.floor((to - from) / 26) + 1 }, (_, i) => [from + i * 26, flank, 8.4]);
/** Poles with wires between them, each row drawn along with the thing it is named after. */
const LINES: Record<string, readonly Spot[]> = {
  'crossing-stalls': row(40, 144, -1), 'red-roof': row(144, 300, -1),
  'tin-sheds': row(396, 526, 1), 'bamboo': row(526, 682, 1), 'brick-stall': row(682, 864, 1),
  'panel-wall': row(864, 1020, 1), 'poster-wall': row(1020, 1202, 1), 'barrier': row(1202, 1358, 1),
};

export const arabpurRoadPoles = (projection: GeoProjection) => Object.values(LINES).flat().map((pole) => ({ ...place(projection)(pole), at: pole.join(' ') }));

export function arabpurRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return EXTRAS.map(({ id, from, to, flank, away, deep, landmark }) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    const outline = (flank === 1 ? corners : corners.reverse()).map(spot);
    const line = LINES[id.slice('arabpur-road/'.length)];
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
  [138, 1, 12.6, 'coconut', 1.3], [136, 1, 15.6, 'coconut', 1.2],
  [203, 1, 14.5, 'mango', 1.1], [224, 1, 13, 'rain', 1.5], [233, 1, 13.4, 'mango', 1.3], [243, 1, 12.8, 'rain', 1.35], [254, 1, 13.6, 'mango', 1.1], [265, 1, 12.8, 'neem', 1.1], [276, 1, 13.4, 'mango', 1.2], [285, 1, 12.8, 'coconut', 1.1],
  [303, 1, 13, 'mango', 1.1], [337, 1, 13, 'neem', 1.1],
  [80, -1, 13, 'mango', 1.1], [89, -1, 12.8, 'mango', 1.2], [118, -1, 12.6, 'rain', 1.2], [141, -1, 13.4, 'mango', 1.3], [150, -1, 12.8, 'rain', 1.4], [160, -1, 13.4, 'neem', 1.1], [165, -1, 13, 'coconut', 1.1],
  [230, -1, 12.6, 'mango', 1.2], [291, -1, 13, 'coconut', 1.2], [360, -1, 13, 'mango', 1.1], [370, -1, 13.6, 'rain', 1.2],
  // Down the bypass, west side only
  [436.5, 1, 14.5, 'neem', 1.1], [446, 1, 15.8, 'mango', 1.1],
  [561, 1, 13.4, 'coconut', 1.3], [566, 1, 14.4, 'coconut', 1.45], [572, 1, 14.4, 'coconut', 1.35], [579, 1, 14.4, 'coconut', 1.2], [589, 1, 13, 'mango', 1.1],
  [612, 1, 12.6, 'coconut', 1.2], [617, 1, 13, 'mango', 1.2], [622, 1, 12.6, 'neem', 1],
  [660, 1, 14.4, 'rain', 1.4], [665, 1, 14.6, 'mango', 1.2], [673, 1, 11.4, 'mango', 0.9], [713, 1, 12.6, 'neem', 1], [719, 1, 12.8, 'mango', 1],
  [777, 1, 12.6, 'mango', 1], [842, 1, 14.6, 'mango', 1], [869, 1, 16, 'mango', 1.1],
  [899, 1, 12.6, 'mango', 1.1], [906, 1, 12.6, 'coconut', 1.3], [913, 1, 12.6, 'neem', 1.2], [920, 1, 13, 'mango', 1.1], [941, 1, 12.6, 'mango', 1.1],
  [961, 1, 12.6, 'mango', 1.3], [967, 1, 13.4, 'coconut', 1.35], [973, 1, 12.6, 'rain', 1.3], [979, 1, 13.4, 'coconut', 1.2], [984, 1, 12.8, 'mango', 1.1],
  [1005, 1, 13, 'coconut', 1.3], [1010, 1, 14, 'coconut', 1.2], [1041, 1, 13, 'mango', 1], [1048, 1, 13, 'coconut', 1.1], [1063, 1, 13.6, 'mango', 0.9],
  [1085, 1, 14.4, 'coconut', 1.2], [1092, 1, 14.6, 'mango', 1.2], [1101, 1, 12.6, 'coconut', 1.2], [1108, 1, 13, 'rain', 1.2],
  [1130, 1, 12.6, 'mango', 1.2], [1136, 1, 13.4, 'coconut', 1.3], [1142, 1, 12.6, 'rain', 1.3], [1148, 1, 13.4, 'mango', 1.2], [1154, 1, 12.6, 'coconut', 1.1], [1179, 1, 12.8, 'mango', 0.95],
  [1239, 1, 12.6, 'coconut', 1.35], [1261, 1, 12.6, 'coconut', 1.3], [1263, 1, 13.4, 'mango', 1], [1290, 1, 12.6, 'coconut', 1.3], [1291, 1, 15.6, 'mango', 1.1],
];

export function arabpurRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = place(projection);
  return TREES.map(([at, flank, away, kind, size]) => ({ ...spot([at, flank, away]), kind, size, at: `${at} ${flank}` }));
}

/** The planted trees above are all there are on both sides of the link and west of the bypass. */
export function arabpurRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const points = Array.from({ length: 136 }, (_, i): Spot => [10 + i * 10, 1, i > 37 ? 7 : 0]).map((at) => ({ ...spot(at), reach: at[2] ? 9 : 14.5 }));
  const [left, right] = [Math.min(...points.map((p) => p.x)) - 15, Math.max(...points.map((p) => p.x)) + 15];
  const [top, bottom] = [Math.min(...points.map((p) => p.z)) - 15, Math.max(...points.map((p) => p.z)) + 15];
  return (x, z) => x > left && x < right && z > top && z < bottom && points.some((p) => Math.hypot(p.x - x, p.z - z) < p.reach);
}
