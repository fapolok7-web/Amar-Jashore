import * as THREE from 'three';
import type { GeoProjection, Point2D } from './projection';
import type { TreeKind } from './foliage';
import type { Landmark } from './landmarks';
import { inset, LandmarkKit, type Face } from './landmarkKit';
import { at, clothes, powerLine, sheet, shutters, table, window } from './mujibRoad';

/**
 * Daratana, the crossing in the middle of town. Ground plans come from OpenStreetMap; storeys, colours and signs were
 * read off street photographs on Mapillary by Shafayat_808 (4 April 2026) and SamsulArafin (18 June 2025), both
 * CC BY-SA 4.0. Nothing of the photographs themselves is used. Sides nobody photographed are guesses.
 */
const GLASS = 0x27363c;
const DARK = 0x17191a;
const RUST = 0x7b5340;

/** The wall looking most nearly in a compass direction. */
export const looking = (kit: LandmarkKit, east: number, north: number): Face => kit.facing(east, -north);

/** Plastic sheeting stretched over the pavement on bamboo. */
export function tarp(kit: LandmarkKit, face: Face, u0: number, u1: number, color: number, out = 1.5): void {
  const [a, b, c, d] = [at(kit, face, u0, 2.25, out), at(kit, face, u1, 2.35, out), at(kit, face, u1, 3.1, 0.05), at(kit, face, u0, 3.1, 0.05)];
  kit.quad([a, b, c, d], color);
  kit.quad([d, c, b, a], new THREE.Color(color).multiplyScalar(0.6).getHex());
  for (const u of [u0 + 0.05, u1 - 0.1]) kit.box(face, u, u + 0.06, 0, 2.3, out - 0.08, out - 0.02, 0x9b7b4c);
}

export function railing(kit: LandmarkKit, face: Face, u0: number, u1: number, y: number, d: number, color: number): void {
  for (const h of [0.35, 0.65, 0.95]) kit.box(face, u0, u1, y + h, y + h + 0.05, d - 0.05, d, color);
  for (let u = u0; u <= u1; u += 0.9) kit.box(face, u, u + 0.05, y, y + 0.95, d - 0.05, d, color);
}

/** A hoarding on a steel frame. */
export function hoarding(kit: LandmarkKit, face: Face, u0: number, u1: number, y0: number, y1: number, d: number, color: number): void {
  for (const u of [u0 + 0.4, (u0 + u1) / 2, u1 - 0.5]) kit.box(face, u, u + 0.12, y0 - 1.2, y1, d - 0.4, d - 0.2, 0x3a4043);
  kit.box(face, u0, u1, y0, y1, d - 0.2, d, 0x8c9194);
  kit.pane(face, u0 + 0.12, u1 - 0.12, y0 + 0.12, y1 - 0.12, d + 0.02, color, 'plaster');
}

/** "Best Buy": a red shopfront four floors high, a drug store on the corner, hoardings piled on the roof. */
function bestBuy(kit: LandmarkKit): void {
  const [WALL, RED] = [0xc9c7c0, 0xc4202c];
  kit.slab(kit.outline, 0, 13, WALL, 'plaster', false);
  const street = looking(kit, 0.8, 0.6);
  const corner = looking(kit, -0.6, 0.8);
  const L = street.length;
  const [r0, r1] = [0.3, L * 0.63];
  kit.box(street, r0, r1, 3, 13.6, 0, 0.5, RED);
  const split = r0 + (r1 - r0) * 0.66;
  for (const y of [4.5, 7.7, 10.9]) {
    for (const [a, b] of [[r0 + 0.5, split - 0.2], [split + 0.3, r1 - 0.5]]) {
      kit.box(street, a - 0.1, b + 0.1, y - 0.1, y + 2, 0.5, 0.56, 0x8f1620);
      kit.pane(street, a, b, y, y + 1.9, 0.58, GLASS);
      kit.pane(street, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, y, y + 1.9, 0.6, 0xb9bfc2, 'plaster');
    }
    kit.sign(street, r0 + 1, split - 0.6, y - 0.95, y - 0.2, 0.53, { title: 'BEST BUY', color: '#ffffff' });
  }
  kit.pane(street, r0 + 0.2, r1 - 0.2, 0.1, 2.9, 0.04, GLASS);
  for (let u = r0; u <= r1; u += 2.2) kit.box(street, u, u + 0.14, 0, 3, 0, 0.12, RED);
  const lantern = new THREE.SphereGeometry(0.34, 10, 7);
  for (const y of [4.4, 7.4, 10.4]) {
    const p = kit.point(street, split + 0.05, 0.95);
    kit.geometry(lantern, new THREE.Matrix4().makeTranslation(p.x, y, p.z), 0xd22a33);
  }

  const drug = { title: 'এস ইসলাম ড্রাগ হাউজ', background: '#1d4f9c', color: '#ffffff' };
  shutters(kit, street, r1 + 0.2, L, { bay: 2.4, colors: [0x5a666a], open: 0 });
  kit.box(street, r1 + 0.2, L, 2.95, 4.35, 0, 0.7, 0x1d4f9c);
  kit.sign(street, r1 + 0.3, L - 0.1, 3.05, 4.25, 0.72, drug);
  shutters(kit, corner, 0, corner.length, { bay: 2.6, colors: [0x5a666a, 0x7d8486], open: 1 });
  kit.box(corner, 0, corner.length, 2.95, 4.35, 0, 0.7, 0x1d4f9c);
  kit.sign(corner, 0.2, corner.length - 0.2, 3.05, 4.25, 0.72, drug);
  for (const u of [0.8, 3.2, 5.6]) window(kit, corner, u, 4.7, 1.2, 0.9, 0x8d8f8e);
  for (const u of [r1 + 0.6, r1 + 3]) window(kit, street, u, 5.2, 1.2, 1.3, 0x8d8f8e, WALL);

  const C = corner.length;
  hoarding(kit, corner, -0.3, C + 0.2, 6, 12.2, 0.45, 0x1c4fa8);
  kit.sign(corner, 0.4, C - 0.6, 9.4, 11.6, 0.5, { title: 'KONKA', color: '#ffffff' });
  hoarding(kit, corner, -0.2, C, 13, 18.2, 0.2, 0x20272b);
  hoarding(kit, corner, 0.3, C + 0.5, 19, 24, 0.2, 0x20272b);
  for (const face of kit.faces) {
    if (face === street || face === corner || face.length < 6) continue;
    for (const y of [4.4, 7.6, 10.6]) for (let u = 1.2; u + 1.4 < face.length; u += 3.4) window(kit, face, u, y, 1.3, 1.3, 0x8d8f8e, WALL);
  }
}

/** The old salmon-pink house: flowers and children's clothes sold under its balcony. */
function salmonHouse(kit: LandmarkKit): void {
  const [WALL, TRIM] = [0xd99080, 0x4f8d97];
  kit.slab(kit.outline, 0, 6.6, WALL, 'plaster', false);
  kit.slab(inset(kit.outline, -0.35), 6.6, 6.8, TRIM);
  const front = looking(kit, 0, 1);
  const L = front.length;
  for (const face of kit.faces) {
    if (face.length < 2) continue;
    const street = face === front || face.nx < -0.5;
    if (street) {
      kit.pane(face, 0.1, face.length - 0.1, 0.1, 2.7, 0.03, DARK, 'plaster');
      kit.box(face, 0, face.length, 3.15, 3.35, 0, 0.75, 0xa9827a);
      railing(kit, face, 0, face.length, 3.35, 0.72, 0x6a4a40);
    }
    for (let u = 0.6, n = 0; u + 1 < face.length; u += 1.9, n++) {
      kit.pane(face, u, u + 0.95, n % 3 === 1 ? 3.4 : 4, 5.6, 0.04, [0x5b3a30, 0x3c4a50, 0x2f5a48][n % 3], 'plaster');
      kit.box(face, u - 0.08, u + 1.03, 5.6, 5.7, 0, 0.12, 0xb9776a);
    }
  }
  tarp(kit, front, 0, L * 0.45, 0xc84f32);
  tarp(kit, front, L * 0.45, L, 0x3f5d86);
  clothes(kit, front, 0.3, L * 0.62, 0.3, 5);
  table(kit, front, 0.2, 1);
  table(kit, front, L - 2.1, 1.1);
  const bloom = new THREE.SphereGeometry(0.16, 6, 5);
  for (let i = 0; i < 12; i++) {
    const p = kit.point(front, L - 2 + (i % 6) * 0.3, 0.95 + (i > 5 ? 0.3 : 0));
    kit.geometry(bloom, new THREE.Matrix4().makeTranslation(p.x, 0.92 + (i % 3) * 0.06, p.z), [0xd3303f, 0xf0c63a, 0xf2efe6, 0xc65aa0][i % 4]);
  }
  for (const [u, y] of [[L - 1.1, 3.4], [L - 1.1, 4.4]]) kit.sign(front, u, u + 0.9, y, y + 0.92, 0.78, { title: 'বিকাশ', background: '#d12053', color: '#ffffff' });
  const side = looking(kit, -1, -0.3);
  kit.box(side, 0.3, side.length - 0.3, 2.3, 3.1, 0.1, 0.9, 0x54707c);
}

/** Four beige storeys over a textile shop and a sports shop. */
function hotelMax(kit: LandmarkKit): void {
  const WALL = 0xc9b79f;
  kit.slab(kit.outline, 0, 13.2, WALL, 'plaster', false);
  const front = looking(kit, 0, 1);
  const L = front.length;
  shutters(kit, front, 0, L, { bay: 3.1, colors: [0x2c3032, 0x3a4043] });
  kit.box(front, 0, L, 2.95, 4.5, 0, 0.5, 0x23282b);
  kit.sign(front, 0.1, L - 0.1, 3.05, 4.4, 0.52, { title: 'খেলাধুলা !!!', background: '#1c2a26', color: '#e9dd3c' });
  kit.pane(front, 0.2, L - 0.2, 4.7, 6.7, 0.03, 0x7f8688, 'plaster');
  railing(kit, front, 0.1, L - 0.1, 4.6, 0.5, 0xc6cbcd);
  kit.box(front, 0, L, 6.8, 8.1, 0, 0.55, 0x22282c);
  kit.sign(front, 0.1, L - 0.1, 6.9, 8, 0.57, { title: 'জামিল টেক্সটাইল', background: '#20262b', color: '#ffffff' });
  kit.box(front, 0, L, 8.15, 9.1, 0, 0.55, 0xdfe5ea);
  kit.sign(front, L * 0.45, L - 0.1, 8.2, 9.05, 0.57, { title: 'SENSODYNE', background: '#e4e9ee', color: '#1f4f9a' });
  for (const y of [9.3, 11.4]) {
    kit.pane(front, 0.2, L - 0.2, y, y + 1.6, 0.03, 0x2b2f31, 'plaster');
    kit.box(front, -0.1, L + 0.1, y - 0.15, y + 0.05, 0, 0.8, WALL);
    railing(kit, front, 0, L, y, 0.75, 0xc6cbcd);
  }
  kit.box(front, -0.1, L + 0.1, 13.1, 13.4, -0.3, 0.9, WALL);

  // The beauty parlour's banner looks out over the pink house next door
  const side = looking(kit, -1, 0);
  kit.box(side, 0.3, 6.6, 7.2, 9.4, 0, 0.14, 0xa3232d);
  kit.sign(side, 0.4, 6.5, 7.3, 9.3, 0.16, { title: "রাজিয়া'স মেকওভার", subtitle: 'এন্ড বিউটি পার্লার', background: '#a82a33', color: '#ffe9d8' });
  for (const [u, y] of [[2, 10.6], [6.8, 10.6], [9.6, 7.6], [9.6, 10.6]]) window(kit, side, u, y, 0.9, 1.5, 0x6f6456);
  for (const face of [looking(kit, 1, 0), looking(kit, 0, -1)]) for (const y of [4.4, 7.5, 10.6]) for (let u = 1; u + 1.4 < face.length; u += 3.2) window(kit, face, u, y, 1.3, 1.4, 0x6f6456, WALL);
}

/** Household goods from floor to roof, the front all signs. */
function rflBazar(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 7.4, 0xb9c8c4, 'plaster', false);
  const front = looking(kit, 0, 1);
  const L = front.length;
  shutters(kit, front, 0, L, { bay: 2.7, colors: [0xc9a92c], pier: 0x8c8f8f });
  const board = { title: 'আর.এফ.এল বাজার', color: '#ffffff' };
  kit.box(front, 0, L, 2.95, 7.3, 0, 0.4, 0x7d3f78);
  kit.sign(front, 1.7, L - 0.1, 2.98, 3.9, 0.42, { ...board, background: '#5b2f6d' });
  kit.sign(front, 1.7, L - 0.1, 4, 5.4, 0.42, { ...board, background: '#a8447f' });
  kit.sign(front, 1.7, L - 0.1, 5.5, 7.2, 0.42, { title: 'আর.এফ.এল বাজার', background: '#e7ecec', color: '#c22b33' });
  // A strip of pictures of buckets, chairs and jugs
  kit.box(front, 0.1, 1.55, 2.95, 7.6, 0.4, 0.5, 0x58a9c4);
  for (let i = 0; i < 12; i++) kit.pane(front, 0.25 + (i % 2) * 0.62, 0.72 + (i % 2) * 0.62, 3.2 + Math.floor(i / 2) * 0.7, 3.65 + Math.floor(i / 2) * 0.7, 0.52, [0xd6454b, 0xeef2f2, 0x2f6db5, 0x3a3f42][i % 4], 'plaster');
  for (const face of [looking(kit, 1, 0), looking(kit, -1, 0)]) for (let u = 1.5; u + 1.4 < face.length; u += 3.6) window(kit, face, u, 4.4, 1.3, 1.3, 0x7c8583);
}

/** Bhairab Hotel, yellow and shining, with a dark red eave. */
function bhairabHotel(kit: LandmarkKit): void {
  const [GOLD, EAVE] = [0xb8a645, 0x6d2430];
  kit.slab(kit.outline, 0, 7, GOLD, 'plaster', false);
  const front = looking(kit, -1, 0);
  for (const face of kit.faces) {
    const L = face.length;
    if (face.nx > -0.8) {
      if (L > 4) for (let u = 1; u + 1.4 < L; u += 3) window(kit, face, u, 4.3, 1.3, 1.4, 0x9c9f98);
      continue;
    }
    kit.pane(face, 0.1, L - 0.1, 0.1, 2.8, 0.03, 0x2a211b, 'plaster');
    kit.box(face, 0, L, 2.85, 4.1, 0, 0.35, 0xb59b22);
    kit.pane(face, 0.15, L - 0.15, 4.25, 5.75, 0.04, GLASS);
    for (let u = 0.1; u < L; u += 1.25) kit.box(face, u, u + 0.09, 4.2, 5.8, 0, 0.1, 0xa9b0b2);
    kit.box(face, 0, L, 4.95, 5.02, 0, 0.09, 0xa9b0b2);
    sheet(kit, face, -0.2, L + 0.2, 6.95, 0.95, 8, -0.3, EAVE);
  }
  const L = front.length;
  kit.sign(front, 1.2, L - 1.2, 2.95, 4, 0.37, { title: 'ভৈরব হোটেল', color: '#8c1822' });
  kit.sign(front, 0.4, L - 0.4, 5.85, 6.95, 0.06, { title: 'ভৈরব হোটেল', color: '#3a3320' });
  tarp(kit, front, 0.3, L * 0.55, 0xd8d2c4, 1.3);
  kit.box(front, L * 0.6, L * 0.6 + 1.6, 0, 1.1, 0.3, 0.9, 0x2f8a78);
}

/** Tin-roofed eating houses in front of bare concrete. */
function eatingHouses(kit: LandmarkKit): void {
  kit.slab(kit.outline, 0, 7, 0x6c6a66, 'plaster', false);
  const front = looking(kit, -1, 0);
  const L = front.length;
  for (const face of kit.faces) if (face !== front) for (const y of [1.2, 4.4]) for (let u = 1; u + 1.4 < face.length; u += 3) window(kit, face, u, y, 1.3, 1.3, 0x4a4b4a);
  kit.pane(front, 0.1, L - 0.1, 0.1, 2.7, 0.03, 0x1d1815, 'plaster');
  kit.pane(front, 0, L, 5.2, 6.9, 0.02, 0x59636a, 'tin');
  sheet(kit, front, 0, L, 2.75, 1.2, 3.3, 0, RUST);
  kit.box(front, 0.1, L * 0.55, 3.35, 5.1, 0, 0.3, 0x14171a);
  kit.sign(front, 0.3, L * 0.54, 3.45, 5, 0.32, { title: 'হোটেল', subtitle: 'রেস্টুরেন্ট', background: '#14171a', color: '#e9ebe6' });
  for (const u of [L * 0.58, L * 0.79]) {
    kit.box(front, u, u + L * 0.19, 3.5, 4.9, 0, 0.2, 0xc8502e);
    kit.sign(front, u + 0.08, u + L * 0.19 - 0.08, 3.6, 4.8, 0.22, { title: 'বাংলালিংক', background: '#cf5530', color: '#ffffff' });
  }
  tarp(kit, front, 0.2, L * 0.4, 0xa8342c);
  tarp(kit, front, L * 0.55, L - 0.2, 0xb9a28e);
  table(kit, front, L * 0.42, 0.7);
}

/** The crooked corner towards Hazi Mohashin Road, its upper floor a faded purple. */
function purpleCorner(kit: LandmarkKit): void {
  const WALL = 0x9b7f95;
  kit.slab(kit.outline, 0, 6.6, WALL, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    const street = face.nx < -0.5 || face.nz > 0.5;
    if (street) shutters(kit, face, 0, L, { bay: 2.6, colors: [0x4d5a5c, 0x5f4a40], open: 0, pier: WALL });
    else kit.pane(face, 0.3, L - 0.3, 0.1, 2.4, 0.03, 0x5d5752, 'plaster');
    if (street) sheet(kit, face, 0, L, 2.8, 0.85, 3.4, 0, RUST);
    for (let u = 0.8; u + 1.3 < L; u += 2.7) window(kit, face, u, 4.1, 1.2, 1.3, 0xb9bdbb);
    kit.box(face, 0, L, 6.5, 6.75, -0.1, 0.35, 0x5c5a58);
  }
  const west = looking(kit, -1, -0.2);
  tarp(kit, west, 0, west.length, 0xa8342c, 1.3);
}

/** Collectorate Canteen: an old iron-roofed hall under a crowd of boards. */
function canteen(kit: LandmarkKit): void {
  kit.walls(kit.outline, 0, 3.5, 0x7d4038);
  const front = looking(kit, 0.3, 0.9);
  const L = front.length;
  const depth = looking(kit, 0.9, -0.3).length;
  sheet(kit, front, -0.3, L + 0.3, 3.4, 0.5, 4.9, -depth / 2, RUST);
  sheet(kit, front, L + 0.3, -0.3, 3.4, -depth - 0.4, 4.9, -depth / 2, RUST);
  for (const face of kit.faces) if (Math.abs(face.nx * front.nx + face.nz * front.nz) < 0.3) {
    const [a, b, c] = [at(kit, face, 0, 3.5, 0), at(kit, face, face.length, 3.5, 0), at(kit, face, face.length / 2, 4.9, 0)];
    kit.quad([a, b, c, c], 0x6a3a33);
  }
  kit.pane(front, 0.4, L * 0.55, 0.1, 2.4, 0.03, DARK, 'plaster');
  shutters(kit, front, L * 0.6, L, { bay: 2.2, colors: [0x5d5a55] });
  // Seen from the crossing the green board hangs on the left, the yellow ones on the right
  kit.box(front, 0.2, L * 0.5, 2.7, 4.3, 0.1, 0.34, 0x1e7a5a);
  kit.sign(front, 0.25, L * 0.5 - 0.05, 2.75, 4.25, 0.36, { title: 'কালেক্টরেট ক্যান্টিন', subtitle: 'লিমিটেড', background: '#1f7f5c', color: '#ffffff' });
  kit.box(front, L * 0.54, L - 0.2, 3, 4, 0.1, 0.34, 0xd1b12c);
  kit.box(front, L * 0.5, L * 0.88, 4.2, 5.2, -0.5, -0.4, 0xc6a024);
  table(kit, front, 0.8, 0.8);
  umbrella(kit, kit.point(front, L * 0.62, 2), 2.5);
}

function umbrella(kit: LandmarkKit, { x, z }: Point2D, y: number): void {
  const [cone, stick] = [new THREE.ConeGeometry(1.35, 0.55, 8, 1, true), new THREE.CylinderGeometry(0.03, 0.03, y, 5)];
  const flat = cone.toNonIndexed();
  const position = flat.getAttribute('position');
  const colors = [0xd0453e, 0xe9e5da, 0x3f7fb4, 0x3b9565];
  for (let i = 0; i < position.count; i += 6) {
    const p = [0, 1, 2, 3, 4, 5].map((k) => [position.getX(i + k) + x, position.getY(i + k) + y, position.getZ(i + k) + z]);
    const color = colors[(i / 6) % 4];
    kit.quad([p[0], p[1], p[2], p[2]], color);
    kit.quad([p[3], p[4], p[5], p[5]], color);
    kit.quad([p[2], p[1], p[0], p[0]], 0x8a857c);
    kit.quad([p[5], p[4], p[3], p[3]], 0x8a857c);
  }
  kit.geometry(stick, new THREE.Matrix4().makeTranslation(x, y / 2, z), 0x8d9294);
}

export const DARATANA: Record<string, Landmark> = {
  'way/532862454': { height: 13.4, roof: 13.05, far: 0xb06a66, build: bestBuy },
  'way/575191316': { height: 6.8, roof: 6.85, far: 0xc98e80, build: salmonHouse },
  'way/532863681': { height: 13.4, roof: 13.25, far: 0xb8a994, build: hotelMax },
  'way/575191315': { height: 7.4, roof: 7.45, far: 0x9a7f98, build: rflBazar },
  'way/575191402': { height: 7.4, roof: 7.05, far: 0xb49f3a, build: bhairabHotel },
  'way/532906369': { height: 7, roof: 7.05, far: 0x6d6660, build: eatingHouses },
  'way/532864740': { height: 6.7, roof: 6.8, far: 0x8d7a89, build: purpleCorner },
  'way/669482005': { height: 4.9, far: 0x7a4f42, build: canteen },
};

/** Behind Bhairab Hotel and Best Buy the photographs show nothing but sky. */
export const DARATANA_HEIGHTS: Record<string, number> = { 'way/575191401': 6.4, 'way/575191400': 3.2, 'way/1014286741': 10 };

/** "Taj Max": two turquoise floors in the fork of the roads, posters of food in its windows. */
function tajMax(kit: LandmarkKit): void {
  const WALL = 0x3f9c9c;
  kit.slab(kit.outline, 0, 6.3, WALL, 'plaster', false);
  kit.slab(inset(kit.outline, -0.45), 6.3, 6.42, 0x3a4244);
  const front = looking(kit, 0, 1);
  for (const face of kit.faces) {
    const L = face.length;
    if (face.nz > 0.7) continue;
    shutters(kit, face, 0, L, { bay: 2.6, colors: [0x7a3a2c, 0x8a4632] });
    kit.box(face, 0, L, 2.95, 3.1, 0, 0.6, 0x7d5a35);
    for (let u = 0.45; u + 1.5 < L; u += 1.95) {
      kit.box(face, u - 0.07, u + 1.57, 4.1, 5.87, 0, 0.05, 0x20383a);
      for (const k of [0, 0.78]) {
        kit.pane(face, u + k, u + k + 0.7, 4.18, 5.8, 0.07, k ? 0xcdbb45 : 0x9fb048, 'plaster');
        kit.pane(face, u + k + 0.12, u + k + 0.58, 4.4, 4.95, 0.08, 0xeae6cf, 'plaster');
      }
    }
  }
  const L = front.length;
  kit.box(front, 0, L, 3.05, 4, 0, 0.3, 0x1c2322);
  kit.sign(front, 0.1, L * 0.63, 3.1, 3.95, 0.32, { title: 'তাজ ম্যাক্স', background: '#1d2624', color: '#d8dcd6' });
  kit.box(front, L * 0.65, L, 3.05, 4, 0.3, 0.33, 0xb1609c);
  const west = looking(kit, -1, 0);
  kit.box(west, 1, 2.2, 3.3, 4.4, 0.05, 0.9, 0xc9cdcb);
  kit.sign(west, 2.6, 3.7, 3.2, 4.4, 0.62, { title: 'BIZLI', background: '#c9cf35', color: '#7a1d3a' });
}

/** The traffic police's cabin, papered over by a maker of refrigerators. */
function policeBox(kit: LandmarkKit): void {
  const BLUE = 0x2291c4;
  kit.slab(kit.outline, 0, 3.1, BLUE, 'plaster');
  const front = looking(kit, 0.7, 0.7);
  const L = front.length;
  kit.box(front, -0.05, L + 0.05, 2.9, 3.4, -0.1, 0.12, 0x1d2f45);
  kit.sign(front, 0, L, 2.93, 3.37, 0.14, { title: 'ট্রাফিক পুলিশ বক্স', background: '#1d2f45', color: '#ffffff' });
  kit.sign(front, L * 0.5, L - 0.1, 2.35, 2.8, 0.03, { title: 'WALTON', color: '#ffffff' });
  kit.pane(front, L * 0.36, L * 0.52, 0.1, 1.9, 0.03, 0x4fa8cc, 'plaster');
  kit.pane(front, L * 0.54, L * 0.74, 0.7, 1.9, 0.03, 0x1b2022, 'plaster');
  for (let y = 0.8; y < 1.9; y += 0.18) kit.pane(front, L * 0.54, L * 0.74, y, y + 0.03, 0.045, 0x8a9296, 'plaster');
  for (let i = 0; i < 8; i++) kit.pane(front, L * (i % 2 ? 0.8 : 0.07), L * (i % 2 ? 0.95 : 0.28), 0.4 + Math.floor(i / 2) * 0.42, 0.62 + Math.floor(i / 2) * 0.42, 0.03, 0xdfeaf0, 'plaster');
  for (let i = 0; i < 4; i++) kit.pane(front, L * 0.12 + i * 0.36, L * 0.12 + i * 0.36 + 0.26, 2.1, 2.45 + (i % 2) * 0.15, 0.03, i % 2 ? 0xc9d2d6 : 0x33414a, 'plaster');
}

/** The big screen that no longer lights up. */
function screen(kit: LandmarkKit): void {
  const front = looking(kit, 0.6, 0.8);
  const L = front.length;
  for (const u of [L * 0.3, L * 0.68]) kit.box(front, u, u + 0.16, 0, 2.6, -0.3, -0.14, 0x6f777a);
  kit.box(front, 0, L, 2.4, 5.8, -0.35, 0, 0xc9cecf);
  kit.box(front, 0, L, 2.4, 5.8, -0.36, -0.35, 0x8d9395);
  kit.pane(front, 0.18, L - 0.18, 2.58, 5.62, 0.02, 0x3b3a34, 'plaster');
}

/** Long shed behind the bamboo frames of closed stalls; the crossing's wires hang from here too. */
function marketShed(kit: LandmarkKit): void {
  const front = looking(kit, 0.27, 0.96);
  const L = front.length;
  kit.walls(kit.outline, 0, 2.7, 0xb09a6a);
  sheet(kit, front, -0.3, L + 0.3, 2.65, 0.7, 3.9, -2.4, RUST);
  kit.pane(front, 0.3, L * 0.45, 0.1, 2.2, 0.03, 0x4b4238, 'plaster');
  kit.box(front, L * 0.5, L * 0.5 + 2.9, 1.3, 3.5, 0.75, 0.85, 0xe6e4dd);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) kit.pane(front, L * 0.5 + 0.15 + c * 0.45, L * 0.5 + 0.5 + c * 0.45, 1.45 + r * 0.45, 1.75 + r * 0.45, 0.87, (r + c) % 4 ? 0xb9b4ae : 0xb04a48, 'plaster');
  table(kit, front, 0.6, 1);
  table(kit, front, 2.8, 1);
}

/** The memorial's stone beam on two broad piers. */
function memorial(kit: LandmarkKit): void {
  const front = looking(kit, 0.4, 0.9);
  const L = front.length;
  const STONE = 0xc4bdae;
  const whole = (u0: number, u1: number, y0: number, y1: number, color = STONE) => {
    kit.box(front, u0, u1, y0, y1, -0.8, 0, color);
    kit.quad([at(kit, front, u1, y0, -0.8), at(kit, front, u0, y0, -0.8), at(kit, front, u0, y1, -0.8), at(kit, front, u1, y1, -0.8)], color);
  };
  whole(1, 1.8, 0, 4.9);
  whole(L - 1.8, L - 1, 0, 5.1);
  whole(0, L, 3.3, 4);
  whole(L - 2.1, L - 0.7, 4.8, 5.2);
  for (const u of [1.1, L - 1.7]) kit.pane(front, u, u + 0.6, 0.6, 2.8, 0.02, 0xa7584a, 'plaster');
}

/** Metres east and north of a point in the middle of the crossing; corners run clockwise on the map. */
type Spot = readonly [east: number, north: number];

const EXTRAS: { id: string; corners: readonly Spot[]; landmark: Landmark }[] = [
  { id: 'daratana/taj-max', corners: [[-4, -52.3], [3, -52.3], [3.4, -57.4], [-5.4, -57.4]], landmark: { height: 6.4, roof: 6.45, far: 0x4c9492, build: tajMax } },
  { id: 'daratana/police-box', corners: [[-13, -14.6], [-10.2, -17.4], [-11.6, -18.8], [-14.4, -16]], landmark: { height: 3.4, far: 0x3286ae, build: policeBox } },
  { id: 'daratana/screen', corners: [[-19.4, -7.4], [-15.8, -10.1], [-16, -10.4], [-19.6, -7.7]], landmark: { height: 5.8, far: 0x7d8182, build: screen } },
  { id: 'daratana/market-shed', corners: [[-24, -10.4], [-17.2, -12.3], [-17.9, -14.7], [-24.6, -12.7]], landmark: { height: 3.6, far: 0x7a5c48, build: marketShed } },
  { id: 'daratana/memorial', corners: [[-31.5, 2.5], [-24.5, -0.5], [-24.8, -1.2], [-31.8, 1.8]], landmark: { height: 5.2, far: 0xb7b0a2, build: memorial } },
];

/** Poles, and between which of them the wires hang. */
const POLES: readonly Spot[] = [[9.6, 19], [8.6, 4], [11.4, -25.8], [-9.4, -19.4], [-17.5, -38.3]];
const WIRES = [[0, 1], [1, 2], [1, 3], [2, 3], [3, 4]] as const;

const place = (projection: GeoProjection) => {
  const middle = projection.project(23.1667, 89.2095);
  return ([east, north]: Spot): Point2D => ({ x: middle.x + east, z: middle.z - north });
};

/** Puts up each pole once, except those `standing` already, and strings the wires. */
export function hangWires(kit: LandmarkKit, poles: Point2D[], wires: readonly (readonly [number, number])[], standing: number[] = []): void {
  const drawn = new Set(standing);
  for (const [a, b] of wires) {
    const [from, to] = [poles[a], poles[b]];
    const line = LandmarkKit.facesOf([to, from, { x: from.x + 1, z: from.z + 1 }])[0];
    powerLine(kit, line, [0, line.length], 0, [a, b].map((n) => !drawn.has(n) && Boolean(drawn.add(n))));
  }
}

export function daratanaExtras(projection: GeoProjection): { id: string; landmark: Landmark; outline: Point2D[] }[] {
  const spot = place(projection);
  return EXTRAS.map(({ id, corners, landmark }) => {
    const outline = corners.map(spot);
    if (landmark.build !== policeBox) return { id, landmark, outline };
    const build = (kit: LandmarkKit): void => {
      policeBox(kit);
      hangWires(kit, POLES.map(spot), WIRES, [4]);
    };
    return { id, outline, landmark: { ...landmark, build } };
  });
}

/** No street trees grow among the shops around the crossing. */
export function daratanaPaving(projection: GeoProjection): (x: number, z: number) => boolean {
  const { x: left, z: top } = place(projection)([-16, 25]);
  return (x, z) => x > left && x < left + 38 && z > top && z < top + 85;
}

/** The palms and mango trees of the Collectorate's garden, towering over the sheds. */
export function daratanaTrees(projection: GeoProjection): (Point2D & { kind: TreeKind; size: number })[] {
  const spot = place(projection);
  const trees: [number, number, TreeKind, number][] = [
    [-26, -29, 'coconut', 1.25], [-33, -28.5, 'coconut', 1.35], [-23, -35, 'coconut', 1.2], [-40, -26, 'coconut', 1.25], [-30, -36, 'mango', 1.2],
    [-44, -18, 'rain', 1.2], [-38, -34, 'rain', 1.25], [-34, -3, 'neem', 1.1], [-41, -8, 'palm', 1.3], [-19, 3, 'coconut', 1],
  ];
  return trees.map(([east, north, kind, size]) => ({ ...spot([east, north]), kind, size }));
}
