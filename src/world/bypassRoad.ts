import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import type { LandmarkKit } from './landmarkKit';
import { hangWires, looking } from './daratana';
import { block, boards, openFrame, stalls, type Block, type Side } from './jailRoadEast';
import { sheet, shutters, window } from './mujibRoad';
import { house, low, plot, stallRow, timberShed, unfinished, wall } from './palbariRoad';

/**
 * The bypass from Arabpur past Burhan Shah Road and the level crossing, 1.6 km. Ground plans come from OpenStreetMap;
 * storeys, colours and signs were read off street photographs on Mapillary by mozammel (17 November 2022, the west
 * side of the first 760 m) and Shafayat_808 (27 April 2026, both sides from Burhan Shah Road on), CC BY-SA 4.0. Nothing
 * of the photographs themselves is used. The east side before Burhan Shah Road is not in any of them and is left as
 * the city makes it.
 */
const EAST: Side = [0.99, 0.14];
const WEST: Side = [-0.99, -0.14];
const DARK = 0x17191a;
const [RED, WHITE] = [0xb8322c, 0xe3e2dc];

type Look = Omit<Block, 'side' | 'frame' | 'top'> & { frame?: number };
const west = (top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, EAST));
const east = (top: number, far: number, look: Look) => plot(top, far, house({ top, ...look }, WEST));
const shed = (side: Side): Landmark => ({ height: 3.4, roof: 3.45, far: 0x5f5444, build: timberShed(side) });

/** Bare brick over old shops, a rusty tin roof on top. */
const tinTop = (side: Side, color: number, finish: 'brick' | 'tin', list: Block['boards'] = []) => plot(5.8, color, (kit) => {
  kit.slab(kit.outline, 0, 5.8, color, finish, false);
  const front = looking(kit, ...side);
  for (const face of kit.faces) {
    sheet(kit, face, -0.3, face.length + 0.3, 5.7, 0.7, 6.4, -0.8, 0x6b5448);
    for (let u = 0.8; u + 1.2 < face.length; u += 2.8) kit.pane(face, u, u + 1.2, 3.9, 5, 0.03, 0x26231f, 'plaster');
  }
  shutters(kit, front, 0, front.length, { bay: 2.6, colors: [0x4a4238, 0x33383a], open: 0 });
  sheet(kit, front, 0, front.length, 2.5, 1.5, 3.2, 0, 0x7a766c);
  boards(kit, front, list);
});

/** Teal plaster with pink ledges behind a pale green gate. */
function tealHouse(kit: LandmarkKit): void {
  const front = block({ side: EAST, top: 6.7, wall: 0x2f9a78, frame: 0x3a4a4a, bands: 0xc98f96, shade: 0xc98f96, parapet: 0.7 })(kit);
  for (const face of kit.faces) kit.box(face, 0, face.length, 6.6, 6.8, 0, 0.35, 0xc98f96);
  kit.pane(front, front.length * 0.3, front.length * 0.7, 0.1, 2.4, 0.04, 0x8fbfae, 'plaster');
}

/** Baitul Arafat mosque on the corner of Burhan Shah Road: tan floors, maroon ledges, pointed windows. */
function mosque(kit: LandmarkKit): void {
  const [TAN, MAROON] = [0xc3a482, 0x7a3f38];
  kit.slab(kit.outline, 0, 10.4, TAN, 'plaster', false);
  const arch = (w: number, h: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, h * 0.65); s.quadraticCurveTo(w, h * 0.88, w / 2, h); s.quadraticCurveTo(0, h * 0.88, 0, h * 0.65); s.closePath();
    return s;
  };
  for (const face of kit.faces) {
    const L = face.length;
    for (const y of [3.5, 6.9, 10.3]) kit.box(face, 0, L, y - 0.15, y + 0.2, 0, 0.45, MAROON);
    kit.box(face, 0, L, 10.4, 11.3, -0.18, 0, TAN);
    if (L < 3) continue;
    const count = Math.max(1, Math.round(L / 2.6));
    for (const y of [0.9, 4.3, 7.7]) for (let i = 0; i < count; i++) {
      const shape = arch(1.4, 2);
      const moved = new THREE.Shape(shape.getPoints(4).map((p) => new THREE.Vector2(p.x + L * (i + 0.5) / count - 0.7, p.y + y)));
      kit.plate(face, moved, 0, 0.05, 0x3f2f2a);
    }
  }
  boards(kit, looking(kit, ...EAST), [{ from: 0.05, to: 0.95, y: 3.75, high: 0.8, fill: 0x1f6b45, out: 0.5, title: 'বাইতুল আরাফাত জামে মসজিদ', color: '#f6e7b8' }]);
}

/** One long storey of showrooms, the columns of the next already standing. */
function marcel(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 4.2, 0xc9ccca, 'plaster', false);
  for (const face of kit.faces) for (let u = 0.3; u + 0.35 < face.length; u += 3.6) kit.box(face, u, u + 0.35, 4.2, 6, -0.6, -0.25, 0x98958c);
  for (const side of [EAST, [0.14, -0.99] as Side]) {
    const face = looking(kit, ...side);
    kit.pane(face, 0.4, face.length - 0.4, 0.2, 2.9, 0.03, 0x2a3a42);
    boards(kit, face, [{ from: 0.02, to: 0.6, y: 3, high: 1.3, fill: 0x1f3f8f, title: side === EAST ? 'MARCEL' : undefined, color: '#ffffff' }, { from: 0.63, to: 0.98, y: 3, high: 1.3, fill: 0xd9dcdc }]);
  }
}

/** Concrete posts and a slab over a walled ground floor painted with cement advertisements. */
const cementCorner = (title?: string): Landmark => ({ height: 7.8, roof: 6.95, far: 0x9a978c, build: (kit) => {
  kit.slab(kit.outline, 0, 3.6, 0xa09c90, 'plaster', false);
  openFrame(kit, 3.6, 6.9);
  const front = looking(kit, ...WEST);
  for (const face of kit.faces) if (face.length > 3) kit.pane(face, 0.2, face.length - 0.2, 2.1, 3.4, 0.03, 0x3f9a78, 'plaster');
  kit.box(front, 0, front.length, 3.6, 4.6, -0.15, 0, 0x8f8c82);
  boards(kit, front, [{ from: 0.1, to: 0.9, y: 2.2, high: 1.1, fill: 0xe3e8e3, out: 0.2, title, color: '#1f7a4c' }]);
} });

/** Light green, three storeys, a glazed corner over the shops. */
const greenHouse = (title: boolean) => plot(9.9, 0x8fae6c, (kit) => {
  const front = block({ side: EAST, top: 9.9, wall: 0xa3c47c, frame: 0x33443a, bands: 0x7f9a60, shade: 0x5f7a4c, shops: [0x33383a, 0x5a666a], open: 0 })(kit);
  kit.pane(front, 0.3, front.length - 0.3, 4.2, 6, 0.16, 0x2a3f46);
  boards(kit, front, title ? [{ from: 0.05, to: 0.95, y: 9.9, high: 1.5, fill: 0xb8262b, out: 0.1 }, { from: 0.05, to: 0.6, y: 3, high: 0.9, fill: 0xb8262b }] : [{ from: 0.1, to: 0.9, y: 3, high: 0.9, fill: 0xd9dcd6 }]);
});

/** The gatekeeper's red cabin at the level crossing. */
function gateCabin(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 3.1, 0x9a2f30, 'plaster', false);
  for (const face of kit.faces) {
    kit.box(face, -0.4, face.length + 0.4, 3.1, 3.35, -0.2, 0.5, 0xd9d9d3);
    for (let u = 1.2; u + 1.2 < face.length; u += 4) kit.pane(face, u, u + 1.1, 1.1, 2.2, 0.03, 0xe3e2dc, 'plaster');
  }
}

/** Five floors of green and maroon flats with white balusters on every balcony. */
function flats(kit: LandmarkKit): void {
  const [GREEN, MAROON] = [0x66ad7f, 0x8f3f44];
  kit.slab(kit.outline, 0, 16, GREEN, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    kit.box(face, 0, L, 16, 16.25, -0.25, 0.1, MAROON);
    for (let u = 0.2; u + 0.14 < L; u += 0.9) kit.box(face, u, u + 0.14, 16.25, 16.9, -0.2, -0.06, WHITE);
    kit.box(face, 0, L, 16.9, 17.05, -0.25, 0, WHITE);
    if (L < 4) continue;
    const bays = Math.max(1, Math.round(L / 6.5));
    for (let i = 0; i < bays; i++) {
      const [u0, u1] = [L * (i + 0.05) / bays, L * (i + 0.5) / bays];
      kit.pane(face, u0, u1, 0, 16, 0.03, MAROON, 'plaster');
      for (let y = 0.4; y < 15; y += 3.15) {
        kit.pane(face, u0 + 0.3, u1 - 0.3, y + 0.2, y + 2.3, 0.05, 0x3a2f30, 'plaster');
        window(kit, face, L * (i + 0.72) / bays - 0.6, y + 0.9, 1.2, 1.2, 0x3a4a44, MAROON);
        if (y < 3) continue;
        kit.box(face, u0, u1, y - 0.25, y, 0, 1.1, MAROON);
        for (let u = u0 + 0.05; u + 0.12 < u1; u += 0.55) kit.box(face, u, u + 0.12, y, y + 0.75, 0.95, 1.05, WHITE);
        kit.box(face, u0, u1, y + 0.75, y + 0.9, 0.9, 1.1, MAROON);
      }
    }
  }
}

/** White block with brick red and blue panels between the windows. */
function institute(kit: LandmarkKit): void {
  const front = block({ side: WEST, top: 13, wall: 0xd9dee0, frame: 0x2f62a8, bands: 0xb5bfc4, every: 3.6 })(kit);
  const L = front.length;
  for (let y = 3.6; y < 12; y += 3.1) kit.pane(front, L * 0.4, L * 0.6, y + 0.3, y + 2.5, 0.15, y > 6 && y < 9 ? 0x2f62a8 : 0xa8483a, 'plaster');
  kit.pane(front, L * 0.42, L * 0.58, 0.05, 2.7, 0.05, DARK, 'plaster');
}

// ---- Beside the road ----

/** Stacks of new bricks, or heaps of sand. */
const bricks: Landmark['build'] = (kit) => {
  kit.slab(kit.outline, 0, 1.3, 0xa8543c, 'brick');
  const face = looking(kit, ...EAST);
  for (let u = 1.6; u < face.length; u += 1.7) kit.pane(face, u, u + 0.07, 0, 1.3, 0.02, 0x4a2a22, 'plaster');
};
const sand: Landmark['build'] = (kit) => {
  const n = kit.outline.length;
  const c = kit.outline.reduce((sum, p) => ({ x: sum.x + p.x / n, z: sum.z + p.z / n }), { x: 0, z: 0 });
  const face = looking(kit, ...EAST);
  kit.geometry(new THREE.ConeGeometry(1, 1.7, 9), new THREE.Matrix4().makeScale(1.7, 1, face.length / 2).setPosition(c.x, 0.85, c.z), 0xa9a294);
};
/** Stone crushers for hire, waiting in a row. */
const crushers: Landmark['build'] = (kit) => {
  const face = looking(kit, ...EAST);
  kit.slab(kit.outline, 0, 0.06, 0x7a7266, 'plaster', false);
  for (let u = 0.3; u + 2.4 <= face.length; u += 3) {
    kit.box(face, u, u + 2.4, 0.7, 0.95, -1.7, -0.3, 0xb53a22);
    kit.box(face, u + 0.3, u + 1.2, 0.95, 2, -1.5, -0.5, 0xc04526, 'plaster');
    kit.box(face, u + 1.3, u + 2.2, 0.95, 1.6, -1.4, -0.6, 0x9a3020);
    for (const at of [u + 0.45, u + 1.95]) {
      const wheel = kit.frame(face, at, 0.42, -0.25).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      kit.geometry(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 10), wheel, 0x24211f);
    }
    kit.geometry(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 12), kit.frame(face, u + 0.75, 1.7, -0.42).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), 0xa83a22);
  }
};
/** A barrier of the level crossing, standing open. */
const barrier = (side: Side): Landmark['build'] => (kit) => {
  const face = looking(kit, ...side);
  kit.slab(kit.outline, 0, 1.2, 0x3f4446);
  for (let i = 0; i < 9; i++) kit.box(face, 0.2 + i * 0.09, 0.34 + i * 0.09, 1.1 + i * 0.8, 1.9 + i * 0.8, -0.3, -0.16, i % 2 ? WHITE : RED, 'plaster');
};
/** Red and white posts and rails where a culvert passes below. */
const culvertRail = (side: Side): Landmark['build'] => (kit) => {
  const face = looking(kit, ...side);
  const L = face.length;
  kit.slab(kit.outline, 0, 0.2, 0x9a978e, 'plaster', false);
  for (let u = 0; u + 0.3 <= L; u += 1.6) for (let i = 0; i < 4; i++) kit.box(face, u, u + 0.3, 0.2 + i * 0.27, 0.47 + i * 0.27, -0.3, -0.02, i % 2 ? WHITE : RED);
  kit.box(face, L * 0.3, L * 0.7, 0.4, 0.95, -0.2, -0.08, WHITE);
};
/** The long white and blue wall, and the grey gate in it. */
const paleWall = wall(WEST, 0xc6d3d8, 0x3f78a5, 'plaster');
const paleGate: Landmark['build'] = (kit) => {
  const face = looking(kit, ...WEST);
  const L = face.length;
  kit.slab(kit.outline, 0, 2.3, 0x6f7a7c, 'tin', false);
  for (const u of [0, L - 0.7]) {
    kit.box(face, u, u + 0.7, 0, 3, -0.3, 0.12, 0xd3dde0);
    kit.pane(face, u + 0.1, u + 0.6, 1.6, 2.1, 0.14, 0x2f62a8, 'plaster');
  }
  for (let u = 0.9; u < L - 0.8; u += 0.4) kit.box(face, u, u + 0.05, 2.3, 2.7, -0.2, -0.15, 0x3a4244);
};
/** Building site of the wider road: a tin fence, the piling rig and the crane behind. */
const site: Landmark['build'] = (kit) => {
  wall(EAST, 0x4a8f9a, 0x3a6f78, 'tin')(kit);
  const face = looking(kit, ...EAST);
  const L = face.length;
  const YELLOW = 0xd8a322;
  // Rig: tracks, cab, mast
  kit.box(face, L * 0.2, L * 0.2 + 4.2, 0, 0.9, -6, -2.8, 0x2a2826);
  kit.box(face, L * 0.2, L * 0.2 + 3.6, 0.9, 3, -5.8, -3, YELLOW);
  kit.box(face, L * 0.2 + 3.7, L * 0.2 + 4.3, 0.6, 15, -4.7, -4.1, YELLOW);
  kit.box(face, L * 0.2 + 4.35, L * 0.2 + 4.65, 2, 16.5, -4.55, -4.25, 0x3a3f42);
  // Crane: cab and a leaning red lattice jib
  kit.box(face, L * 0.7, L * 0.7 + 4, 0, 3, -6.2, -3.4, YELLOW);
  const [a, b] = [new THREE.Vector2(L * 0.7 + 0.6, 2.5), new THREE.Vector2(L * 0.7 - 5.5, 20)];
  const beam = (u0: number, y0: number, u1: number, y1: number, w: number) => {
    const length = Math.hypot(u1 - u0, y1 - y0);
    const m = kit.frame(face, (u0 + u1) / 2, (y0 + y1) / 2, -4.8).multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(y1 - y0, u1 - u0)));
    kit.geometry(new THREE.BoxGeometry(length, w, w), m, 0xa83a38);
  };
  beam(a.x, a.y, b.x, b.y, 0.14);
  beam(a.x + 0.9, a.y + 0.3, b.x + 0.35, b.y, 0.14);
  for (let i = 0; i < 10; i++) {
    const [p, q] = [i / 10, (i + 1) / 10];
    beam(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p, a.x + 0.9 + (b.x - a.x - 0.55) * q, a.y + 0.3 + (b.y - a.y - 0.3) * q, 0.08);
  }
};
/** A steel lattice mast. */
const mast: Landmark['build'] = (kit) => {
  const face = looking(kit, ...WEST);
  const m = face.length / 2;
  const STEEL = 0x8d9296;
  kit.slab(kit.outline, 0, 0.5, 0x9a978e);
  const half = (y: number) => 1.1 - y * 0.036;
  for (let y = 0.5; y < 24; y += 2.6) {
    const [r, s] = [half(y), half(y + 2.6)];
    for (const [u, d] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.box(face, m + u * r - 0.07, m + u * r + 0.07, y, y + 2.6, -m + d * r - 0.07, -m + d * r + 0.07, STEEL);
    for (const d of [-1, 1]) {
      kit.box(face, m - r, m + r, y, y + 0.08, -m + d * r - 0.04, -m + d * r + 0.04, STEEL);
      const lean = kit.frame(face, m, y + 1.3, -m + d * s).multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(2.6, 2 * r)));
      kit.geometry(new THREE.BoxGeometry(Math.hypot(2 * r, 2.6), 0.06, 0.06), lean, STEEL);
    }
  }
  kit.box(face, m - 0.5, m + 0.5, 21, 23, -m + 0.3, -m + 0.5, 0xd9dcdc);
};
const orangeShop: Landmark['build'] = (kit) => {
  const front = block({ side: WEST, top: 6.5, wall: 0xc9713c, frame: 0x2a5fa8, bands: 0x2a5fa8, shops: [0x33383a, 0x4a4238], open: 0, boards: [{ from: 0.1, to: 0.9, y: 3, high: 1.1, fill: 0xb8265a }], parapet: 0 })(kit);
  kit.box(front, 0, front.length, 6.5, 8, -4, -0.2, 0x96604a, 'brick');
};
const greyWall = wall(WEST, 0x8fa0a6, 0x6f8088, 'plaster');

export const BYPASS_ROAD: Record<string, Landmark> = {
  // West side from the market at Arabpur
  'way/572817030': tinTop(EAST, 0x55685a, 'tin', [{ from: 0.05, to: 0.95, y: 3.1, high: 0.9, fill: 0x2a4f86, title: 'আনোয়ার হোটেল', color: '#ffffff' }]),
  'way/572817022': tinTop(EAST, 0x8f5f4a, 'brick'),
  'way/572817020': tinTop(EAST, 0x86563f, 'brick', [{ from: 0.1, to: 0.6, y: 3.1, high: 0.8, fill: 0xb8323a }]),
  'way/572817019': low(EAST, 0x857c6c, [0x4a4238, 0x33383a], 0x7a766c, [], 0),
  'way/572816978': low(EAST, 0x8f8a7c, [0x4a4238], 0x6b6258, [{ from: 0.1, to: 0.6, y: 2.8, high: 0.7, fill: 0xc2303a }], 0),
  'way/572816993': west(9.8, 0xc3bda5, { wall: 0xd3ccb3, frame: 0x59666c, bands: 0xaaa38c }),
  'way/572816992': low(EAST, 0x7a7466, [0x5a5148], 0x6b6258, []),
  'way/572816991': plot(6.7, 0x2f8f70, tealHouse),
  'way/572816980': plot(9.8, 0xa3a39e, (kit) => {
    const front = block({ side: EAST, top: 9.8, wall: 0xaeb0ac, frame: 0x4a555a, bands: 0xd3d5d1, balcony: 0x7d8589 })(kit);
    kit.box(front, 0, front.length * 0.45, 6.6, 9.8, 0, 0.1, 0x8f5f4a, 'brick');
  }),
  'way/1014553653': low(EAST, 0x9a978c, [0x5a666a, 0x33383a], 0x5b6063, []),
  'way/572816880': west(6.7, 0xc9ccc8, { wall: 0xdadcd7, frame: 0x59666c, bands: 0xb5b8b4 }),
  'way/572816881': { height: 9.4, roof: 6.35, far: 0x94634e, build: unfinished(6.3, EAST, false) },
  'way/1014553655': tinTop(EAST, 0x8a5a46, 'brick'),
  'way/572816884': west(12.9, 0xb5c6d0, { wall: 0xc9d8df, frame: 0x3f78a5, bands: 0x7fa5c4 }),
  'way/572816773': shed(EAST), 'way/572816772': shed(EAST), 'way/572816771': shed(EAST),
  'way/572816786': west(6.6, 0x6f9fc0, { wall: 0x7fb3d3, frame: 0x59666c, bands: 0xd3dde3 }),
  'way/572816826': { height: 15.4, roof: 12.45, far: 0x94634e, build: unfinished(12.4, EAST, false) },
  'way/572816825': west(12.8, 0x8f8d85, { wall: 0x9c9a92, frame: 0x4a5a86, bands: 0x7a786f, balcony: 0x6f6d66 }),
  'way/1014567922': low(EAST, 0x8a8578, [0x7a4a38, 0x5a666a, 0xc3c0b5, 0x5a666a], 0x85878a, [], 2),
  'way/572816812': west(6.7, 0xc3bda5, { wall: 0xd6cfb8, frame: 0x7a4a38, bands: 0xaaa38c }),
  // Burhan Shah crossing
  'way/572816789': { height: 6, roof: 4.25, far: 0xb5b9ba, build: marcel },
  'way/572815551': plot(10.4, 0xb59877, mosque),
  'way/572821450': low(EAST, 0x9a958a, [0x33383a, 0x4b6b85], 0x5b6063, [{ from: 0.1, to: 0.9, y: 2.9, high: 1, fill: 0x2a5f9a }], 0),
  'way/572821446': west(9.8, 0xb5a582, { wall: 0xc9b78f, frame: 0x59666c, bands: 0x8f7f60, balcony: 0x7a6f5a, shops: [0x33383a, 0x5a666a] }),
  'way/572821445': west(12.8, 0xc9b878, { wall: 0xdbc987, frame: 0x59666c, bands: 0xb5a368, balcony: 0x8f8460, every: 3.6 }),
  'way/572821443': west(9.8, 0xc3b27a, { wall: 0xd3c186, frame: 0x59666c, bands: 0xa9995f, balcony: 0x8f8460 }),
  'way/572821433': low(EAST, 0x8f8a80, [0x33383a], 0x6b6f70, [{ from: 0.1, to: 0.9, y: 2.9, high: 0.8, fill: 0xd9dcd6 }]),
  'way/572821442': greenHouse(true), 'way/572821359': greenHouse(false), 'way/572821356': greenHouse(false),
  'way/572821350': tinTop(EAST, 0x7a4a3c, 'tin'), 'way/572821335': low(EAST, 0x7a4a3c, [0x5a3a34], 0x6b5448, []),
  'way/572821337': low(EAST, 0x94604c, [0x4a4238], 0x6b5448, []),
  // Beyond the railway
  'way/572821477': low(EAST, 0x6f6458, [0x33302c, 0x4a4238, 0x3a3f42], 0x6b5448, [0.02, 0.2, 0.52, 0.7, 0.86].map((from, i) => ({ from, to: from + 0.12, y: 2.9, high: 1.1, fill: i % 2 ? 0x4a93c0 : 0x2f7fb8 })), 1),
  'way/572821479': shed(EAST),
  'way/558185126': low(EAST, 0xb5a9bd, [0x6b6f70], undefined, []),
  'way/558185124': low(EAST, 0xc9c9c0, [0x8f9290, 0x5a666a], 0x85878a, []),
  'way/558185116': low(EAST, 0x7a7466, [0x5a4a3c, 0x33383a], 0x6b5f52, [], 0),
  'way/558185115': tinTop(EAST, 0x8d8a80, 'tin'),

  // East side from Burhan Shah Road on
  'way/572816779': low(WEST, 0xb5b3aa, [0x33383a, 0x5a666a, 0x4b6b85], 0x5b6063, [{ from: 0.03, to: 0.32, y: 2.9, high: 1.2, fill: 0x1f3f8f }, { from: 0.36, to: 0.62, y: 2.9, high: 1.2, fill: 0x2a6fb0 }, { from: 0.67, to: 0.96, y: 2.9, high: 1.2, fill: 0xd9dcdc }], 1),
  'way/1173212393': east(9.8, 0xc6c9c9, { wall: 0xd9dcda, frame: 0x33443f, bands: 0xa9b0ae, balcony: 0x7f8c8a, shops: [0x2f7a4c, 0x33383a], open: 1, boards: [{ from: 0.05, to: 0.6, y: 3.1, high: 1.1, fill: 0x2a5f9a, title: 'নিলীমা ডেন্টাল কেয়ার', color: '#ffffff' }, { from: 0.64, to: 0.96, y: 3.1, high: 1, fill: 0xb8265a }] }),
  'way/572821427': east(6.7, 0xc6c9c9, { wall: 0xd6d9d8, frame: 0x59666c, bands: 0xa9b0b2, shops: [0x33383a, 0x5a666a], awning: 0x6b6f70 }),
  'way/572821426': east(6.7, 0xb9c3c9, { wall: 0xc9d3d9, frame: 0x3f78a5, balcony: 0x8f989c, shops: [0x33383a, 0x4b6b85] }),
  'way/572821418': low(WEST, 0xc96a34, [0x33383a], undefined, [{ from: 0.05, to: 0.95, y: 2.7, high: 1.2, fill: 0xd8622a }], 0),
  'way/572821326': low(WEST, 0xc96a34, [0x33383a], undefined, [{ from: 0.05, to: 0.95, y: 2.7, high: 1.2, fill: 0xd8622a }]),
  'way/572821327': low(WEST, 0x9a958a, [0x4b6b85, 0x33383a], 0xc9622f, [{ from: 0.1, to: 0.9, y: 2.9, high: 1, fill: 0xd9dcdc }], 1),
  'way/572821333': shed(WEST), 'way/572821331': shed(WEST),
  'way/572821415': cementCorner(), 'way/572821411': cementCorner('মীর সিমেন্ট'),
  'way/572821251': shed(WEST), 'way/572821250': { height: 3.4, roof: 3.4, far: 0x9a3334, build: gateCabin },
  'way/572821239': low(WEST, 0x7a7466, [0x4a4238], 0x85878a, [], 0), 'way/572821238': shed(WEST), 'way/572821237': shed(WEST),
  'way/558202659': plot(13, 0xc9ced0, institute),
  'way/1119741689': { height: 17.1, roof: 16.3, far: 0x66a07c, build: flats },
  'way/558202858': { height: 7.4, roof: 6.45, far: 0x98958c, build: (kit) => {
    stalls(WEST, 0x98958c, [0x2f7a5c, 0x33383a], undefined, [{ from: 0.1, to: 0.7, y: 2.6, high: 0.8, fill: 0x2f7a5c }], 1)(kit);
    openFrame(kit, 3.4, 6.4);
  } },
  'way/558202871': low(WEST, 0xb5658a, [0x5a666a], 0x85878a, []),
};

// ---- Along the kerb, by distance from the Arabpur crossing ----

const ROAD: readonly (readonly [at: number, x: number, z: number])[] = [
  [0, -1724.1, -531.7], [56.9, -1714.1, -475.7], [76.7, -1712.3, -455.9], [102.6, -1708.7, -430.4], [154.1, -1701.6, -379.3], [280.2, -1681.4, -254.8], [352.4, -1673.3, -183.1], [447.9, -1660.3, -88.5],
  [534.5, -1647.9, -2.8], [613.4, -1636.7, 75.3], [793.2, -1611.1, 253.3], [899.4, -1596.3, 358.5], [1024, -1576.2, 481.4], [1046.2, -1572.7, 503.3], [1282.5, -1538.9, 737.2], [1384.9, -1524.3, 838.6],
  [1436.3, -1517, 889.4], [1531.7, -1503.3, 983.9], [1610, -1494.1, 1061.6], [1761.4, -1472.6, 1211.5],
];
/** 1 on the west side, -1 on the east. */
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
  ({ id: `bypass-road/${id}`, from, to, flank, away, deep, landmark: { height, far, build, roof } });
const stall = { height: 2.7, deep: 2, away: 9.6 };

const EXTRAS: readonly Extra[] = [
  kerb('market', 57, 67, 1, 0x6f6a60, stallRow(EAST, [0x6b6258, 0x7a766c, 0x5f574a]), stall),
  kerb('crushers', 82, 91, 1, 0xa84a30, crushers, { height: 2, deep: 2, away: 9.4 }),
  kerb('banner-wall', 156, 178, 1, 0x8a5a48, wall(EAST, 0x8f5f4a, 0x7a5040, 'brick', 0x2f86b8)),
  kerb('blue-tarps', 331, 345, 1, 0x3f78a5, stallRow(EAST, [0x2f78b8, 0x2f6fa5, 0x6b6258]), stall),
  kerb('red-stall', 420, 427, 1, 0x7a4036, stallRow(EAST, [0x6b6258, 0x9a3a34]), stall),
  kerb('sand-1', 543, 549, 1, 0xa9a294, sand, { height: 1.7, deep: 3 }),
  kerb('bricks-1', 538.3, 541.5, 1, 0xa8543c, bricks, { height: 1.3, deep: 1.2 }),
  kerb('sand-2', 600, 606, 1, 0xa9a294, sand, { height: 1.7, deep: 3 }),
  kerb('bricks-2', 607.5, 614, 1, 0xa8543c, bricks, { height: 1.3, deep: 1.2 }),
  kerb('barrier-1', 1017, 1018, 1, 0x8f5a56, barrier(EAST), { height: 1.2, deep: 0.8, away: 9.4 }),
  kerb('barrier-2', 1046.4, 1047.4, 1, 0x8f5a56, barrier(EAST), { height: 1.2, deep: 0.8, away: 9.4 }),
  kerb('barrier-3', 1017, 1018, -1, 0x8f5a56, barrier(WEST), { height: 1.2, deep: 0.8, away: 9.4 }),
  kerb('barrier-4', 1045, 1046, -1, 0x8f5a56, barrier(WEST), { height: 1.2, deep: 0.8, away: 9.4 }),
  kerb('site-1', 1216, 1245, 1, 0x4a858f, wall(EAST, 0x4a8f9a, 0x3a6f78, 'tin')),
  kerb('site-2', 1250, 1280, 1, 0x4a858f, site),
  kerb('pale-wall-1', 1160, 1165, -1, 0xb5c3c9, paleWall),
  kerb('pale-wall-2', 1165.2, 1196, -1, 0xb5c3c9, paleWall),
  kerb('pale-gate', 1196.2, 1204, -1, 0x7f8c90, paleGate, { height: 2.3 }),
  kerb('pale-wall-3', 1204.2, 1230, -1, 0xb5c3c9, paleWall),
  kerb('grey-wall', 1290, 1306, -1, 0x82949a, greyWall),
  kerb('orange-shop', 1337, 1347, -1, 0xb0663a, orangeShop, { height: 8, roof: 6.55, away: 10.4, deep: 8 }),
  kerb('mast', 1424, 1427, -1, 0x8d9296, mast, { height: 0.5, away: 10, deep: 3 }),
  kerb('culvert-1', 1545, 1556, 1, 0xc09a94, culvertRail(EAST), { height: 1.3 }),
  kerb('culvert-2', 1545, 1556, -1, 0xc09a94, culvertRail(WEST), { height: 1.3 }),
];

const row = (from: number, count: number, flank: Flank): Spot[] => Array.from({ length: count }, (_, i) => [from + i * 27, flank, 8.4]);
/** Poles with wires between them, each row drawn along with the thing it is named after. */
const LINES: Record<string, readonly Spot[]> = {
  market: row(18, 5, 1), 'banner-wall': [126, 157, 180, 207, 234].map((at) => [at, 1, 8.4]), 'blue-tarps': row(234, 6, 1), 'red-stall': row(369, 6, 1), 'bricks-1': [504, 528, 558, 585, 612, 639, 666].map((at) => [at, 1, 8.4]), 'bricks-2': row(666, 5, 1),
  'barrier-2': [990, 1017.5, 1050, 1074, 1098].map((at) => [at, 1, 8.4]), 'barrier-4': row(936, 7, -1), 'pale-wall-2': row(1098, 7, -1), 'grey-wall': [1260, 1287, 1314, 1341, 1361, 1395, 1422].map((at) => [at, -1, 8.4]),
  'site-1': row(1098, 5, 1), 'site-2': [1206, 1233, 1260, 1291, 1314].map((at) => [at, 1, 8.4]), 'culvert-1': row(1476, 4, 1),
};
export const bypassRoadPoles = (projection: GeoProjection) => Object.values(LINES).flat().map((pole) => ({ ...place(projection)(pole), at: pole.join(' ') }));

export function bypassRoadExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  const standing = new Set<string>();
  return EXTRAS.map(({ id, from, to, flank, away, deep, landmark }) => {
    const corners: Spot[] = [[from, flank, away], [to, flank, away], [to, flank, away + deep], [from, flank, away + deep]];
    const outline = (flank === 1 ? corners : corners.reverse()).map(spot);
    const line = LINES[id.slice('bypass-road/'.length)];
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

type Tree = readonly [at: number, flank: Flank, away: number, kind: TreeKind, size: number];
const KINDS: TreeKind[] = ['mango', 'coconut', 'rain', 'mango', 'neem', 'coconut'];
/** Unbroken green along a stretch. */
const green = (from: number, to: number, flank: Flank, step = 9): Tree[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) =>
  [from + i * step, flank, 12.8 + (i * 7 % 4), KINDS[(i * 5 + Math.round(from)) % 6], 1 + (i * 3 % 5) * 0.09]);
const TREES: readonly Tree[] = [
  [70, 1, 15, 'mango', 1.1], [132, 1, 13, 'rain', 1.1], ...green(157, 177, 1, 10),
  [262, 1, 13, 'mango', 1.2], ...green(331, 345, 1, 7), ...green(400, 470, 1, 10), ...green(497, 524, 1, 9), ...green(541, 552, 1, 11),
  [610, 1, 13.4, 'mango', 1.1],
  // From Burhan Shah Road on, both sides
  ...green(952, 984, 1, 8), [1090, 1, 13, 'mango', 1.1], ...green(1105, 1135, 1, 10), ...green(1300, 1350, 1, 10), ...green(1376, 1425, 1, 10), ...green(1462, 1565, 1, 9),
  ...green(918, 1010, -1, 8), ...green(1070, 1082, -1, 10), ...green(1116, 1117, -1, 9), [1242, -1, 13, 'mango', 1.2],
  ...green(1288, 1302, -1, 7), [1329, -1, 13, 'mango', 1.1], [1352, -1, 13, 'mango', 1.1], ...green(1392, 1420, -1, 9), ...green(1462, 1480, -1, 9), ...green(1494, 1590, -1, 11),
];
export function bypassRoadTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number; at: string })[] {
  const spot = place(projection);
  return TREES.map(([at, flank, away, kind, size]) => ({ ...spot([at, flank, away]), kind, size, at: `${at} ${flank}` }));
}

/** The planted trees above are all there are on the west side, and past Burhan Shah Road on the east as well. */
export function bypassRoadPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const spot = place(projection);
  const points = Array.from({ length: 159 }, (_, i): Spot => [10 + i * 10, 1, i > 76 ? 0 : 7]).map((at) => ({ ...spot(at), reach: at[2] ? 9 : 14.5 }));
  const [left, right] = [Math.min(...points.map((p) => p.x)) - 15, Math.max(...points.map((p) => p.x)) + 15];
  const [top, bottom] = [Math.min(...points.map((p) => p.z)) - 15, Math.max(...points.map((p) => p.z)) + 15];
  return (x, z) => x > left && x < right && z > top && z < bottom && points.some((p) => Math.hypot(p.x - x, p.z - z) < p.reach);
}
