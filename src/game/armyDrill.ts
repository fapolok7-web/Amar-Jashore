import * as THREE from 'three';
import type { BuildingSpatialGrid } from '../world/buildings';
import { pointInPolygon } from '../world/geometry';
import { StreetInstances, restrictInstances } from '../world/instances';
import type { ObstacleIndex } from '../world/obstacles';
import type { Point2D } from '../world/projection';
import type { RoadSpatialGrid, TrafficRoad } from '../world/roads';
import type { WaterIndex } from '../world/waterIndex';
import { ARMY_KINDS, armyModel, armyPartsMaterial, camoMaterial } from './armyVehicles';
import { rifleGeometry } from './cantonment';
import { Crowd } from './people';

const AIRPORT = { x: -5550, z: -785 };

/** Whether a road's points are listed in the direction of the airport. */
export function towardsAirport(road: TrafficRoad): boolean {
  const away = (p: Point2D) => Math.hypot(p.x - AIRPORT.x, p.z - AIRPORT.z);
  return away(road.points.at(-1)!) < away(road.points[0]);
}

/** What goes on at a ground, in the order they line the road. */
const EXERCISES = ['parade', 'range', 'fitness', 'run', 'assault', 'parade', 'convoy'] as const;
type Exercise = (typeof EXERCISES)[number];

interface Ground { x: number; z: number; yaw: number; length: number; depth: number; exercise: Exercise; outline: Point2D[]; first: number }

/** Where one soldier is and what the body does, in the ground's own metres: +x along the road, +z away from it. */
interface Pose { x: number; z: number; yaw: number; y: number; phase: number; stride: number; stoop: number; pitch: number; rifle: 'none' | 'shoulder' | 'port' | 'aim' }

const MEN: Record<Exercise, number> = { parade: 29, range: 11, fitness: 21, run: 19, assault: 12, convoy: 14 };
const FIGURES = 96;
const RANGE = 175;
const SPACING = 92;
const TAU = Math.PI * 2;

/** Distance along a rounded rectangle, walked clockwise, to a place and heading on it. */
function lap(distance: number, halfX: number, halfZ: number, radius: number, out: { x: number; z: number; yaw: number }): void {
  const sides = [(halfX - radius) * 2, (halfZ - radius) * 2];
  const bend = (radius * Math.PI) / 2;
  const total = (sides[0] + sides[1] + bend * 2) * 2;
  let at = ((distance % total) + total) % total;
  for (let i = 0; i < 4; i++) {
    const [long, half, across] = i % 2 ? [sides[1], halfZ, halfX] : [sides[0], halfX, halfZ];
    const straight = at <= long;
    const turn = straight ? 0 : (at - long) / radius;
    if (at <= long + bend) {
      // First side runs along +x on the far edge from the road, then each side turns right
      const u = straight ? at - half + radius : half - radius + Math.sin(turn) * radius;
      const v = straight ? across : across - radius + Math.cos(turn) * radius;
      const quarter = (i * Math.PI) / 2;
      const cos = Math.round(Math.cos(quarter));
      const sin = Math.round(Math.sin(quarter));
      out.x = u * cos + v * sin;
      out.z = v * cos - u * sin;
      out.yaw = -Math.PI / 2 + quarter + turn;
      return;
    }
    at -= long + bend;
  }
}

const spot = { x: 0, z: 0, yaw: 0 };

/** The pose of man `i` of `men` on a ground at a moment. Everyone drills on the beat, so all of it follows from the time. */
function pose(ground: Ground, i: number, time: number, p: Pose): void {
  p.y = p.phase = p.stride = p.stoop = p.pitch = p.x = p.z = p.yaw = 0;
  p.rifle = 'none';
  const hx = ground.length / 2;
  const hz = ground.depth / 2;
  switch (ground.exercise) {
    case 'parade': {
      const men = MEN.parade - 2;
      if (i === men) { // the officer taking the salute on the dais, facing the square
        p.x = 0; p.z = -hz + 4; p.y = 0.62; p.yaw = Math.PI; p.stoop = -2.3 * Math.max(0, Math.sin(time * 0.35));
        return;
      }
      const pace = time * 1.35 + ground.x;
      const leader = i === men + 1;
      const file = leader ? 1 : i % 3;
      const row = leader ? -2.2 : Math.floor(i / 3);
      lap(pace - row * 1.35, hx - 6, hz - 7.5, 5, spot);
      const across = (file - 1) * 1.15;
      p.x = spot.x + Math.cos(spot.yaw) * across;
      p.z = spot.z - Math.sin(spot.yaw) * across;
      p.yaw = spot.yaw;
      p.phase = pace * 5;
      p.stride = 0.62;
      p.rifle = leader ? 'none' : 'shoulder';
      return;
    }
    case 'run': {
      const pace = time * 2.9 + ground.z;
      const leader = i === MEN.run - 1;
      lap(pace - (leader ? -2.4 : Math.floor(i / 2) * 1.7), hx - 4, hz - 4, 6, spot);
      const across = leader ? 0 : (i % 2 - 0.5) * 1.3;
      p.x = spot.x + Math.cos(spot.yaw) * across;
      p.z = spot.z - Math.sin(spot.yaw) * across;
      p.yaw = spot.yaw;
      p.phase = pace * 3.1 + (i % 3) * 0.25;
      p.stride = 0.85;
      p.stoop = 0.12;
      if (!leader) p.rifle = 'port';
      return;
    }
    case 'fitness': {
      if (i === MEN.fitness - 1) { // the instructor walks up and down in front of the class
        const t = Math.sin(time * 0.16);
        p.x = t * 12; p.z = -hz + 4.5; p.yaw = Math.cos(time * 0.16) > 0 ? -Math.PI / 2 : Math.PI / 2;
        p.phase = t * 60; p.stride = 0.4;
        return;
      }
      p.x = (i % 5 - 2) * 4.2;
      p.z = -hz + 10 + Math.floor(i / 5) * 4.4;
      const down = 0.5 - 0.5 * Math.cos(time * 3.4);
      if (Math.floor(i / 5) % 2 === Math.floor(time / 14) % 2) { // press-ups, hands on the ground under the shoulders
        p.pitch = 1.17 + down * 0.2;
        p.stoop = -(p.pitch + down * 0.6);
        p.y = 0.05;
      } else { // jumping with the arms thrown up
        p.stoop = -0.1 - (1 - down) * 2.8;
        p.y = Math.max(0, Math.sin(time * 3.4)) * 0.13;
        p.stride = 0.16;
      }
      return;
    }
    case 'range': {
      const last = i === MEN.range - 1;
      p.x = last ? 1.6 + Math.sin(time * 0.12) * 11 : (i - 4.5) * 3.4;
      p.z = -hz + (last ? 4 : 8);
      p.yaw = last ? (Math.cos(time * 0.12) > 0 ? -Math.PI / 2 : Math.PI / 2) : Math.PI;
      if (last) { p.stride = 0.36; p.phase = p.x * 5; return; }
      p.rifle = 'aim';
      if (i % 2) { p.pitch = 1.5; p.y = 0.16; p.stoop = -2.7; } else p.stoop = -1.45;
      return;
    }
    case 'assault': {
      // Bounds forward down a lane in short rushes: sprint, dive, crawl under the wire, up again
      const lane = i % 4;
      const course = ground.length - 8;
      const t = ((time * 0.045 + i / MEN.assault + lane * 0.04) % 1 + 1) % 1;
      p.x = -course / 2 + t * course;
      p.z = -hz + 8 + lane * 5;
      p.yaw = -Math.PI / 2;
      p.phase = p.x * 3.2;
      if (t > 0.42 && t < 0.68) { p.pitch = 1.47; p.y = 0.14; p.stoop = -2.6 + Math.sin(p.phase * 1.5) * 0.25; p.stride = 0.25; } else {
        p.stride = 0.75;
        p.stoop = 0.34;
        p.rifle = 'port';
      }
      return;
    }
    case 'convoy': {
      if (i < 12) { // a section lined up for the briefing
        p.x = -hx + 9 + (i % 6) * 1.3; p.z = -hz + 9 + Math.floor(i / 6) * 1.6; p.yaw = 0; p.rifle = 'port';
      } else {
        p.x = -hx + (i === 12 ? 12.2 : 14); p.z = -hz + 5.5; p.yaw = Math.PI + Math.sin(time * 0.5 + i) * 0.4;
        p.stoop = -0.6 - 0.5 * Math.sin(time * 1.1 + i * 2);
      }
    }
  }
}

function signTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#23351f';
  c.fillRect(0, 0, 512, 192);
  c.strokeStyle = '#e8d9a0';
  c.lineWidth = 7;
  c.strokeRect(10, 10, 492, 172);
  c.textAlign = 'center';
  c.fillStyle = '#f6ecc6';
  c.font = '700 54px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  c.fillText('যশোর সেনানিবাস', 256, 78);
  c.font = '600 32px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  c.fillText('প্রশিক্ষণ মাঠ', 256, 122);
  c.font = '600 24px sans-serif';
  c.fillText('ARMY TRAINING AREA', 256, 160);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Trodden earth that breaks up into grass at its edges. */
function earthTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#a08c66';
  c.fillRect(0, 0, 256, 256);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = ['rgba(120,102,70,.35)', 'rgba(186,168,128,.3)', 'rgba(108,116,62,.32)', 'rgba(146,128,92,.35)'][i % 4];
    c.beginPath();
    c.ellipse(random() * 256, random() * 256, 2 + random() * 9, 1 + random() * 4, random() * 3, 0, TAU);
    c.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 3);
  texture.anisotropy = 4;
  return texture;
}

/** Training grounds of the cantonment along the right-hand side of the road to the airport, with troops at drill. */
export class ArmyDrill {
  readonly group = new THREE.Group();
  readonly outlines: Point2D[][];
  private readonly grounds: Ground[] = [];
  private readonly props: THREE.Group;
  private readonly crowd = new Crowd(FIGURES);
  private readonly rifles: THREE.InstancedMesh;
  /** Figures not in use, and the figure each man has borrowed (-1 for none). */
  private readonly spare: number[];
  private readonly figures: Int16Array;
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(
    roads: TrafficRoad[], grid: RoadSpatialGrid, buildings: BuildingSpatialGrid, water: WaterIndex,
    reserved: readonly Point2D[][], obstacles: ObstacleIndex,
  ) {
    this.group.name = 'Army drill';
    let men = 0;
    const world = (x: number, z: number, yaw: number, u: number, v: number): Point2D => ({
      x: x + Math.cos(yaw) * u + Math.sin(yaw) * v, z: z - Math.sin(yaw) * u + Math.cos(yaw) * v,
    });
    const free = (x: number, z: number, yaw: number, length: number, depth: number) => {
      for (let u = 0; u <= 10; u++) for (let v = 0; v <= 7; v++) {
        const p = world(x, z, yaw, (u / 10 - 0.5) * (length + 2), (v / 7 - 0.5) * (depth + 2));
        if (grid.blocksPlacement(p, 1) || buildings.blocksPlacement(p, 2) || water.contains(p.x, p.z, 2) ||
            reserved.some((area) => pointInPolygon(p, area)) || this.grounds.some((g) => pointInPolygon(p, g.outline)) ||
            obstacles.query(p, 4).some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 2 + Math.max(o.radius, o.halfW, o.halfD))) return false;
      }
      return true;
    };
    for (const road of roads) {
      const side = towardsAirport(road) ? 1 : -1; // the right-hand side on the way to the airport
      let wait = 24;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1];
        const b = road.points[i];
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        if (span < 0.5) continue;
        const nx = (-(b.z - a.z) / span) * side;
        const nz = ((b.x - a.x) / span) * side;
        const yaw = Math.atan2(nx, nz); // +z of the ground points away from the road
        for (let at = 0; at < span; at += 6) {
          wait -= 6;
          if (wait > 0) continue;
          for (const [length, depth] of [[60, 38], [46, 32]]) {
            const out = road.width / 2 + 7 + depth / 2;
            const x = a.x + ((b.x - a.x) * at) / span + nx * out;
            const z = a.z + ((b.z - a.z) * at) / span + nz * out;
            if (!free(x, z, yaw, length, depth)) continue;
            const exercise = EXERCISES[this.grounds.length % EXERCISES.length];
            this.grounds.push({
              x, z, yaw, length, depth, exercise, first: men,
              outline: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => world(x, z, yaw, (u * length) / 2, (v * depth) / 2)),
            });
            men += MEN[exercise];
            wait = SPACING;
            break;
          }
        }
      }
    }
    this.outlines = this.grounds.map((ground) => ground.outline);
    this.figures = new Int16Array(men).fill(-1);
    this.props = this.furnish(obstacles, world);
    this.spare = Array.from({ length: FIGURES }, (_, i) =>
      this.crowd.add({ shirt: [0x4d5c34, 0x55613b, 0x465430][i % 3], pants: 0x3c4a2a, skin: [0x7a4f36, 0x8d5f40, 0x6b432e][i % 3], helmet: true, uniform: true }));
    this.rifles = new THREE.InstancedMesh(rifleGeometry(), new THREE.MeshLambertMaterial({ color: 0x1c1b19 }), FIGURES);
    this.rifles.frustumCulled = false;
    this.rifles.count = 0;
    this.group.add(this.props, this.crowd.mesh, this.rifles);
  }

  contains(x: number, z: number): boolean {
    return this.grounds.some((g) => (g.x - x) ** 2 + (g.z - z) ** 2 < 1700 && pointInPolygon({ x, z }, g.outline));
  }

  private furnish(obstacles: ObstacleIndex, world: (x: number, z: number, yaw: number, u: number, v: number) => Point2D): THREE.Group {
    const parts = new StreetInstances(obstacles, /solid/);
    const cube = new THREE.BoxGeometry(1, 1, 1);
    const post = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    const bag = new THREE.CapsuleGeometry(0.5, 1, 3, 8).rotateZ(Math.PI / 2).scale(0.5, 1, 1);
    const tyre = new THREE.TorusGeometry(0.4, 0.13, 6, 14).rotateX(Math.PI / 2);
    const tent = new THREE.CylinderGeometry(1, 1, 1, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.5, 0);
    const disc = new THREE.CircleGeometry(0.5, 20);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const paint = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const both = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const earth = new THREE.MeshLambertMaterial({ map: earthTexture() });
    const lettering = new THREE.MeshLambertMaterial({ map: signTexture() });
    const board = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI); // reads from the road
    for (const ground of this.grounds) {
      const hx = ground.length / 2;
      const hz = ground.depth / 2;
      const put = (key: string, shape: THREE.BufferGeometry, material: THREE.Material, u: number, y: number, v: number,
        w: number, h: number, d: number, color?: number, yaw = 0, pitch = 0, roll = 0) => {
        const p = world(ground.x, ground.z, ground.yaw, u, v);
        parts.add(key, shape, material, p.x, y, p.z, w, h, d, ground.yaw + yaw, color, pitch, roll);
      };
      put('drill earth', flat, earth, 0, 0.045, 0, ground.length, 1, ground.depth);
      // Whitewashed kerb stones, red every other one
      for (let u = -hx; u <= hx; u += 2.5) for (const v of [-hz, hz]) put('kerb stone', cube, paint, u, 0.13, v, 0.55, 0.26, 0.26, Math.round((u + hx) / 2.5) % 2 ? 0xb23a30 : 0xe9e6db);
      for (let v = -hz + 2.5; v < hz; v += 2.5) for (const u of [-hx, hx]) put('kerb stone', cube, paint, u, 0.13, v, 0.26, 0.26, 0.55, Math.round((v + hz) / 2.5) % 2 ? 0xb23a30 : 0xe9e6db);
      // Name board at the roadside corner
      for (const s of [-1, 1]) put('solid board post', post, paint, hx - 4 + s * 1.5, 0.95, -hz + 0.6, 0.1, 1.9, 0.1, 0x3a4630);
      put('board back', cube, paint, hx - 4, 1.65, -hz + 0.6, 3.3, 1.24, 0.06, 0x2b3b26);
      put('board', board, lettering, hx - 4, 1.65, -hz + 0.56, 3.2, 1.2, 1);

      const vehicle = (kind: (typeof ARMY_KINDS)[number], u: number, v: number) => {
        const model = armyModel(kind);
        const p = world(ground.x, ground.z, ground.yaw, u, v);
        parts.add(`${kind} at drill`, model.camo, camoMaterial, p.x, 0.05, p.z, 1, 1, 1, ground.yaw);
        parts.add(`${kind} at drill trim`, model.parts, armyPartsMaterial, p.x, 0.05, p.z, 1, 1, 1, ground.yaw);
        obstacles.addBox(p.x, p.z, kind === 'army_jeep' ? 1.8 : 2.4, kind === 'army_jeep' ? 4 : 6.8, ground.yaw, 2);
      };
      const wall = (u: number, v: number, count: number, layers: number) => {
        for (let layer = 0; layer < layers; layer++) for (let k = 0; k < count - (layer % 2); k++) {
          put('sandbags', bag, paint, u + (k - (count - 1) / 2) * 0.62 + (layer % 2) * 0.31, 0.16 + layer * 0.2, v, 0.76, 0.27, 0.46, layer % 2 ? 0xa3926a : 0xb3a179);
        }
      };
      switch (ground.exercise) {
        case 'parade': {
          // Dais with a red carpet, and the national flag behind it
          put('solid dais', cube, paint, 0, 0.3, -hz + 4, 3.4, 0.6, 2.4, 0xdcd8cc);
          put('dais carpet', cube, paint, 0, 0.61, -hz + 4, 2.6, 0.02, 2.4, 0xa22a26);
          put('dais step', cube, paint, 0, 0.15, -hz + 2.4, 1.6, 0.3, 0.8, 0xdcd8cc);
          put('solid flag pole', post, paint, -3.6, 4.6, -hz + 4, 0.09, 9.2, 0.09, 0xe8e8e4);
          put('flag', cube, paint, -2.35, 8.3, -hz + 4, 2.4, 1.44, 0.02, 0x0b6b4c);
          for (const s of [1, -1]) put('flag disc', disc, both, -2.45, 8.3, -hz + 4 + s * 0.02, 0.96, 0.96, 1, 0xd2202f, s < 0 ? Math.PI : 0);
          for (const [u, v, w, d] of [[0, hz - 7.5, ground.length - 24, 0.12], [0, -hz + 9.8, ground.length - 24, 0.12]]) put('chalk', flat, paint, u, 0.06, v, w, 1, d, 0xf0eee4);
          break;
        }
        case 'range':
          for (let k = 0; k < 10; k += 2) wall((k - 4.5) * 3.4, -hz + 9.2, 3, 4);
          for (let k = 0; k < 10; k++) {
            const u = (k - 4.5) * 3.4;
            put('target', cube, paint, u, 0.95, hz - 3.2, 0.5, 0.9, 0.05, 0xe7dfc6);
            put('target head', cube, paint, u, 1.52, hz - 3.2, 0.26, 0.28, 0.05, 0xe7dfc6);
            put('target ring', disc, both, u, 1.0, hz - 3.24, 0.32, 0.32, 1, 0x20201e, Math.PI);
            put('target post', post, paint, u, 0.3, hz - 3.2, 0.06, 0.6, 0.06, 0x6d5637);
          }
          put('solid butt', bag, paint, 0, 0.5, hz - 1.2, ground.length * 0.42, 2.9, 1.7, 0x77693f);
          for (const s of [-1, 1]) {
            put('range flag pole', post, paint, s * (hx - 1.5), 1.7, -hz + 7, 0.06, 3.4, 0.06, 0xe0ddd2);
            put('range flag', cube, paint, s * (hx - 1.5) - 0.45, 3.05, -hz + 7, 0.9, 0.6, 0.02, 0xc62a24);
          }
          break;
        case 'fitness':
          for (let k = 0; k < 4; k++) { // pull-up bars along the far edge
            const u = (k - 1.5) * 5;
            for (const s of [-1, 1]) put('solid bar post', post, paint, u + s, 1.2, hz - 4, 0.09, 2.4, 0.09, 0x3d4a35);
            put('pull-up bar', cube, paint, u, 2.35, hz - 4, 2, 0.05, 0.05, 0x9a9a94);
          }
          break;
        case 'run':
          for (const [u, w] of [[0, 1.8], [-9, 1.8], [9, 1.8]]) {
            put('tent', tent, paint, u, 0.02, 1, 3.4 * w / 1.8, 2.1, 4.6 / 1.7, 0x56613a);
          }
          for (let k = 0; k < 5; k++) put('crate', cube, paint, -3 + k * 1.1, 0.32, -6, 0.95, 0.55, 0.6, k % 2 ? 0x5d6440 : 0x6d5a37);
          break;
        case 'assault': {
          const course = ground.length - 8;
          for (let lane = 0; lane < 4; lane++) {
            const v = -hz + 8 + lane * 5;
            const mid = -course / 2 + course * 0.55;
            for (let k = 0; k <= 4; k++) for (const s of [-1, 1]) put('wire stake', post, paint, mid - 5 + k * 2.5, 0.34, v + s * 1.3, 0.05, 0.68, 0.05, 0x5b4a30);
            for (let k = 0; k <= 4; k++) put('wire', cube, paint, mid - 5 + k * 2.5, 0.66, v, 0.02, 0.02, 2.6, 0x6e6c66);
            for (const s of [-1, 0, 1]) put('wire', cube, paint, mid, 0.66, v + s * 0.8, 10, 0.02, 0.02, 0x6e6c66);
            for (let k = 0; k < 5; k++) for (const s of [-1, 1]) put('tyres', tyre, paint, -course / 2 + 7 + k * 0.95, 0.12, v + s * 1.35, 1, 1, 1, 0x232220);
          }
          for (const u of [hx - 6.5, hx - 5.9]) put('solid climbing wall post', post, paint, u, 1.3, hz - 3, 0.14, 2.6, 0.14, 0x5b4a30);
          put('solid climbing wall', cube, paint, -hx + 10, 1.05, hz - 4, 7, 2.1, 0.2, 0x7b6341);
          wall(hx - 10, hz - 4, 6, 4);
          break;
        }
        case 'convoy':
          ARMY_KINDS.forEach((kind, k) => vehicle(kind, 3 + k * 6, 1));
          vehicle('army_truck', 21, 1);
          put('map stand', cube, paint, -hx + 13, 1.25, -hz + 4.2, 1.7, 1.1, 0.05, 0xd9d2b4, 0, 0.12);
          for (const s of [-1, 1]) put('map stand leg', post, paint, -hx + 13 + s * 0.8, 0.7, -hz + 4.2, 0.05, 1.4, 0.05, 0x5b4a30);
          put('tent', tent, paint, -hx + 12, 0.02, hz - 7, 3.6, 2.2, 2.9, 0x56613a);
      }
    }
    return parts.build('Drill grounds');
  }

  update(time: number, x: number, z: number): void {
    if (Math.hypot(x - this.lastX, z - this.lastZ) > 14) {
      this.lastX = x;
      this.lastZ = z;
      restrictInstances(this.props, x, z, 340);
    }
    let shown = 0;
    let armed = 0;
    for (const ground of this.grounds) {
      const men = MEN[ground.exercise];
      const near = (ground.x - x) ** 2 + (ground.z - z) ** 2 < RANGE ** 2;
      if (!near) {
        for (let i = ground.first; i < ground.first + men; i++) {
          if (this.figures[i] < 0) continue;
          this.crowd.hide(this.figures[i]);
          this.spare.push(this.figures[i]);
          this.figures[i] = -1;
        }
        continue;
      }
      const cos = Math.cos(ground.yaw);
      const sin = Math.sin(ground.yaw);
      for (let i = 0; i < men; i++) {
        let id = this.figures[ground.first + i];
        if (id < 0) {
          const figure = this.spare.pop();
          if (figure === undefined) break;
          id = this.figures[ground.first + i] = figure;
        }
        shown++;
        pose(ground, i, time, man);
        const px = ground.x + cos * man.x + sin * man.z;
        const pz = ground.z - sin * man.x + cos * man.z;
        const yaw = ground.yaw + man.yaw;
        const y = 0.05 + man.y;
        this.crowd.place(id, px, y, pz, yaw, man.phase, man.stride, 1.03, man.stoop, man.pitch);
        if (man.rifle === 'none') continue;
        const [forward, height, right, tip, swing] = man.pitch ? [1.75, 0.2, 0.12, 0, 0] : HOLD[man.rifle];
        matrix.compose(
          position.set(px - Math.sin(yaw) * forward + Math.cos(yaw) * right, y + height, pz - Math.cos(yaw) * forward - Math.sin(yaw) * right),
          turn.setFromEuler(euler.set(tip, yaw + swing, 0, 'YXZ')), unit,
        );
        this.rifles.setMatrixAt(armed++, matrix);
      }
    }
    this.crowd.mesh.visible = shown > 0;
    this.rifles.visible = armed > 0;
    this.rifles.count = armed;
    if (armed) this.rifles.instanceMatrix.needsUpdate = true;
    if (shown) this.crowd.commit(x, z);
  }
}

/** How a rifle is carried: forward of the body, height, to the right, tipped up, turned. */
const HOLD: Record<'shoulder' | 'port' | 'aim', [number, number, number, number, number]> = {
  shoulder: [-0.06, 1.42, 0.17, 1.2, 0],
  port: [0.2, 1.2, 0, 0.55, Math.PI / 2],
  aim: [0.5, 1.45, 0.1, 0, 0],
};
const man: Pose = { x: 0, z: 0, yaw: 0, y: 0, phase: 0, stride: 0, stoop: 0, pitch: 0, rifle: 'none' };
const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler();
const unit = new THREE.Vector3(1, 1, 1);
