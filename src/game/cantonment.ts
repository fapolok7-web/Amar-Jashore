import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildingSpatialGrid } from '../world/buildings';
import { seeded } from '../world/foliage';
import { pointInPolygon } from '../world/geometry';
import { StreetInstances, restrictInstances } from '../world/instances';
import type { ObstacleIndex } from '../world/obstacles';
import type { Point2D } from '../world/projection';
import type { RoadSpatialGrid, TrafficRoad } from '../world/roads';
import type { WaterIndex } from '../world/waterIndex';
import { ARMY_KINDS, armyModel, armyPartsMaterial, camoMaterial } from './armyVehicles';
import { Crowd } from './people';

/** Jashore Cantonment: the garrison's road network between the airfield, Khairtala and the northern gate (world metres). */
const CANTONMENT: Point2D[] = [
  [-3005, -430], [-3005, -1100], [-2990, -1690], [-3170, -1980], [-3280, -2380], [-3700, -2700], [-3980, -3080],
  [-4520, -3080], [-4900, -2480], [-5050, -1900], [-4870, -1080], [-4760, -640], [-4215, -480], [-3560, -400],
].map(([x, z]) => ({ x, z }));

export function inCantonment(x: number, z: number): boolean {
  return x > -5100 && x < -2950 && z > -3100 && z < -390 && pointInPolygon({ x, z }, CANTONMENT);
}

interface Soldier {
  /** Figure borrowed from the pool while the player is near, or -1. */
  id: number;
  x: number;
  z: number;
  yaw: number;
  /** Patrol leg in metres along `yaw`; 0 for a guard who stands at a post. */
  beat: number;
  phase: number;
}

const FIGURES = 56;
const RANGE = 185;

export function rifleGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.BoxGeometry(0.045, 0.09, 0.42), new THREE.BoxGeometry(0.04, 0.11, 0.26).rotateX(0.16).translate(0, -0.035, 0.32),
    new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6).rotateX(Math.PI / 2).translate(0, 0.02, -0.4),
    new THREE.BoxGeometry(0.035, 0.2, 0.07).rotateX(-0.25).translate(0, -0.12, -0.04), new THREE.BoxGeometry(0.03, 0.12, 0.05).rotateX(0.3).translate(0, -0.09, 0.14),
  ].map((g) => (g.index ? g.toNonIndexed() : g)))!;
}

/** Sentry posts, armed guards, patrols and parked vehicles along every road inside the garrison. */
export class CantonmentGarrison {
  readonly group = new THREE.Group();
  private readonly soldiers: Soldier[] = [];
  private readonly crowd = new Crowd(FIGURES);
  private readonly rifles: THREE.InstancedMesh;
  private readonly spare: number[];
  private readonly posts: THREE.Group;
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(
    roads: TrafficRoad[], private readonly grid: RoadSpatialGrid, buildings: BuildingSpatialGrid, water: WaterIndex, obstacles: ObstacleIndex,
  ) {
    this.group.name = 'Cantonment garrison';
    const random = seeded(1965);
    const taken: Point2D[] = [];
    const free = (p: Point2D, radius: number) => !grid.blocksPlacement(p, radius) && !buildings.blocksPlacement(p, radius + 0.6) &&
      !water.contains(p.x, p.z, Math.min(6, radius + 0.6)) &&
      !obstacles.query(p, radius + 2).some((o) => Math.hypot(o.x - p.x, o.z - p.z) < radius + Math.max(o.radius, o.halfW, o.halfD) + 0.3);
    const apart = (p: Point2D, gap: number) => taken.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > gap);

    const parts = new StreetInstances(obstacles, /sentry box|sandbags/);
    const cube = new THREE.BoxGeometry(1, 1, 1);
    const paint = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const bagShape = new THREE.CapsuleGeometry(0.5, 1, 3, 10).rotateZ(Math.PI / 2).scale(0.5, 1, 1);
    const roofShape = new THREE.ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4);

    for (const road of roads) {
      let walked = 60;
      let index = Math.floor(random() * 3);
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1];
        const b = road.points[i];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        if (length < 1) continue;
        const ux = (b.x - a.x) / length;
        const uz = (b.z - a.z) / length;
        const along = Math.atan2(-ux, -uz);
        for (let at = 4; at < length - 3; at += 6) {
          walked += 6;
          if (walked < 66) continue;
          const mid = { x: a.x + ux * at, z: a.z + uz * at };
          if (!inCantonment(mid.x, mid.z) || !apart(mid, 58)) continue;
          for (const side of index % 2 ? [1, -1] : [-1, 1]) {
            // Right of travel is (-uz, ux); the post stands on the verge and looks at the road
            const nx = -uz * side;
            const nz = ux * side;
            const verge = road.width / 2 + 3.1;
            const spot = { x: mid.x + nx * verge, z: mid.z + nz * verge };
            if (!free(spot, 1.0)) continue;
            const face = Math.atan2(nx, nz);
            if (index % 3 !== 2) this.addPost(parts, { cube, paint, bagShape, roofShape }, spot, face, free);
            else {
              const lane = { x: mid.x + nx * (road.width / 2 + 1.7), z: mid.z + nz * (road.width / 2 + 1.7) };
              // Two men in file, sharing a beat that follows the straight they start on
              const beat = Math.min(26, length * 0.4);
              for (let k = 0; k < 2; k++) {
                this.soldiers.push({ id: -1, x: lane.x - ux * k * 1.6, z: lane.z - uz * k * 1.6, yaw: along, beat, phase: mid.x * 0.13 });
              }
            }
            if (index % 4 === 1) this.park(parts, mid, nx, nz, road.width / 2 + 7.2, along, ARMY_KINDS[Math.floor(index / 4) % 3], free);
            taken.push(mid);
            walked = 0;
            index++;
            break;
          }
        }
      }
    }
    this.posts = parts.build('Garrison posts');
    this.spare = Array.from({ length: FIGURES }, (_, i) =>
      this.crowd.add({ shirt: [0x4d5c34, 0x55613b, 0x465430][i % 3], pants: 0x3c4a2a, skin: [0x7a4f36, 0x8d5f40, 0x6b432e][i % 3], helmet: true, uniform: true }));
    this.rifles = new THREE.InstancedMesh(rifleGeometry(), new THREE.MeshLambertMaterial({ color: 0x1c1b19 }), FIGURES);
    this.rifles.frustumCulled = false;
    this.rifles.count = 0;
    this.group.add(this.posts, this.crowd.mesh, this.rifles);
  }

  get guardCount(): number {
    return this.soldiers.length;
  }

  private addPost(
    parts: StreetInstances,
    kit: { cube: THREE.BufferGeometry; paint: THREE.Material; bagShape: THREE.BufferGeometry; roofShape: THREE.BufferGeometry },
    spot: Point2D, face: number, free: (p: Point2D, radius: number) => boolean,
  ): void {
    const { cube, paint, bagShape, roofShape } = kit;
    // Local +X runs along the road, +Z away from it
    const at = (x: number, z: number) => ({
      x: spot.x + Math.cos(face) * x + Math.sin(face) * z, z: spot.z - Math.sin(face) * x + Math.cos(face) * z,
    });
    const put = (key: string, shape: THREE.BufferGeometry, x: number, y: number, z: number, w: number, h: number, d: number, color: number) => {
      const p = at(x, z);
      parts.add(key, shape, paint, p.x, y, p.z, w, h, d, face, color);
    };
    // Striped sentry box, open towards the road
    put('sentry box', cube, 0, 1.12, 0.62, 1.3, 2.24, 0.07, 0x5b6a3c);
    for (const side of [-1, 1]) {
      put('sentry wall', cube, side * 0.62, 1.12, 0.1, 0.07, 2.24, 1.0, 0x5b6a3c);
      put('sentry stripe', cube, side * 0.62, 0.5, -0.42, 0.1, 0.5, 0.06, 0xb7332b);
      put('sentry stripe', cube, side * 0.62, 1.0, -0.42, 0.1, 0.5, 0.06, 0xe9e5d8);
      put('sentry stripe', cube, side * 0.62, 1.5, -0.42, 0.1, 0.5, 0.06, 0xb7332b);
      put('sentry stripe', cube, side * 0.62, 2.0, -0.42, 0.1, 0.5, 0.06, 0xe9e5d8);
    }
    put('sentry floor', cube, 0, 0.06, 0.05, 1.5, 0.12, 1.4, 0x9c968a);
    put('sentry roof', roofShape, 0, 2.52, 0.08, 1.55, 0.6, 1.5, 0x7c2f28);
    if (free(at(2.2, 0), 0.9)) {
      for (let layer = 0; layer < 3; layer++) for (let k = 0; k < 3 - (layer > 1 ? 1 : 0); k++) {
        put('sandbags', bagShape, 1.45 + k * 0.6 + (layer % 2) * 0.3, 0.13 + layer * 0.2, -0.3, 0.76, 0.27, 0.46, layer % 2 ? 0xa3926a : 0xb3a179);
      }
    }
    const inside = at(0, -0.05);
    this.soldiers.push({ id: -1, x: inside.x, z: inside.z, yaw: face, beat: 0, phase: spot.x });
    const second = at(2.1, 0.45);
    if (free(second, 0.4)) this.soldiers.push({ id: -1, x: second.x, z: second.z, yaw: face, beat: 0, phase: spot.z });
  }

  private park(
    parts: StreetInstances, mid: Point2D, nx: number, nz: number, offset: number, yaw: number,
    kind: (typeof ARMY_KINDS)[number], free: (p: Point2D, radius: number) => boolean,
  ): void {
    const long = kind === 'army_jeep' ? 2 : 3.4;
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const spot = { x: mid.x + nx * offset + ux * 7, z: mid.z + nz * offset + uz * 7 };
    for (const t of [-1, 0, 1]) if (!free({ x: spot.x + ux * long * t, z: spot.z + uz * long * t }, 1.7)) return;
    const { camo, parts: trim } = armyModel(kind);
    parts.add(`parked ${kind}`, camo, camoMaterial, spot.x, 0.02, spot.z, 1, 1, 1, yaw);
    parts.add(`parked ${kind} trim`, trim, armyPartsMaterial, spot.x, 0.02, spot.z, 1, 1, 1, yaw);
    this.parked.push({ ...spot, yaw, width: kind === 'army_jeep' ? 1.8 : 2.4, length: long * 2 });
  }

  /** Parked vehicles, for the caller to register as solid. */
  readonly parked: { x: number; z: number; yaw: number; width: number; length: number }[] = [];

  update(time: number, x: number, z: number): void {
    if (Math.hypot(x - this.lastX, z - this.lastZ) > 14) {
      this.lastX = x;
      this.lastZ = z;
      restrictInstances(this.posts, x, z, 330);
    }
    let armed = 0;
    for (const s of this.soldiers) {
      if ((s.x - x) ** 2 + (s.z - z) ** 2 > RANGE ** 2) {
        if (s.id >= 0) {
          this.crowd.hide(s.id);
          this.spare.push(s.id);
          s.id = -1;
        }
        continue;
      }
      if (s.id < 0) {
        const figure = this.spare.pop();
        if (figure === undefined) continue;
        s.id = figure;
      }
      let px = s.x;
      let pz = s.z;
      let yaw = s.yaw;
      let stride = 0;
      let phase = 0;
      if (s.beat) {
        const lap = (((time * 1.25 + s.phase) / s.beat) % 2 + 2) % 2;
        const out = lap < 1;
        const t = (out ? lap : 2 - lap) - 0.5;
        px -= Math.sin(s.yaw) * t * s.beat;
        pz -= Math.cos(s.yaw) * t * s.beat;
        yaw = out ? s.yaw : s.yaw + Math.PI;
        stride = 0.46;
        phase = time * 6.6;
      } else {
        // A standing guard slowly scans the road
        yaw += Math.sin(time * 0.35 + s.phase) * 0.45;
      }
      const y = this.grid.surfaceHeight(px, pz) + (s.beat ? 0 : 0.03);
      this.crowd.place(s.id, px, y, pz, yaw, phase, stride, 1.03);
      matrix.compose(
        position.set(px - Math.sin(yaw) * 0.2, y + 1.2, pz - Math.cos(yaw) * 0.2),
        turn.setFromEuler(euler.set(0.55, yaw + Math.PI / 2, 0, 'YXZ')), unit,
      );
      this.rifles.setMatrixAt(armed++, matrix);
    }
    this.crowd.mesh.visible = this.rifles.visible = armed > 0;
    this.rifles.count = armed;
    if (!armed) return;
    this.rifles.instanceMatrix.needsUpdate = true;
    this.crowd.commit(x, z);
  }
}

const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler();
const unit = new THREE.Vector3(1, 1, 1);
