import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point2D } from './projection';
import type { GraphicsQuality } from '../store/save';
import { rectangle } from './geometry';
import { DARATANA } from './daratana';
import { JAIL_ROAD } from './jailRoad';
import { JAIL_ROAD_EAST } from './jailRoadEast';
import { MUJIB_ROAD } from './mujibRoad';
import { PALBARI_ROAD } from './palbariRoad';
import { ARABPUR_ROAD } from './arabpurRoad';
import { AIRPORT_ROAD } from './airportRoad';
import { BYPASS_ROAD } from './bypassRoad';
import { CHANCHRA_ROAD } from './chanchraRoad';
import { inset, landmarkMaterials, LandmarkKit, SignAtlas, type Face } from './landmarkKit';

/**
 * Jashore's best-known buildings, modelled one by one after how they really look. Position and ground plan come from
 * OpenStreetMap; heights and details are estimates from photographs.
 */
export interface Landmark {
  height: number;
  /** Colour of the plain block that stands in from far away. */
  far: number;
  /** Where the flat roof lies, if it is not hidden or has a colour of its own. */
  roof?: number;
  build(kit: LandmarkKit): void;
}

const WHITE = 0xe9e5da;
const GLASS = 0x2c4350;
const DARK = 0x1c2226;
const ROOF = 0x7d7a72;

/** Bands of windows between columns, floor by floor. */
function ribbons(kit: LandmarkKit, face: Face, options: {
  floors: number[]; head: number; bay: number; pier: number; frame: number; glass?: number; sill?: number; depth?: number; panes?: number;
}): void {
  const { floors, head, pier, frame, glass = GLASS, sill = 0, depth = 0.14, panes = 3 } = options;
  if (face.length < 1.6) return;
  const count = Math.max(1, Math.round(face.length / options.bay));
  const bay = face.length / count;
  for (const y of floors) {
    for (let i = 0; i < count; i++) {
      const u0 = i * bay + pier / 2;
      const u1 = (i + 1) * bay - pier / 2;
      kit.pane(face, u0, u1, y, y + head, 0.03, glass);
      for (let k = 1; k < panes; k++) {
        const u = u0 + (u1 - u0) * k / panes;
        kit.pane(face, u - 0.04, u + 0.04, y, y + head, 0.06, frame, 'plaster');
      }
      kit.pane(face, u0, u1, y + head * 0.66, y + head * 0.66 + 0.07, 0.055, frame, 'plaster');
    }
    if (sill) kit.box(face, 0, face.length, y - 0.16, y, 0, sill, frame);
  }
  if (depth > 0) for (let i = 0; i <= count; i++) {
    const u = Math.min(face.length - pier / 2, Math.max(pier / 2, i * bay));
    kit.box(face, u - pier / 2, u + pier / 2, 0, floors.at(-1)! + head + 0.3, 0, depth, frame);
  }
}

/** The red Collectorate of 1885: open arcades on both floors, white arches, a ball on every pier. */
function collectorate(kit: LandmarkKit): void {
  const RED = 0x953a30;
  const DEEP = 0x6f211e;
  const TRIM = 0xe6e1d8;
  const F = 'flood';
  const back = inset(kit.outline, 2.2);
  kit.slab(kit.outline, 0, 0.8, DEEP, F, false);
  kit.walls(back, 0.8, 11.2, 0x7d3a33, 'plaster');
  kit.slab(kit.outline, 4.6, 4.6, 0xb9a99a, 'plaster');
  kit.slab(kit.outline, 7.7, 7.7, 0xa79c90, 'plaster', false);
  kit.slab(kit.outline, 11.2, 11.55, TRIM, F);
  const ball = new THREE.SphereGeometry(0.27, 6, 4);
  const urn = new THREE.CylinderGeometry(0.42, 0.2, 0.75, 6);
  for (const face of kit.faces) {
    const { length } = face;
    const bay = kit.arcade(face, 0, length, 0.8, 4.6, { bay: 3.8, pier: 0.42, spring: 2.95, rise: 0.8, thick: 0.4, color: RED, trim: TRIM, finish: F });
    kit.pane(face, 0, length, 4.6, 7.7, 0, RED, F);
    kit.arcade(face, 0, length, 7.7, 11.2, { bay: 3.8, pier: 0.42, spring: 9.75, rise: 0.75, thick: 0.4, color: RED, trim: TRIM, finish: F });
    const bays = Math.round(length / bay);
    kit.box(face, 0, length, 4.5, 4.72, 0, 0.16, TRIM, F);
    kit.box(face, 0, length, 7.5, 7.72, 0, 0.16, TRIM, F);
    kit.box(face, 0, length, 11.0, 11.55, 0, 0.42, TRIM, F);
    kit.box(face, 0, length, 11.55, 12.2, -0.3, 0, RED, F);
    kit.box(face, 0, length, 12.2, 12.36, -0.38, 0.1, TRIM, F);
    kit.box(face, 0, length, 7.7, 8.5, -0.26, -0.12, RED, F);
    kit.box(face, 0, length, 8.5, 8.62, -0.32, -0.06, TRIM, F);
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(length - 0.3, Math.max(0.3, i * bay));
      for (const [y0, y1] of [[0.8, 4.5], [4.72, 7.5], [7.72, 11]]) kit.box(face, u - 0.3, u + 0.3, y0, y1, 0, 0.13, RED, F);
      for (const y of [1.0, 2.75, 9.5]) kit.box(face, u - 0.36, u + 0.36, y, y + 0.17, 0, 0.2, TRIM, F);
      const end = i === 0 || i === bays;
      kit.box(face, u - 0.2, u + 0.2, 12.36, 12.7, -0.35, 0.05, TRIM, F);
      kit.geometry(end ? urn : ball, kit.frame(face, u, end ? 13.05 : 12.9, -0.15), TRIM, F);
    }
    for (let i = 0; i < bays; i++) {
      const middle = (i + 0.5) * bay;
      if (bay > 2.4) for (const offset of [-0.68, 0, 0.68]) {
        const arch = (half: number, foot: number, spring: number) => {
          const points = [new THREE.Vector2(middle + offset - half, foot), new THREE.Vector2(middle + offset + half, foot)];
          for (let k = 0; k <= 4; k++) points.push(new THREE.Vector2(middle + offset + Math.cos(Math.PI * k / 4) * half, spring + Math.sin(Math.PI * k / 4) * half));
          return new THREE.Shape(points);
        };
        kit.plate(face, arch(0.32, 4.95, 6.15), 0.06, 0.06, TRIM, F);
        kit.plate(face, arch(0.2, 5.05, 6.12), 0.09, 0.09, GLASS, 'glass');
      }
      for (let k = -2; k <= 2; k++) kit.pane(face, middle + k * 0.42 - 0.11, middle + k * 0.42 + 0.11, 6.92, 7.14, 0.05, TRIM, F);
      if (length < 4) continue;
      for (const y of [0.82, 7.72]) kit.pane(face, middle - 0.65, middle + 0.65, y, y + 2.5, -2.14, 0x24403a, 'plaster');
    }
  }
  const front = kit.facing(0.27, -0.96);
  kit.sign(front, front.length / 2 - 6, front.length / 2 + 6, 6.0, 7.4, 0.2,
    { title: 'জেলা প্রশাসকের কার্যালয়, যশোর', subtitle: 'JASHORE COLLECTORATE', background: '#143b2f', color: '#fff4d8' });
}

/** Monihar cinema: a white band with round openings above a screen of fins, and the red name. */
function monihar(kit: LandmarkKit): void {
  const CREAM = 0xf0eadb;
  const BRICK = 0x96452f;
  const front = kit.facing(-0.63, 0.78);
  const L = front.length;
  kit.slab(kit.outline, 0, 15.2, BRICK, 'brick', false);
  for (const face of kit.faces) {
    if (face === front) continue;
    kit.box(face, 0, face.length, 14.6, 15.8, -0.3, 0.12, CREAM);
    kit.box(face, 0, face.length, 4.6, 5.0, 0, 0.14, CREAM);
    ribbons(kit, face, { floors: [1.2], head: 2.4, bay: 6.4, pier: 2.6, frame: 0xcfc6b4, depth: 0 });
    for (let u = 3.2; u < face.length - 1; u += 6.4) kit.box(face, u - 0.35, u + 0.35, 0, 14.6, 0, 0.22, 0xb9a98f);
  }
  // Ground floor shops under a long canopy
  const bay = (L - 0.8) / 9;
  const shutters = [0x3f6f8f, 0x7b8288, 0x2f7a5a, 0x8b8f92, 0xa8763a];
  for (let i = 0; i < 9; i++) {
    const u = 0.4 + i * bay;
    // Every third shop is closed; the others stand open with their stock inside
    if (i % 3 === 1) for (let y = 0; y < 3; y += 0.3) kit.box(front, u, u + bay, y, y + 0.24, 0, 0.1, shutters[i % 5]);
    else {
      kit.pane(front, u, u + bay, 0, 3, 0.04, i === 3 || i === 5 ? 0x4b3b30 : 0x57504a, 'plaster');
      for (let row = 0; row < 4; row++) for (let k = 0; k < 6; k++) {
        kit.pane(front, u + 0.5 + k * bay * 0.14, u + 0.5 + k * bay * 0.14 + 0.45, 0.5 + row * 0.6, 0.95 + row * 0.6, 0.06, [0xc9572f, 0xe2b04a, 0x4e8a9c, 0xd9d2bf, 0x7f9a52][(i * 3 + row * 2 + k) % 5], 'plaster');
      }
    }
    kit.box(front, u, u + bay, 3, 3.6, 0, 0.16, shutters[(i + 2) % 5]);
  }
  for (let u = 0.4; u <= L; u += (L - 0.8) / 9) kit.box(front, u - 0.22, u + 0.22, 0, 3.6, 0, 0.35, 0xcdbfa6);
  kit.box(front, 0, L, 3.6, 4.75, 0, 1.15, 0xa51d23);
  // Fins in front of a dark wall
  kit.pane(front, 2, L - 2, 4.75, 12.8, 0.04, 0x30363a, 'plaster');
  for (let u = 2.2; u < L - 2; u += 0.62) kit.box(front, u - 0.09, u + 0.09, 4.75, 12.8, 0.05, 0.62, CREAM);
  // The band
  const bend = (u: number) => 0.35 + 0.75 * Math.sin(Math.PI * Math.min(1, Math.max(0, u / L)));
  const band = new THREE.Shape();
  const steps = 28;
  band.moveTo(0, 12.6);
  for (let i = 1; i <= steps; i++) band.lineTo(L * i / steps, 12.6);
  for (let i = steps; i >= 0; i--) band.lineTo(L * i / steps, 17.6);
  for (let i = 0; i < 7; i++) {
    const hole = new THREE.Path();
    hole.absarc(L * (0.11 + i * 0.13), 15.1, 1.35, 0, Math.PI * 2, true);
    band.holes.push(hole);
    const ring = Array.from({ length: 11 }, (_, k) => [Math.cos(Math.PI * k / 10), Math.sin(Math.PI * k / 10)]);
    const cu = L * (0.11 + i * 0.13);
    kit.plate(front, new THREE.Shape([...ring.map(([c, s]) => new THREE.Vector2(cu + c * 1.75, 15.35 + s * 1.75)),
      ...ring.reverse().map(([c, s]) => new THREE.Vector2(cu + c * 1.5, 15.35 + s * 1.5))]), 0.3, 0.42, CREAM, 'plaster', bend);
  }
  kit.plate(front, band, 0, 0.32, CREAM, 'plaster', bend);
  kit.pane(front, 0.2, L - 0.2, 12.6, 17.4, -0.6, 0x4a3b33, 'plaster');
  kit.box(front, 0, L, 17.3, 17.6, -2.4, 0.3, CREAM);
  for (const u of [0, L - 0.3]) kit.box(front, u, u + 0.3, 12.6, 17.4, -2.4, 0.4, CREAM);
  // Hoardings on the roof, held by struts
  for (const [u0, u1, poster] of [[2, 15, 1], [18, 27, 0], [30, 41, 2]]) {
    kit.box(front, u0, u1, 18.6, 23.4, -1.6, -1.4, 0x7d8286);
    for (let u = u0 + 0.6; u < u1; u += 2.4) kit.box(front, u - 0.06, u + 0.06, 17.4, 18.7, -1.6, -1.48, 0x54585c);
    kit.sign(front, u0 + 0.1, u1 - 0.1, 18.7, 23.3, -1.36, { title: ['শুভ মুক্তি', 'আসিতেছে', 'মণিহার সিনেপ্লেক্স'][poster], color: '#fff6da', poster });
  }
  kit.sign(front, 3, 15, 8.4, 12.2, 0.68, { title: 'চলিতেছে', color: '#ffe9a8', poster: 0 });
  kit.sign(front, 17, 35, 5.2, 8.6, 0.68, { title: 'এ সপ্তাহের ছবি', color: '#ffffff', poster: 1 });
  kit.sign(front, 16, 34, 8.8, 12.6, 0.72, { title: 'মণিহার', color: '#d8221f', outline: '#fff4e0' });
  kit.sign(front, 1, L - 1, 3.72, 4.65, 1.17, { title: 'মণিহার সিনেমা হল  •  MONIHAR CINEMA HALL  •  ক্যাফে মণিহার', color: '#fff3d2' });
}

/** The old brick station with its long arcade, and the cream two-storey middle. */
function station(kit: LandmarkKit): void {
  const BRICK = 0x9b4a35;
  const LIME = 0xd9c9ab;
  const CREAM = 0xe9dfc4;
  const town = kit.facing(0.47, -0.88);
  const rails = kit.facing(-0.47, 0.88);
  const back = inset(kit.outline, 2.0);
  kit.walls(back, 0, 5.2, 0x8a5543, 'plaster');
  kit.slab(kit.outline, 0, 0.18, 0xa39c90, 'plaster', false);
  kit.slab(kit.outline, 5.0, 5.25, 0xa89c8c);
  for (const face of kit.faces) {
    const L = face.length;
    if (face !== town && face !== rails) {
      kit.box(face, 0, L, 0, 5.2, -0.4, 0, BRICK, 'brick');
      ribbons(kit, face, { floors: [1.3], head: 2, bay: 5, pier: 3.2, frame: LIME, depth: 0 });
    } else {
      const bay = kit.arcade(face, 0, L, 0.18, 5.2, { bay: 3.9, pier: 0.55, spring: 2.5, rise: 1.25, thick: 0.45, color: BRICK, trim: LIME, finish: 'brick', trimWidth: 0.2 });
      for (let i = 0; i * bay <= L + 0.1; i++) {
        const u = Math.min(L - 0.3, Math.max(0.3, i * bay));
        kit.box(face, u - 0.3, u + 0.3, 0, 5.2, 0, 0.16, BRICK, 'brick');
        kit.box(face, u - 0.36, u + 0.36, 2.35, 2.55, 0, 0.22, LIME);
        if (i % 2 === 0 && i * bay < L - 2) kit.pane(face, u + bay / 2 - 0.7, u + bay / 2 + 0.7, 0.2, 2.8, -1.94, 0x35543f, 'plaster');
      }
    }
    kit.box(face, 0, L, 5.2, 5.4, -0.3, 0.3, LIME);
    kit.box(face, 0, L, 5.4, 6.0, -0.35, 0, BRICK, 'brick');
    kit.box(face, 0, L, 6.0, 6.12, -0.4, 0.06, LIME);
  }
  // Booking hall
  const mid = town.length / 2;
  const hall = [kit.point(town, mid + 17, 0.35), kit.point(town, mid - 17, 0.35), kit.point(town, mid - 17, -15), kit.point(town, mid + 17, -15)];
  kit.slab(hall, 5.25, 10.4, CREAM, 'plaster', false);
  for (const face of LandmarkKit.facesOf(hall)) {
    ribbons(kit, face, { floors: [6.6], head: 2.1, bay: 3.4, pier: 1.5, frame: 0xf6efdc, depth: 0, panes: 2 });
    kit.box(face, 0, face.length, 9.2, 9.45, 0, 0.8, 0xf6efdc);
    kit.box(face, 0, face.length, 10.4, 11.0, -0.25, 0.15, CREAM);
    for (let u = 0; u <= face.length; u += 3.4) kit.box(face, Math.max(0, u - 0.2), Math.min(face.length, u + 0.2), 5.6, 10.4, 0, 0.16, 0xf6efdc);
  }
  kit.box(town, mid - 7, mid + 7, 3.9, 4.25, 0, 1.6, CREAM);
  kit.sign(town, mid - 9, mid + 9, 4.35, 6.2, 0.55, { title: 'যশোর জংশন', subtitle: 'JASHORE JUNCTION', background: '#f2c21b', color: '#17150f' });
  kit.sign(rails, rails.length / 2 + 30, rails.length / 2 + 42, 4.2, 5.7, 0.35, { title: 'যশোর জংশন', subtitle: 'JASHORE JUNCTION', background: '#f2c21b', color: '#17150f' });
}

/** Zilla School's grey hall: tall concrete fins and a black name board. */
function zillaSchool(kit: LandmarkKit): void {
  const GREY = 0xc9c7c0;
  const H = 10.2;
  kit.slab(kit.outline, 0, H, GREY, 'plaster', false);
  const front = kit.facing(0.99, 0.11);
  for (const face of kit.faces) {
    if (face === front) continue;
    const count = Math.max(1, Math.round(face.length / 2.7));
    const bay = face.length / count;
    if (face.length > 2) for (let i = 0; i < count; i++) {
      for (const y of [1.1, 4.6]) kit.pane(face, i * bay + 0.45, (i + 1) * bay - 0.45, y, y + 2.1, 0.04, GLASS);
    }
    for (let i = 0; i <= count; i++) {
      const u = Math.min(face.length - 0.16, Math.max(0.16, i * bay));
      kit.box(face, u - 0.16, u + 0.16, 0, H - 1.4, 0, 0.6, 0xb4b1a8);
    }
    kit.box(face, 0, face.length, 3.6, 4.1, 0, 0.45, 0xb4b1a8);
    kit.box(face, 0, face.length, H - 1.9, H + 0.4, -0.2, 0.7, GREY);
  }
  const L = front.length;
  kit.pane(front, 0.8, L - 0.8, 0.2, 3.2, 0.05, DARK);
  for (const u of [0.3, L / 2, L - 0.3]) kit.box(front, u - 0.22, u + 0.22, 0, 3.4, 0, 0.9, 0xb4b1a8);
  kit.box(front, 0, L, 3.3, 6.4, 0, 0.9, GREY);
  kit.box(front, 0, L, 6.4, 8.5, 0, 0.7, 0x17181a);
  kit.box(front, 0, L, 8.5, H + 0.9, -0.3, 0.9, GREY);
  kit.sign(front, 0.15, L - 0.15, 6.5, 8.4, 0.74, { title: 'যশোর জিলা স্কুল, যশোর', subtitle: 'স্থাপিত: ১৮৩৮', color: '#f5f5f0' });
}

/** Jashore Institute Public Library: a concrete grid full of windows and a white tiled porch. */
function library(kit: LandmarkKit): void {
  const ROSE = 0xc9b3a6;
  const PALE = 0xdcd6ca;
  const H = 8.6;
  const front = kit.facing(0.98, 0.2);
  kit.slab(kit.outline, 0, H, PALE, 'plaster', false);
  for (const face of kit.faces) {
    ribbons(kit, face, { floors: [0.9, 4.9], head: 2.2, bay: 4.4, pier: 0.42, frame: PALE, sill: 0.22, depth: 0.5, panes: 5 });
    for (const [y0, y1, d] of [[3.55, 4.05, 0.75], [7.6, 8.1, 0.95]]) kit.box(face, 0, face.length, y0, y1, 0, d, ROSE);
    kit.box(face, 0, face.length, H - 0.5, H + 0.75, -0.25, 0.3, PALE);
  }
  const m = front.length / 2;
  for (const side of [-1, 1]) kit.box(front, m + side * 2.6 - 0.4, m + side * 2.6 + 0.4, 0, 4.7, 0, 1.25, 0xf4f7f8);
  kit.box(front, m - 3, m + 3, 3.9, 4.75, 0, 1.25, 0xf4f7f8);
  kit.pane(front, m - 2.2, m + 2.2, 0, 3.9, 0.55, DARK);
  kit.sign(front, m - 6, m + 6, 7.55, 9.25, 1.0,
    { title: 'যশোর ইনস্টিটিউট পাবলিক লাইব্রেরি', subtitle: 'JESSORE INSTITUTE PUBLIC LIBRARY', background: '#1c62a8', color: '#ffffff' });
}

/** The older airport building with orange letters over wide arches, and the control tower. */
function airport(kit: LandmarkKit): void {
  const H = 8.2;
  const front = kit.facing(-0.93, 0.37);
  const L = front.length;
  kit.slab(kit.outline, 0, H, WHITE, 'plaster', false);
  for (const face of kit.faces) {
    if (face !== front) ribbons(kit, face, { floors: [0.9, 4.9], head: 2, bay: 4.2, pier: 0.7, frame: 0xf3f1ea, depth: 0.2 });
    kit.box(face, 0, face.length, H - 0.9, H + 0.3, -0.2, 0.9, WHITE);
  }
  kit.pane(front, 0.2, L - 0.2, 0, 3.4, 0.05, DARK);
  kit.pane(front, 0.2, L - 0.2, 5.2, 7.3, 0.05, GLASS);
  const bay = kit.arcade(front, 0, L, 2.6, 5.1, { bay: 4.6, pier: 0.2, spring: 2.62, rise: 0.75, thick: 0.25, color: 0xf6f4ee });
  for (let i = 0; i * bay <= L + 0.1; i++) {
    const u = Math.min(L - 0.3, Math.max(0.3, i * bay));
    kit.box(front, u - 0.28, u + 0.28, 0, H - 0.9, 0, 0.55, 0xf6f4ee);
  }
  kit.box(front, 0, L, 5.75, 5.82, 0.5, 0.56, 0x6b7175);
  kit.sign(front, L / 2 - 9, L / 2 + 9, 3.7, 5.5, 0.62, { title: 'যশোর বিমান বন্দর', color: '#e8641b' });
  // Control tower
  const base = kit.point(front, 4.5, -5);
  const yaw = Math.atan2(front.nx, front.nz);
  const shaft = rectangle(base, 6, 6, yaw);
  if (LandmarkKit.facesOf(shaft)[0].length > 0) kit.slab(shaft, H, 15.5, WHITE, 'plaster', false);
  for (const face of LandmarkKit.facesOf(shaft)) ribbons(kit, face, { floors: [9.4, 12.4], head: 1.3, bay: 3, pier: 1.3, frame: WHITE, depth: 0, panes: 2 });
  const deck = rectangle(base, 7.6, 7.6, yaw);
  kit.slab(deck, 15.5, 15.9, WHITE);
  for (const face of LandmarkKit.facesOf(deck)) {
    kit.box(face, 0, face.length, 16.75, 16.82, -0.1, -0.03, 0x555b60);
    for (let u = 0.1; u < face.length; u += 1.2) kit.box(face, u - 0.03, u + 0.03, 15.9, 16.8, -0.1, -0.04, 0x555b60);
  }
  const cab = rectangle(base, 5.4, 5.4, yaw);
  kit.walls(cab, 15.9, 18.7, 0x1f4a50, 'glass');
  for (const face of LandmarkKit.facesOf(cab)) for (const u of [0, 1.8, 3.6, 5.3]) kit.box(face, u, u + 0.1, 15.9, 18.7, 0, 0.08, WHITE);
  kit.slab(rectangle(base, 6.6, 6.6, yaw), 18.7, 19.2, WHITE);
  const mast = new THREE.CylinderGeometry(0.05, 0.07, 5, 5);
  kit.geometry(mast, new THREE.Matrix4().makeTranslation(base.x, 21.7, base.z), 0x9aa0a4);
}

/** The new glass terminal: raking white columns under one great sloping roof. */
function newTerminal(kit: LandmarkKit): void {
  const front = kit.facing(-0.93, 0.37);
  const L = front.length;
  const depth = kit.faces[(front.index + 1) % 4].length;
  kit.slab(kit.outline, 0, 0.35, 0xb7b9ba, 'plaster', false);
  const glass = inset(kit.outline, 2.2);
  const [a, b] = [1.5, L - 1.5];
  kit.slab(glass, 0.35, 8.2, 0x2f6f74, 'glass', false);
  for (const face of LandmarkKit.facesOf(glass)) {
    for (let u = 0; u <= face.length; u += 1.6) kit.box(face, Math.max(0, u - 0.05), Math.min(face.length, u + 0.05), 0.35, 8.2, 0, 0.1, 0xc5ced1);
    for (const y of [2.6, 5.2]) kit.box(face, 0, face.length, y, y + 0.12, 0, 0.1, 0xc5ced1);
  }
  for (let i = 0; i < 9; i++) {
    const u = a + (b - a) * i / 8;
    kit.box(front, u - 0.32, u + 0.32, 0.35, 9.6, -2.1, -0.9, 0xf4f5f3, 'plaster', 1.6);
  }
  // Roof: a thick wedge, high at the front
  const P = (u: number, y: number, d: number) => { const p = kit.point(front, u, d); return [p.x, y, p.z]; };
  const [u0, u1, d0, d1] = [-2, L + 2, -depth - 1.5, 2.6];
  const [low, high] = [8.2, 10.6];
  const T = 1.1;
  kit.quad([P(u0, high + T, d1), P(u1, high + T, d1), P(u1, low + T, d0), P(u0, low + T, d0)], 0xdfe3e4);
  kit.quad([P(u0, low, d0), P(u1, low, d0), P(u1, high + 0.5, d1), P(u0, high + 0.5, d1)], 0xc9cdce);
  kit.quad([P(u0, high + 0.5, d1), P(u1, high + 0.5, d1), P(u1, high + T, d1), P(u0, high + T, d1)], 0xf1f3f3);
  kit.quad([P(u1, low, d0), P(u0, low, d0), P(u0, low + T, d0), P(u1, low + T, d0)], 0xdfe3e4);
  kit.quad([P(u1, high + 0.5, d1), P(u1, low, d0), P(u1, low + T, d0), P(u1, high + T, d1)], 0xe9ecec);
  kit.quad([P(u0, low, d0), P(u0, high + 0.5, d1), P(u0, high + T, d1), P(u0, low + T, d0)], 0xe9ecec);
  // Walls between the glass box and the slope
  for (const face of LandmarkKit.facesOf(glass)) kit.pane(face, 0, face.length, 8.2, face.nx * front.nx + face.nz * front.nz > 0.5 ? 10.6 : 8.9, 0, 0x2f6f74, 'glass');
  kit.box(front, L / 2 - 5, L / 2 + 5, 3.4, 3.7, -2.2, 1.2, 0xe9ecec);
  kit.sign(front, L / 2 - 5, L / 2 + 5, 3.72, 5.0, 1.1, { title: 'যশোর বিমানবন্দর', subtitle: 'JASHORE AIRPORT', background: '#17456b', color: '#ffffff' });
}

/** MM College: two long open galleries in cream and terracotta. */
function mmCollege(kit: LandmarkKit): void {
  const CREAM = 0xf0dfb8;
  const CLAY = 0xd98458;
  const H = 7.8;
  const long = [...kit.faces].sort((a, b) => b.length - a.length).slice(0, 2);
  const back = inset(kit.outline, 2.3);
  kit.walls(back, 0, H, CREAM);
  kit.slab(kit.outline, 0, 0.45, 0xa58f78, 'plaster', false);
  kit.slab(kit.outline, 3.75, 4.05, CREAM);
  kit.slab(kit.outline, H - 0.2, H, 0xc9bda6);
  for (const face of kit.faces) {
    const L = face.length;
    if (!long.includes(face)) {
      kit.box(face, 0, L, 0, H, -2.3, 0, CREAM);
      ribbons(kit, face, { floors: [1.2, 4.9], head: 1.6, bay: 3.6, pier: 2, frame: 0xf8efd8, depth: 0, panes: 2 });
    } else {
      const count = Math.round(L / 3.5);
      for (let i = 0; i <= count; i++) {
        const u = Math.min(L - 0.18, Math.max(0.18, L * i / count));
        kit.box(face, u - 0.18, u + 0.18, 0.45, H - 0.9, -0.35, 0, CREAM);
      }
      for (let i = 0; i < count; i++) for (const y of [0.45, 4.05]) {
        const u = L * (i + 0.5) / count;
        kit.pane(face, u - 1.35, u - 0.35, y, y + 2.2, -2.25, 0x4a6a62, 'plaster');
        kit.pane(face, u + 0.2, u + 1.4, y + 0.9, y + 2.2, -2.25, GLASS);
      }
      // Railing upstairs
      for (const y of [4.95, 4.68, 4.4]) kit.box(face, 0, L, y, y + 0.05, -0.2, -0.14, 0x7c3f2c);
    }
    kit.box(face, 0, L, 3.35, 4.3, 0, 0.35, CLAY);
    kit.box(face, 0, L, H - 0.95, H + 0.75, -0.2, 0.5, CLAY);
  }
  for (const face of long) {
    const m = face.length / 2;
    kit.box(face, m - 9, m + 9, H - 0.6, H + 1.3, 0.3, 0.6, 0x5b2a33);
    kit.sign(face, m - 8.9, m + 8.9, H - 0.55, H + 1.25, 0.63,
      { title: 'সরকারি মাইকেল মধুসূদন মহাবিদ্যালয়, যশোর', subtitle: 'GOVT. MICHAEL MADHUSUDAN COLLEGE', color: '#fff3dc' });
  }
}

/** Zabeer Hotel: a white tower with a blue glass edge and a great round window, the tallest thing in town. */
function zabeer(kit: LandmarkKit): void {
  const PANEL = 0xe4ece8;
  const BLUE = 0x2b6d8c;
  const H = 62;
  const fronts = [kit.facing(0.22, -0.98), kit.facing(-0.97, -0.22)];
  kit.slab(kit.outline, 0, H, PANEL, 'plaster', false);
  for (const face of kit.faces) {
    const L = face.length;
    if (!fronts.includes(face)) {
      ribbons(kit, face, { floors: Array.from({ length: 16 }, (_, i) => 11.5 + i * 3.05), head: 1.3, bay: 5, pier: 2.8, frame: 0xf5f8f6, depth: 0, panes: 2 });
      continue;
    }
    // The two street fronts meet at one corner; the glass strip runs up beside it
    const cornerRight = Math.hypot(...(() => {
      const other = fronts[0] === face ? fronts[1] : fronts[0];
      const end = kit.point(face, L, 0);
      const [p, q] = [kit.point(other, 0, 0), kit.point(other, other.length, 0)];
      const near = Math.hypot(end.x - p.x, end.z - p.z) < Math.hypot(end.x - q.x, end.z - q.z) ? p : q;
      return [end.x - near.x, end.z - near.z] as [number, number];
    })()) < 1;
    const U = (fromCorner: number) => (cornerRight ? L - fromCorner : fromCorner);
    const span = (p: number, q: number): [number, number] => (cornerRight ? [L - q, L - p] : [p, q]);
    kit.box(face, ...span(0, 1.4), 9, H + 6, -1.6, 0.5, 0xf2f6f4);
    kit.pane(face, ...span(1.4, 9.4), 9, H - 1, 0.06, BLUE);
    for (let y = 9; y < H - 1; y += 3.05) kit.box(face, ...span(1.4, 9.4), y, y + 0.16, 0, 0.16, 0x9fc0cb);
    for (let p = 3; p < 9.4; p += 1.6) kit.box(face, U(p) - 0.05, U(p) + 0.05, 9, H - 1, 0, 0.16, 0x9fc0cb);
    kit.box(face, ...span(9.4, 10.2), 9, H + 2, 0, 0.45, 0xf2f6f4);
    for (let i = 0; i < 16; i++) {
      const y = 10.6 + i * 3.05;
      kit.pane(face, ...span(10.6, L - 0.6), y, y + 1.55, 0.05, 0x2d4c5c);
      kit.box(face, ...span(10.2, L), y - 0.35, y - 0.1, 0, 0.35, 0xf5f8f6);
      for (let p = 12.2; p < L - 0.8; p += 2.2) kit.box(face, U(p) - 0.16, U(p) + 0.16, y, y + 1.55, 0, 0.3, PANEL);
    }
    const disc = (r: number) => { const s = new THREE.Shape(); s.absarc(U(9.8), 40, r, 0, Math.PI * 2, false); return s; };
    kit.plate(face, disc(3.7), 0.4, 0.6, 0xf5f8f6);
    kit.plate(face, disc(3.1), 0.64, 0.64, BLUE, 'glass');
    kit.box(face, U(9.8) - 0.16, U(9.8) + 0.16, 36.9, 43.1, 0.6, 0.75, 0xf5f8f6);
    kit.box(face, U(9.8) - 3.1, U(9.8) + 3.1, 39.84, 40.16, 0.6, 0.75, 0xf5f8f6);
    // Lobby and restaurant floors
    kit.pane(face, 0.3, L - 0.3, 0.1, 8.2, 0.08, 0x24404a);
    for (let u = 0.4; u <= L; u += (L - 0.8) / 6) kit.box(face, u - 0.3, u + 0.3, 0, 8.4, 0, 0.55, 0xf2f6f4);
    kit.box(face, 0, L, 8.2, 9.1, 0, 0.8, 0xf2f6f4);
    kit.box(face, 0, L, 3.7, 4.3, 0, 0.8, 0xc7a04a);
    const [s0, s1] = span(10.6, L - 0.5);
    kit.sign(face, s0, s1, 59.4, 61.8, 0.12, { title: 'ZABEER HOTEL', subtitle: 'INTERNATIONAL', color: '#1d4f63' });
    kit.sign(face, L / 2 - 5, L / 2 + 5, 4.6, 6.0, 0.6, { title: 'জাবির হোটেল ইন্টারন্যাশনাল', background: '#173c4a', color: '#f7e2a5' });
  }
  for (const face of kit.faces) kit.box(face, 0, face.length, H, H + 1.3, -0.25, 0.2, PANEL);
  const middle = { x: kit.outline.reduce((s, p) => s + p.x, 0) / kit.outline.length, z: kit.outline.reduce((s, p) => s + p.z, 0) / kit.outline.length };
  kit.slab(rectangle(middle, 9, 7, 0.22), H, H + 5, 0x8a6a4e, 'plaster', false);
}

/** The 250-bed General Hospital: grey wards and the porch carrying its name. */
function hospital(kit: LandmarkKit): void {
  const GREY = 0xc3c9ca;
  const POST = 0xe0d3a8;
  const H = 10.8;
  const front = kit.facing(0.96, 0.29);
  const L = front.length;
  const depth = 5;
  const body: Point2D[] = kit.outline.flatMap((p, i) => i === front.index
    ? [p, kit.point(front, L - 2, 0), kit.point(front, L - 2, -depth), kit.point(front, 2, -depth), kit.point(front, 2, 0)] : [p]);
  kit.slab(body, 0, H, GREY, 'plaster', false);
  for (const face of LandmarkKit.facesOf(body)) {
    if (face.length < 3) continue;
    ribbons(kit, face, { floors: [1, 4.4, 7.8], head: 1.7, bay: 3.7, pier: 0.8, frame: 0xdfe5e6, sill: 0.3, depth: 0.18 });
    for (const y of [2.9, 6.3, 9.7]) kit.box(face, 0, face.length, y, y + 0.16, 0, 0.75, 0x9fb4ba);
    kit.box(face, 0, face.length, H - 0.2, H + 0.8, -0.25, 0.2, GREY);
  }
  // Two-storey porch in front of the recess
  kit.slab([kit.point(front, L - 2, 0), kit.point(front, 2, 0), kit.point(front, 2, -depth), kit.point(front, L - 2, -depth)], 4.0, 4.5, POST);
  kit.slab([kit.point(front, L - 2, 0), kit.point(front, 2, 0), kit.point(front, 2, -depth), kit.point(front, L - 2, -depth)], 7.6, 7.9, POST);
  for (let i = 0; i <= 5; i++) {
    const u = 2.4 + (L - 4.8) * i / 5;
    kit.box(front, u - 0.35, u + 0.35, 0, 7.7, -0.7, 0.1, POST);
  }
  for (const y of [4.95, 5.35, 7.0]) kit.box(front, 2, L - 2, y, y + 0.06, -0.3, -0.22, 0x3b6ea5);
  for (let u = 2.4; u < L - 2; u += 0.45) kit.box(front, u - 0.02, u + 0.02, 4.5, 7.0, -0.28, -0.24, 0x55616a);
  kit.box(front, 1.6, L - 1.6, 7.6, 9.4, -0.6, 0.35, POST);
  kit.sign(front, 2, L - 2, 7.75, 9.3, 0.38, { title: '২৫০ শয্যা বিশিষ্ট জেনারেল হাসপাতাল, যশোর', color: '#2a2d2c' });
  kit.sign(front, L / 2 - 4.5, L / 2 + 4.5, 3.15, 4.0, 0.12, { title: 'জরুরি বিভাগ  EMERGENCY', background: '#1d4fa0', color: '#ffffff' });
}

/** The Education Board: perforated screens over an open ground floor, under a leaning blue band. */
function educationBoard(kit: LandmarkKit): void {
  const PALE = 0xb9c6cc;
  const H = 12;
  const back = inset(kit.outline, 3.2);
  kit.walls(back, 0, 3.8, 0x5d6a70);
  kit.slab(kit.outline, 0, 0.3, 0x9b9a94, 'plaster', false);
  kit.slab(kit.outline, 3.6, H, PALE);
  for (const face of kit.faces) {
    const L = face.length;
    const count = Math.max(1, Math.round(L / 6.2));
    const bay = L / count;
    for (let i = 0; i <= count; i++) {
      const u = Math.min(L - 0.3, Math.max(0.3, i * bay));
      kit.box(face, u - 0.3, u + 0.3, 0.3, 3.6, -0.7, 0, 0xc9cfd0);
      kit.box(face, u - 0.14, u + 0.14, 3.6, 10, 0, 0.3, 0xd6dee1);
    }
    for (let i = 0; i < count; i++) {
      if (i % 2 === 0) kit.pane(face, i * bay + 1, (i + 1) * bay - 1, 0.5, 3.2, -3.15, GLASS);
      for (const y of [4.7, 7.7]) {
        kit.box(face, i * bay + 0.4, (i + 1) * bay - 0.4, y - 0.15, y + 1.45, 0, 0.1, 0xd9e0e2);
        const across = 11;
        const width = (bay - 1.1) / across;
        for (let k = 0; k < across; k++) for (let r = 0; r < 3; r++) {
          const u = i * bay + 0.55 + k * width;
          kit.pane(face, u + width * 0.2, u + width * 0.8, y + r * 0.45, y + r * 0.45 + 0.3, 0.12, 0x37434a, 'plaster');
        }
      }
    }
    kit.box(face, 0, L, 3.5, 3.95, 0, 0.55, 0x9fb0b7);
    kit.box(face, 0, L, 10, 12.4, -0.3, 0.25, 0x1c86c4, 'plaster', 0.5);
  }
  for (const face of [kit.facing(1, 0), kit.facing(0, -1)]) {
    const m = face.length / 2;
    kit.sign(face, m - 19, m + 19, 10.2, 12.3, 0.32, { title: 'মাধ্যমিক ও উচ্চ মাধ্যমিক শিক্ষা বোর্ড, যশোর', subtitle: 'স্থাপিত: ১৯৬৩ খ্রিস্টাব্দ', color: '#ffffff' }, 0.44);
  }
}

export const LANDMARKS: Record<string, Landmark> = {
  'way/573456820': { height: 12.4, roof: 11.6, far: 0x9c4a42, build: collectorate },
  'way/268854344': { height: 17.6, roof: 15.25, far: 0xa8705a, build: monihar },
  'relation/8158971#0': { height: 6, roof: 5.3, far: 0xa06250, build: station },
  'way/573402549': { height: 10.6, roof: 10.25, far: 0xc4c2bb, build: zillaSchool },
  'way/270534184': { height: 9.3, roof: 8.65, far: 0xcfc4b9, build: library },
  'way/238183604': { height: 8.5, roof: 8.25, far: 0xe3dfd4, build: airport },
  'way/558202510': { height: 8.5, roof: 7.85, far: 0xe2ba8c, build: mmCollege },
  'way/1015038283': { height: 63, roof: 62.05, far: 0xc3d6d8, build: zabeer },
  'way/1015088030': { height: 11.6, roof: 10.85, far: 0xb7bec0, build: hospital },
  ...MUJIB_ROAD,
  ...DARATANA,
  ...JAIL_ROAD,
  ...JAIL_ROAD_EAST,
  ...PALBARI_ROAD,
  ...ARABPUR_ROAD,
  ...AIRPORT_ROAD,
  ...BYPASS_ROAD, ...CHANCHRA_ROAD,
  'relation/19956261#0': { height: 12.4, roof: 12.05, far: 0xa9bcc6, build: educationBoard },
};

/** Not on the map yet: stands beside the old airport building, as in photographs of the forecourt. */
export const NEW_TERMINAL = {
  id: 'landmark/new-terminal', beside: 'way/238183604',
  landmark: { height: 11, far: 0x9fbcc0, build: newTerminal } as Landmark,
  outline(old: readonly Point2D[]): Point2D[] {
    const kit = LandmarkKit.facesOf(old);
    const front = kit.reduce((best, f) => (f.nx * -0.93 + f.nz * 0.37) * f.length > (best.nx * -0.93 + best.nz * 0.37) * best.length ? f : best);
    const at = (u: number, d: number): Point2D => ({ x: front.ox + front.ux * u + front.nx * d, z: front.oz + front.uz * u + front.nz * d });
    const [u0, u1] = [front.length + 16, front.length + 62];
    return [at(u1, 0), at(u0, 0), at(u0, -24), at(u1, -24)];
  },
};

interface LandmarkItem { near: THREE.Mesh[]; far: THREE.Mesh; x: number; z: number; radius: number }

/** Landmarks up to this radius are drawn together with others in the same square of the map. */
const SMALL = 32;
const CELL = 60;

function joinMeshes(meshes: THREE.Mesh[]): THREE.Mesh {
  const [first] = meshes;
  if (meshes.length === 1) return first;
  const mesh = new THREE.Mesh(mergeGeometries(meshes.map(({ geometry }) => geometry)), first.material);
  mesh.name = first.name;
  mesh.castShadow = first.castShadow;
  mesh.receiveShadow = first.receiveShadow;
  for (const { geometry } of meshes) geometry.dispose();
  return mesh;
}

export class LandmarkLayer {
  readonly group = new THREE.Group();
  private readonly atlas = new SignAtlas();
  private readonly night = { value: 0 };
  private readonly materials = landmarkMaterials(this.night);
  private items: LandmarkItem[] = [];
  private joined = true;

  constructor() {
    this.group.name = 'Jashore landmarks';
  }

  add(landmark: Landmark, outline: readonly Point2D[]): void {
    const kit = new LandmarkKit(outline, this.atlas);
    landmark.build(kit);
    // Weathered concrete on top, not fresh paint
    if (landmark.roof) kit.slab(outline, landmark.roof, landmark.roof, ROOF, 'plaster', false);
    const near = kit.build(this.materials);
    const block = new LandmarkKit(outline, this.atlas);
    block.slab(outline, 0, landmark.height, landmark.far, 'plaster', false);
    const [far] = block.build(this.materials);
    far.castShadow = false;
    const box = new THREE.Box3().setFromObject(far);
    const center = box.getCenter(new THREE.Vector3());
    this.items.push({ near, far, x: center.x, z: center.z, radius: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2 });
    this.joined = false;
  }

  /** Neighbours share their meshes: a street of small houses would otherwise cost hundreds of draw calls. */
  private joinNeighbours(): void {
    this.joined = true;
    const cells = new Map<string, LandmarkItem[]>();
    const kept: LandmarkItem[] = [];
    for (const item of this.items) {
      if (item.radius > SMALL) { kept.push(item); continue; }
      const key = `${Math.floor(item.x / CELL)},${Math.floor(item.z / CELL)}`;
      cells.set(key, [...cells.get(key) ?? [], item]);
    }
    for (const cell of cells.values()) {
      if (cell.length === 1) { kept.push(cell[0]); continue; }
      const finishes = new Map<string, THREE.Mesh[]>();
      for (const mesh of cell.flatMap((item) => item.near)) finishes.set(mesh.name, [...finishes.get(mesh.name) ?? [], mesh]);
      const near = [...finishes.values()].map(joinMeshes);
      const far = joinMeshes(cell.map((item) => item.far));
      const [west, east] = [Math.min(...cell.map((i) => i.x - i.radius)), Math.max(...cell.map((i) => i.x + i.radius))];
      const [north, south] = [Math.min(...cell.map((i) => i.z - i.radius)), Math.max(...cell.map((i) => i.z + i.radius))];
      kept.push({ near, far, x: (west + east) / 2, z: (north + south) / 2, radius: Math.hypot(east - west, south - north) / 2 });
    }
    this.items = kept;
  }

  updateVisibility(x: number, z: number, quality: GraphicsQuality): void {
    const [detail, reach] = quality === 'high' ? [420, 1500] : quality === 'medium' ? [300, 1300] : [190, 700];
    if (!this.joined) this.joinNeighbours();
    this.group.clear();
    for (const item of this.items) {
      const away = Math.hypot(item.x - x, item.z - z) - item.radius;
      if (away > reach) continue;
      if (away > detail) {
        this.group.add(item.far);
        continue;
      }
      for (const mesh of item.near) {
        mesh.castShadow = quality !== 'low' && away < (quality === 'high' ? 105 : 50) && mesh.name !== 'landmark glass' && mesh.name !== 'landmark lettering';
        this.group.add(mesh);
      }
    }
  }

  setNightMode(isNight: boolean): void {
    this.night.value = isNight ? 1 : 0;
    this.atlas.material.emissiveIntensity = isNight ? 0.85 : 0.06;
  }
}
