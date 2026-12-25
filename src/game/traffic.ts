import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point2D } from '../world/projection';
import type { TrafficRoad } from '../world/roads';
import type { GraphicsQuality } from '../store/save';
import { createVehicleMesh, getVehicleSpec, vehicleContactShadow } from './vehicle';
import type { StreetSignals } from '../world/streets';
import type { PhysicsWorld } from './physics';
import { dentGeometry, type Shape } from './carDamage';
import { ARMY_KINDS, makeArmyVehicle, type ArmyKind } from './armyVehicles';
import { inCantonment } from './cantonment';

interface Corridor extends TrafficRoad {
  distances: number[];
  length: number;
  lights: { id: number; distance: number }[];
  /** Inside the cantonment, where most of the traffic is military. */
  army: boolean;
}

interface TrafficAgent {
  army: boolean;
  mesh: THREE.Group;
  corridor: Corridor;
  distance: number;
  direction: -1 | 1;
  speed: number;
  currentSpeed: number;
  radius: number;
  minRoadWidth: number;
  halfW: number;
  height: number;
  halfL: number;
  mass: number;
  body?: RAPIER.RigidBody;
  /** Displacement from the lane after being hit; slides to a stop, then steers back. */
  shoveX: number;
  shoveZ: number;
  shoveVx: number;
  shoveVz: number;
  shoveYaw: number;
  stunned: number;
  blockedFor: number;
  /** Sideways shift from the lane, to get around a wreck. */
  dodge: number;
  /** Bodywork of its own, once it has been dented. */
  shapes?: Map<THREE.Mesh, Shape | undefined>;
  wreck?: Wreck;
}

/** A vehicle that was hit too hard to drive on. It flies, slides and spins, and then lies where it stopped. */
interface Wreck {
  vx: number; vy: number; vz: number;
  spin: number;
  /** Height above the road, lean to the side and the lean it will come to rest in. */
  y: number; roll: number; rollTo: number;
  age: number;
  smoke: number;
}

/** A blow that changes a vehicle's speed by more than this (m/s) leaves it broken down. */
const WRECKED_BY = 4.5;
const MAX_WRECKS = 6;

/** Half width, half length, half height and mass (tonnes) used for collisions. */
const FOOTPRINT: Record<Kind, [number, number, number, number]> = {
  easybike: [0.66, 1.3, 0.8, 0.45], cng: [0.68, 1.25, 0.8, 0.5], sedan: [0.86, 2.15, 0.7, 1.2],
  van: [0.97, 2.45, 1.0, 2.1], bike: [0.34, 1.0, 0.7, 0.25], bus: [1.1, 3.4, 1.25, 9],
  rickshaw: [0.6, 1.35, 0.7, 0.2], truck: [1.12, 3.1, 1.2, 8],
  army_jeep: [0.86, 2.05, 0.85, 1.9], army_truck: [1.15, 3.55, 1.35, 9], army_apc: [1.2, 3.55, 1.05, 13],
};

interface SpawnPoint {
  corridor: Corridor;
  distance: number;
  x: number;
  z: number;
}

const kinds = ['easybike', 'cng', 'sedan', 'van', 'bike', 'bus', 'rickshaw', 'truck', 'cng'] as const;
type Kind = (typeof kinds)[number] | ArmyKind;
const CRUISE: Partial<Record<Kind, number>> = { rickshaw: 3.6, easybike: 5.2, cng: 7.4, van: 9.4, army_jeep: 9.2, army_truck: 7.6, army_apc: 7 };
const isArmy = (kind: Kind): kind is ArmyKind => (ARMY_KINDS as readonly string[]).includes(kind);

function staticTrafficModel(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const materials = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const dispose = new Set<THREE.BufferGeometry>();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    const part = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    part.applyMatrix4(object.matrixWorld);
    if (!(object.material as THREE.MeshStandardMaterial).map) part.deleteAttribute('uv');
    const list = materials.get(object.material) ?? [];
    list.push(part);
    materials.set(object.material, list);
    dispose.add(object.geometry);
  });
  const result = new THREE.Group();
  for (const [material, parts] of materials) {
    const geometry = mergeGeometries(parts);
    if (geometry) result.add(new THREE.Mesh(geometry, material));
    for (const part of parts) part.dispose();
  }
  for (const geometry of dispose) geometry.dispose();
  return result;
}

function makeRickshaw(color: string): THREE.Group {
  const group = new THREE.Group();
  group.add(vehicleContactShadow(1.7, 2.9));
  const steel = new THREE.MeshStandardMaterial({ color: 0x536066, roughness: 0.55, metalness: 0.39 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x282626, roughness: 0.91 });
  const canvas = new THREE.MeshStandardMaterial({ color, roughness: 0.91, side: THREE.DoubleSide });
  const seat = new THREE.MeshStandardMaterial({ color: 0x904f46, roughness: 0.83 });
  const driver = new THREE.MeshLambertMaterial({ color: 0x7eaa9d });
  const skin = new THREE.MeshLambertMaterial({ color: 0x9d6946 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xefbc59, roughness: 0.72 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    group.add(object);
    return object;
  };
  add(new THREE.BoxGeometry(1.08, 0.18, 1.0), steel, 0, 0.49, 0.43);
  add(new THREE.BoxGeometry(0.98, 0.17, 0.49), seat, 0, 0.74, 0.51);
  add(new THREE.BoxGeometry(0.99, 0.37, 0.10), canvas, 0, 0.86, 0.78);
  add(new THREE.BoxGeometry(1.02, 0.04, 0.11), gold, 0, 0.72, 0.86);
  const top = add(new THREE.CylinderGeometry(0.54, 0.54, 1.12, 12, 1, true, -Math.PI / 2, Math.PI), canvas, 0, 1.04, 0.43);
  top.rotation.z = Math.PI / 2;
  const loop = new THREE.TorusGeometry(0.41, 0.035, 7, 16).rotateY(Math.PI / 2);
  const spokes = new THREE.CylinderGeometry(0.012, 0.012, 0.77, 4);
  for (const [x, z] of [[0, -0.94], [-0.56, 0.57], [0.56, 0.57]]) {
    add(loop, rubber, x, 0.41, z);
    for (let i = 0; i < 4; i++) add(spokes, steel, x, 0.41, z).rotation.x = i * Math.PI / 4;
  }
  add(new THREE.BoxGeometry(0.07, 0.09, 1.52), steel, 0, 0.53, -0.31);
  add(new THREE.CylinderGeometry(0.036, 0.036, 0.65, 6).rotateZ(Math.PI / 2), steel, 0, 0.97, -0.76);
  add(new THREE.CylinderGeometry(0.19, 0.15, 0.43, 7), driver, 0, 1.01, -0.48).rotation.x = -0.23;
  add(new THREE.SphereGeometry(0.117, 8, 6), skin, 0, 1.35, -0.52);
  return group;
}

function makeCommercialVehicle(kind: 'bus' | 'truck'): THREE.Group {
  const group = new THREE.Group();
  const isBus = kind === 'bus';
  const length = isBus ? 6.8 : 6.2;
  const paint = new THREE.MeshStandardMaterial({ color: isBus ? 0x318367 : 0xe6a136, roughness: 0.52, metalness: 0.13 });
  const trim = new THREE.MeshStandardMaterial({ color: isBus ? 0xeee1bb : 0xaf3e35, roughness: 0.63 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x263b45, roughness: 0.23, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x272729, roughness: 0.89 });
  const roof = new THREE.MeshStandardMaterial({ color: isBus ? 0xe5dfcd : 0x335579, roughness: 0.67 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xee5a42 });
  const headlamp = new THREE.MeshBasicMaterial({ color: 0xffe8be });
  const box = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  group.add(vehicleContactShadow(3, length + 1));
  box(dark, 2.08, 0.40, length - 0.08, 0, 0.56, 0);
  box(paint, 2.18, 1.31, isBus ? length : 2.05, 0, 1.18, isBus ? 0 : -2.04);
  if (isBus) {
    box(trim, 2.20, 0.22, length + 0.01, 0, 1.44, 0);
    box(paint, 2.10, 0.97, length - 0.1, 0, 2.06, 0);
    box(roof, 2.19, 0.15, length - 0.04, 0, 2.55, 0);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) box(glass, 0.025, 0.56, 0.85, side * 1.06, 2.16, -2.62 + i * 1.02);
    }
    box(glass, 1.79, 0.69, 0.06, 0, 2.04, -length / 2);
    box(glass, 1.69, 0.45, 0.06, 0, 2.06, length / 2);
  } else {
    box(roof, 2.20, 1.63, 3.87, 0, 1.63, 1);
    box(trim, 2.23, 0.58, 3.91, 0, 0.86, 0.98);
    box(glass, 1.79, 0.49, 0.07, 0, 1.59, -3.08);
    box(trim, 2.25, 0.17, 0.31, 0, 1.95, -2.99);
    for (let i = 0; i < 5; i++) {
      box(trim, 2.22, 0.028, 0.08, 0, 1.33 + i * 0.15, 2.94);
    }
  }
  const tireGeometry = new THREE.CylinderGeometry(0.40, 0.40, 0.26, 12).rotateZ(Math.PI / 2);
  const hubGeometry = new THREE.CylinderGeometry(0.19, 0.19, 0.28, 10).rotateZ(Math.PI / 2);
  for (const x of [-1.02, 1.02]) {
    for (const z of isBus ? [-2.18, 2.14] : [-2.01, 0.90, 1.90]) {
      for (const [geometry, material] of [[tireGeometry, dark], [hubGeometry, trim]] as const) {
        const wheel = new THREE.Mesh(geometry, material);
        wheel.position.set(x, 0.4, z);
        group.add(wheel);
      }
    }
    box(lamp, 0.19, 0.24, 0.07, x * 0.91, 0.87, length * 0.5);
    box(headlamp, 0.24, 0.13, 0.07, x * 0.89, 0.84, -length * 0.5);
  }
  return group;
}

function makeTouringVan(color: string): THREE.Group {
  const group = new THREE.Group();
  const length = 4.9;
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x25282e, roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.52, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x20323c, roughness: 0.2, metalness: 0.35 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xc2c7cc, roughness: 0.28, metalness: 0.72 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xee5a42 });
  const headlamp = new THREE.MeshBasicMaterial({ color: 0xffe8be });

  const box = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  group.add(vehicleContactShadow(2.45, length + 0.65));

  // Lower chassis skirt & front/rear Euro bumpers
  box(dark, 1.94, 0.26, length, 0, 0.38, 0);
  box(dark, 1.90, 0.24, 0.24, 0, 0.44, -length * 0.5 + 0.06);
  box(dark, 1.92, 0.24, 0.20, 0, 0.44, length * 0.5 - 0.06);

  // Main Euro high-roof cargo body + sloped front hood/nose
  box(paint, 1.92, 0.84, length - 0.72, 0, 0.88, 0.34);
  box(paint, 1.88, 0.74, 3.68, 0, 1.66, 0.58);
  box(paint, 1.86, 0.54, 0.82, 0, 0.78, -2.02);

  // Sloped windshield + front grille + side cab windows
  const windshield = box(glass, 1.64, 0.64, 0.08, 0, 1.54, -1.42);
  windshield.rotation.x = -0.44;
  box(dark, 1.24, 0.22, 0.06, 0, 0.74, -2.44);
  box(trim, 1.94, 0.08, 3.74, 0, 1.04, 0.56);

  for (const side of [-1, 1]) {
    box(glass, 0.04, 0.44, 0.84, side * 0.94, 1.50, -0.84);
    box(glass, 0.04, 0.44, 1.05, side * 0.94, 1.52, 0.28);
    box(trim, 0.12, 0.14, 0.16, side * 1.01, 1.32, -1.28);
  }

  // Touring roof fairing + rear barn-door seam & high brake light
  box(trim, 1.52, 0.10, 2.85, 0, 2.08, 0.68);
  box(dark, 0.03, 1.48, 0.04, 0, 1.28, length * 0.5 - 0.02);
  box(lamp, 0.38, 0.06, 0.05, 0, 1.98, length * 0.5);

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.22, 14).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.235, 10).rotateZ(Math.PI / 2);
  for (const x of [-0.90, 0.90]) {
    for (const z of [-1.54, 1.54]) {
      const tire = new THREE.Mesh(tireGeo, dark);
      tire.position.set(x, 0.36, z);
      group.add(tire);
      const rim = new THREE.Mesh(rimGeo, alloy);
      rim.position.set(x, 0.36, z);
      group.add(rim);
    }
    box(headlamp, 0.28, 0.13, 0.06, x * 0.80, 0.80, -2.42);
    box(lamp, 0.16, 0.34, 0.06, x * 0.88, 0.92, length * 0.5);
  }
  return group;
}

function poseAt(corridor: Corridor, distance: number): { x: number; z: number; dx: number; dz: number } {
  let lo = 1;
  let hi = corridor.distances.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (corridor.distances[mid] < distance) lo = mid + 1;
    else hi = mid;
  }
  const a = corridor.points[lo - 1];
  const b = corridor.points[lo];
  const length = corridor.distances[lo] - corridor.distances[lo - 1] || 1;
  const dx = (b.x - a.x) / length;
  const dz = (b.z - a.z) / length;
  const offset = distance - corridor.distances[lo - 1];
  return { x: a.x + dx * offset, z: a.z + dz * offset, dx, dz };
}

export class TrafficManager {
  readonly group = new THREE.Group();
  private readonly models = new Map<string, THREE.Group>();
  private readonly spawnGrid = new Map<string, SpawnPoint[]>();
  private readonly exits = new Map<number, { corridor: Corridor; direction: -1 | 1 }[]>();
  private agents: TrafficAgent[] = [];
  private spawnDelay = 0;
  private hitCooldown = 0;
  private count = 12;
  private nextKind = 0;
  private physics?: PhysicsWorld;
  /** Pieces fly: a place, the speed they leave with, how hard the blow was (m/s) and the paint's colour. */
  onBreak: (x: number, y: number, z: number, vx: number, vz: number, force: number, tint: number) => void = () => {};
  onSmoke: (x: number, y: number, z: number) => void = () => {};
  /** A struck vehicle ran into something else. */
  onCrash: (force: number, mass: number) => void = () => {};

  /** Gives every traffic vehicle a solid body the player can collide with. */
  attachPhysics(physics: PhysicsWorld): void {
    this.physics = physics;
  }

  constructor(roads: TrafficRoad[], private readonly signals?: StreetSignals) {
    this.group.name = 'Local traffic';
    for (const road of roads) {
      const points: Point2D[] = [];
      const distances: number[] = [];
      const nodeIds: number[] = [];
      const lights: Corridor['lights'] = [];
      let length = 0;
      for (let index = 0; index < road.points.length; index++) {
        const point = road.points[index];
        const id = road.nodeIds[index];
        const previous = points.at(-1);
        const segment = previous ? Math.hypot(point.x - previous.x, point.z - previous.z) : 0;
        if (previous && segment < 0.1) continue;
        length += segment;
        points.push(point);
        distances.push(length);
        nodeIds.push(id);
        if (signals?.has(id)) lights.push({ id, distance: length });
      }
      if (length < 32 || road.width < 4.4) continue;
      const middle = points[points.length >> 1];
      const corridor: Corridor = { ...road, points, nodeIds, distances, length, lights, army: inCantonment(middle.x, middle.z) };
      for (const direction of [-1, 1] as const) {
        if (road.oneWay && road.oneWay !== direction) continue;
        const id = direction === 1 ? nodeIds[0] : nodeIds.at(-1)!;
        const routes = this.exits.get(id) ?? [];
        routes.push({ corridor, direction });
        this.exits.set(id, routes);
      }
      for (let distance = 12; distance < length - 8; distance += 28) {
        const pos = poseAt(corridor, distance);
        const key = this.cellKey(pos.x, pos.z);
        const cell = this.spawnGrid.get(key) ?? [];
        cell.push({ corridor, distance, x: pos.x, z: pos.z });
        this.spawnGrid.set(key, cell);
      }
    }
  }

  rebuildForQuality(quality: GraphicsQuality): void {
    this.count = quality === 'low' ? 7 : quality === 'medium' ? 12 : 20;
    this.reset();
  }

  private release(agent: TrafficAgent): void {
    this.group.remove(agent.mesh);
    if (agent.body) this.physics?.removeMover(agent.body);
    agent.body = undefined;
    for (const mesh of agent.shapes?.keys() ?? []) mesh.geometry.dispose();
    agent.shapes = undefined;
  }

  reset(): void {
    for (const agent of this.agents) this.release(agent);
    this.group.clear();
    this.agents = [];
    this.spawnDelay = 0;
    this.hitCooldown = 0;
  }

  private cellKey(x: number, z: number): string {
    return `${Math.floor(x / 96)},${Math.floor(z / 96)}`;
  }

  private model(kind: Kind, index: number): THREE.Group {
    if (isArmy(kind)) {
      let model = this.models.get(kind);
      if (!model) this.models.set(kind, model = makeArmyVehicle(kind));
      return model.clone();
    }
    const colors = kind === 'cng' ? ['#1f784e', '#218656'] :
      kind === 'easybike' ? ['#ad394c', '#286da1', '#b66d35'] :
        kind === 'van' ? ['#eeeae0', '#2e6e9e', '#646b73', '#214e3a'] :
          ['#e4dbcd', '#3e6880', '#972e32'];
    const color = colors[index % colors.length];
    const key = `${kind}:${color}`;
    let model = this.models.get(key);
    if (!model) {
      model = staticTrafficModel(kind === 'bus' || kind === 'truck' ? makeCommercialVehicle(kind)
        : kind === 'van' ? makeTouringVan(color)
          : kind === 'rickshaw' ? makeRickshaw(color)
            : createVehicleMesh(getVehicleSpec(kind), color, false).group);
      this.models.set(key, model);
    }
    return model.clone();
  }

  private fillTraffic(x: number, z: number, heading: number, hidden: boolean): void {
    const candidates: SpawnPoint[] = [];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const cell = this.spawnGrid.get(this.cellKey(x + dx * 96, z + dz * 96));
      for (const p of cell ?? []) {
        const range = Math.hypot(p.x - x, p.z - z);
        const ahead = -(p.x - x) * Math.sin(heading) - (p.z - z) * Math.cos(heading);
        // Mid-drive, vehicles only join far ahead or behind the camera so they never pop into view
        const nearest = !hidden ? 29 : ahead > 0 ? 105 : 45;
        if (range > nearest && range < 178) candidates.push(p);
      }
    }
    const priority = (p: SpawnPoint): number => {
      const ahead = -(p.x - x) * Math.sin(heading) - (p.z - z) * Math.cos(heading);
      return Math.hypot(p.x - x, p.z - z) - Math.max(0, ahead) * 0.28 + (p.corridor.tier === 'local' ? 28 : 0);
    };
    candidates.sort((a, b) => priority(a) - priority(b));

    // The garrison keeps its roads busier than the town does
    const limit = inCantonment(x, z) ? this.count + 4 : this.count;
    for (const point of candidates) {
      if (this.agents.reduce((n, agent) => n + (agent.wreck ? 0 : 1), 0) >= limit) break;
      if (this.agents.some(({ mesh }) => Math.hypot(mesh.position.x - point.x, mesh.position.z - point.z) < 19)) continue;
      const index = this.nextKind++;
      let kind: Kind = kinds[index % kinds.length];
      if (point.corridor.army && index % 6 !== 5) kind = (['army_jeep', 'army_truck', 'army_apc', 'army_truck', 'army_jeep'] as const)[index % 6];
      else if ((kind === 'bus' || kind === 'truck') && point.corridor.width < 6.3) kind = 'cng';
      else if (kind === 'van' && point.corridor.width < 5.0) kind = 'sedan';
      const mesh = this.model(kind, index);
      mesh.position.set(point.x, point.corridor.elevation, point.z);
      this.group.add(mesh);
      this.agents.push({
        mesh, corridor: point.corridor, distance: point.distance,
        direction: point.corridor.oneWay || (index % 2 === 0 ? 1 : -1),
        army: isArmy(kind),
        speed: CRUISE[kind] ?? 9.8,
        currentSpeed: 2.7,
        radius: kind === 'bus' || kind === 'truck' || kind === 'army_truck' || kind === 'army_apc' ? 2.65 : kind === 'van' ? 1.95 : kind === 'sedan' ? 1.55 : 1.03,
        minRoadWidth: kind === 'bus' || kind === 'truck' ? 6.3 : kind === 'van' ? 5.0 : 0,
        halfW: FOOTPRINT[kind][0], height: FOOTPRINT[kind][2] * 2, halfL: FOOTPRINT[kind][1], mass: FOOTPRINT[kind][3],
        body: this.physics?.createMover(FOOTPRINT[kind][0], FOOTPRINT[kind][2], FOOTPRINT[kind][1]),
        shoveX: 0, shoveZ: 0, shoveVx: 0, shoveVz: 0, shoveYaw: 0, stunned: 0, blockedFor: 0, dodge: 0,
      });
      this.place(this.agents[this.agents.length - 1], 0, true);
    }
  }

  private advanceCorridor(agent: TrafficAgent, inboundX: number, inboundZ: number): boolean {
    const from = agent.corridor;
    const id = agent.direction === 1 ? from.nodeIds.at(-1)! : from.nodeIds[0];
    let next: { corridor: Corridor; direction: -1 | 1 } | undefined;
    let best = -0.45;
    for (const candidate of this.exits.get(id) ?? []) {
      if (candidate.corridor === from || candidate.corridor.width < agent.minRoadWidth ||
          (agent.army && !candidate.corridor.army)) continue;
      const pose = poseAt(candidate.corridor, candidate.direction === 1 ? 0 : candidate.corridor.length);
      const score = (pose.dx * inboundX + pose.dz * inboundZ) * candidate.direction +
        (candidate.corridor.tier === from.tier ? 0.14 : 0);
      if (score <= best) continue;
      best = score;
      next = candidate;
    }
    if (next) {
      agent.corridor = next.corridor;
      agent.direction = next.direction;
      agent.distance = next.direction === 1 ? 0 : next.corridor.length;
      return true;
    }
    if (from.oneWay) return false;
    agent.distance = THREE.MathUtils.clamp(agent.distance, 0, from.length);
    agent.direction = agent.direction === 1 ? -1 : 1;
    return true;
  }

  /** Moves an agent's mesh and solid body to its current lane pose. */
  private place(agent: TrafficAgent, dt: number, snap: boolean): void {
    const { corridor, mesh, direction, body } = agent;
    const pose = poseAt(corridor, agent.distance);
    const lane = (Math.min(2.55, corridor.width * 0.22) + agent.dodge) * direction;
    const laneX = pose.x + pose.dz * lane;
    const laneZ = pose.z - pose.dx * lane;
    const yaw = Math.atan2(-pose.dx * direction, -pose.dz * direction) + agent.shoveYaw;
    // Ease across corridor changes: the lane offset jumps where two mapped roads meet
    const ease = snap ? 1 : 1 - Math.exp(-7 * dt);
    const x = laneX + agent.shoveX;
    const z = laneZ + agent.shoveZ;
    const jumpX = x - mesh.position.x;
    const jumpZ = z - mesh.position.z;
    const travel = agent.currentSpeed * dt;
    const jump = Math.hypot(jumpX, jumpZ);
    const keep = jump > travel + 0.05 && !snap ? Math.min(1, Math.max(ease, travel / jump)) : 1;
    const delta = Math.atan2(Math.sin(yaw - mesh.rotation.y), Math.cos(yaw - mesh.rotation.y));
    const oldX = mesh.position.x;
    const oldZ = mesh.position.z;
    mesh.rotation.y += delta * (snap ? 1 : 1 - Math.exp(-8 * dt));
    mesh.position.x += jumpX * keep;
    mesh.position.z += jumpZ * keep;
    mesh.position.y += (corridor.elevation - mesh.position.y) * ease;
    if (!body) return;
    const half = mesh.rotation.y * 0.5;
    body.setTranslation({ x: mesh.position.x, y: 0, z: mesh.position.z }, true);
    body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
    const rate = snap || dt <= 0 ? 0 : 1 / dt;
    body.setLinvel({
      x: THREE.MathUtils.clamp((mesh.position.x - oldX) * rate, -14, 14), y: 0,
      z: THREE.MathUtils.clamp((mesh.position.z - oldZ) * rate, -14, 14),
    }, true);
  }

  /** Knocks the vehicle the player just struck. Returns true when a traffic vehicle was involved. */
  reportPlayerHit(
    x: number, z: number, heading: number, halfW: number, halfL: number,
    velocity: { x: number; z: number }, impact: number,
    blow: { x: number; z: number; dirX: number; dirZ: number } | null = null, playerMass = 1.9,
  ): { mass: number } | null {
    let struck: TrafficAgent | undefined;
    let best = 0.55;
    for (const agent of this.agents) {
      const gap = boxGap(x, z, heading, halfW, halfL,
        agent.mesh.position.x, agent.mesh.position.z, agent.mesh.rotation.y, agent.halfW, agent.halfL);
      if (gap >= best) continue;
      best = gap;
      struck = agent;
    }
    if (!struck) return null;
    const { mesh } = struck;
    let dx = mesh.position.x - x;
    let dz = mesh.position.z - z;
    const length = Math.hypot(dx, dz) || 1;
    dx = dx / length * 0.6 + velocity.x / (Math.hypot(velocity.x, velocity.z) || 1) * 0.4;
    dz = dz / length * 0.6 + velocity.z / (Math.hypot(velocity.x, velocity.z) || 1) * 0.4;
    if (blow && impact > 1.6) {
      const gained = Math.min(17, impact * 1.2 * playerMass / (playerMass + struck.mass));
      // Mostly the way the bumper pushed, partly the way the car was going
      const pace = Math.hypot(velocity.x, velocity.z) || 1;
      const [px, pz] = [blow.dirX * 0.75 + velocity.x / pace * 0.25, blow.dirZ * 0.75 + velocity.z / pace * 0.25];
      const size = Math.hypot(px, pz) || 1;
      this.damageAgent(struck, blow.x, blow.z, blow.dirX, blow.dirZ, impact);
      if (gained > WRECKED_BY || struck.wreck) {
        this.knock(struck, px / size * gained, pz / size * gained, blow.x, blow.z);
        return struck;
      }
    }
    if (struck.wreck) return struck;
    const push = Math.min(9, impact * 1.7 / (1 + struck.mass));
    struck.shoveVx += dx * push;
    struck.shoveVz += dz * push;
    struck.shoveYaw += THREE.MathUtils.clamp((dx * Math.cos(mesh.rotation.y) - dz * Math.sin(mesh.rotation.y)) * push * 0.05, -0.4, 0.4);
    struck.stunned = 2.6;
    struck.currentSpeed = 0;
    return struck;
  }

  /** Dents a vehicle where it was struck. Its bodywork is shared with others of its kind until then. */
  private damageAgent(agent: TrafficAgent, x: number, z: number, dirX: number, dirZ: number, force: number): void {
    const { mesh } = agent;
    const [sin, cos] = [Math.sin(mesh.rotation.y), Math.cos(mesh.rotation.y)];
    const [dx, dz] = [x - mesh.position.x, z - mesh.position.z];
    const spot = {
      x: THREE.MathUtils.clamp(dx * cos - dz * sin, -agent.halfW, agent.halfW),
      z: THREE.MathUtils.clamp(dx * sin + dz * cos, -agent.halfL, agent.halfL),
      inX: dirX * cos - dirZ * sin, inZ: dirX * sin + dirZ * cos,
    };
    let tint = 0x8b9094;
    if (!agent.shapes) {
      agent.shapes = new Map();
      for (const part of mesh.children) {
        if (!(part instanceof THREE.Mesh) || (part.material as THREE.Material).transparent) continue;
        // Big flat panels have no points in the middle that could give way, so they get some first
        const count = (part.geometry.index ?? part.geometry.getAttribute('position')).count;
        part.geometry = count < 9000 ? finer.modify(part.geometry) : part.geometry.clone();
        agent.shapes.set(part, undefined);
      }
    }
    for (const [part, shape] of agent.shapes) {
      agent.shapes.set(part, dentGeometry(part.geometry, spot, force * 1.5, Math.min(0.8, agent.height * 0.4), shape));
      const paint = (part.material as THREE.MeshStandardMaterial).color;
      if (paint && tint === 0x8b9094) tint = paint.getHex();
    }
    this.onBreak(x, mesh.position.y + 0.45, z, dirX * force * 0.6, dirZ * force * 0.6, force, tint);
  }

  /** Sends a vehicle flying; from now on it is a wreck. */
  private knock(agent: TrafficAgent, vx: number, vz: number, x: number, z: number): void {
    const { mesh } = agent;
    const speed = Math.hypot(vx, vz);
    const turn = ((z - mesh.position.z) * vx - (x - mesh.position.x) * vz) / (agent.halfL * agent.halfL * 0.6 + 0.6);
    const wreck = agent.wreck ??= { vx: 0, vy: 0, vz: 0, spin: 0, y: 0, roll: 0, rollTo: 0, age: 0, smoke: 0 };
    wreck.vx += vx;
    wreck.vz += vz;
    wreck.spin = THREE.MathUtils.clamp(wreck.spin + turn, -5, 5);
    // The light ones leave the ground and may end up on their side
    const light = agent.mass < 0.8;
    if (speed > 4) wreck.vy = Math.max(wreck.vy, Math.min(light ? 5 : agent.mass < 3 ? 3 : 0.8, speed * (light ? 0.32 : 0.24)));
    const across = vx * Math.cos(mesh.rotation.y) - vz * Math.sin(mesh.rotation.y);
    if (light && speed > 6 && !wreck.rollTo) wreck.rollTo = (across > 0 ? -1 : 1) * (Math.PI / 2 - 0.08);
    agent.stunned = 0;
    agent.currentSpeed = 0;
    const wrecks = this.agents.filter((other) => other.wreck);
    if (wrecks.length > MAX_WRECKS) {
      const oldest = wrecks.reduce((a, b) => (b.wreck!.age > a.wreck!.age ? b : a));
      if (oldest !== agent) {
        oldest.wreck!.age = Infinity; // cleared away by the next update
      }
    }
  }

  private updateWreck(agent: TrafficAgent, wreck: Wreck, dt: number): void {
    const { mesh, body } = agent;
    wreck.age += dt;
    const pace = Math.hypot(wreck.vx, wreck.vz);
    if (pace > 0.05 && dt > 0) {
      const [dx, dz] = [wreck.vx / pace, wreck.vz / pace];
      const along = Math.abs(dx * Math.sin(mesh.rotation.y) + dz * Math.cos(mesh.rotation.y));
      const reach = agent.halfL * along + agent.halfW * Math.sqrt(1 - along * along);
      const hit = this.physics && body && this.physics.world.castRayAndGetNormal(
        new this.physics.rapier.Ray({ x: mesh.position.x, y: 0.7, z: mesh.position.z }, { x: dx, y: 0, z: dz }),
        reach + pace * dt, false, undefined, undefined, undefined, body);
      if (hit) {
        const other = this.agents.find((candidate) => candidate !== agent && candidate.body?.handle === hit.collider.parent()?.handle);
        const into = -(wreck.vx * hit.normal.x + wreck.vz * hit.normal.z);
        if (into > 0.3) {
          const [x, z] = [mesh.position.x + dx * reach, mesh.position.z + dz * reach];
          if (into > 2) {
            this.damageAgent(agent, x, z, hit.normal.x, hit.normal.z, into);
            this.onCrash(into, other?.mass ?? agent.mass);
          }
          const share = other ? agent.mass / (agent.mass + other.mass) : 0;
          if (other && into > 2) {
            this.damageAgent(other, x, z, -hit.normal.x, -hit.normal.z, into);
            if (into * share > 2.2 || other.wreck) this.knock(other, -hit.normal.x * into * share * 1.2, -hit.normal.z * into * share * 1.2, x, z);
            else other.stunned = 2.6;
          }
          const back = into * (other ? 1.15 - share : 1.25);
          wreck.vx += hit.normal.x * back;
          wreck.vz += hit.normal.z * back;
          wreck.spin *= -0.5;
        }
      }
      // Skids on its tyres or its side, not while it is in the air
      const kept = wreck.y > 0.02 ? 1 : Math.max(0, 1 - (agent.mass < 0.8 ? 14 : 9.5) * dt / Math.max(pace, 0.01));
      wreck.vx *= kept;
      wreck.vz *= kept;
    } else wreck.vx = wreck.vz = 0;
    if (wreck.y > 0 || wreck.vy > 0) {
      wreck.vy -= 9.8 * dt;
      wreck.y = Math.max(0, wreck.y + wreck.vy * dt);
      if (wreck.y === 0) wreck.vy = wreck.vy < -2.5 ? wreck.vy * -0.25 : 0;
    } else wreck.spin *= Math.exp(-2.6 * dt);
    wreck.roll += (wreck.rollTo - wreck.roll) * (1 - Math.exp(-5 * dt));
    mesh.position.x += wreck.vx * dt;
    mesh.position.z += wreck.vz * dt;
    // Lying on its side it rests on the panel, not on its middle
    mesh.position.y = agent.corridor.elevation + wreck.y + Math.abs(Math.sin(wreck.roll)) * agent.halfW;
    mesh.rotation.y += wreck.spin * dt;
    mesh.rotation.z = wreck.roll + (wreck.rollTo ? 0 : Math.min(0.22, wreck.y * 0.3) * Math.sign(wreck.spin || 1));
    // The painted shadow belongs flat under it
    for (const part of mesh.children) if (part instanceof THREE.Mesh && (part.material as THREE.Material).transparent) part.visible = Math.abs(mesh.rotation.z) < 0.05 && wreck.y < 0.05;
    if (body) {
      const half = mesh.rotation.y * 0.5;
      body.setTranslation({ x: mesh.position.x, y: 0, z: mesh.position.z }, true);
      body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
      body.setLinvel({ x: wreck.vx, y: 0, z: wreck.vz }, true);
    }
    if (wreck.age < 22 && agent.mass > 0.4) {
      wreck.smoke += dt * (wreck.age < 8 ? 3.5 : 1.8);
      if (wreck.smoke > 1) {
        wreck.smoke = 0;
        const nose = wreck.rollTo ? 0 : agent.halfL * 0.75;
        this.onSmoke(mesh.position.x - Math.sin(mesh.rotation.y) * nose, mesh.position.y + 0.8, mesh.position.z - Math.cos(mesh.rotation.y) * nose);
      }
    }
  }

  /** A tall vehicle queueing right behind the player would fill the screen: leave it out while it stands before the lens. */
  clearView(camera: THREE.Vector3, playerX: number, playerZ: number): void {
    for (const agent of this.agents) {
      const { position, rotation } = agent.mesh;
      const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
      let hidden = false;
      for (let t = 0; t <= 0.6 && !hidden; t += 0.15) {
        const dx = camera.x + (playerX - camera.x) * t - position.x;
        const dz = camera.z + (playerZ - camera.z) * t - position.z;
        hidden = camera.y + (1.2 - camera.y) * t < agent.height + 0.4 &&
          Math.abs(dx * cos - dz * sin) < agent.halfW + 0.5 && Math.abs(dx * sin + dz * cos) < agent.halfL + 0.5;
      }
      agent.mesh.visible = !hidden;
    }
  }

  update(dt: number, playerX: number, playerZ: number, heading: number, onPlayerBump?: (intensity: number) => void): void {
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    this.spawnDelay -= dt;
    if (this.spawnDelay <= 0) {
      this.spawnDelay = 1.2;
      this.agents = this.agents.filter((agent) => {
        const { x, z } = agent.mesh.position;
        const far = Math.hypot(x - playerX, z - playerZ);
        const ahead = -(x - playerX) * Math.sin(heading) - (z - playerZ) * Math.cos(heading);
        // A wreck is towed off once nobody is looking
        const gone = agent.wreck && ((agent.wreck.age > 45 && (far > 110 || (ahead < 0 && far > 40))) || agent.wreck.age === Infinity);
        if (far <= 218 && !gone) return true;
        this.release(agent);
        return false;
      });
      if (this.agents.length < this.count + 4) this.fillTraffic(playerX, playerZ, heading, this.agents.length > 0);
    }
    for (let index = this.agents.length - 1; index >= 0; index--) {
      const agent = this.agents[index];
      const { mesh, corridor } = agent;
      if (agent.wreck) {
        this.updateWreck(agent, agent.wreck, dt);
        continue;
      }
      const before = poseAt(corridor, agent.distance);
      const fx = before.dx * agent.direction;
      const fz = before.dz * agent.direction;

      if (agent.stunned > 0 || agent.shoveVx || agent.shoveVz) {
        const slide = Math.hypot(agent.shoveVx, agent.shoveVz);
        const kept = slide > 0 ? Math.max(0, slide - 7 * dt) / slide : 0;
        agent.shoveVx *= kept;
        agent.shoveVz *= kept;
        agent.shoveX = THREE.MathUtils.clamp(agent.shoveX + agent.shoveVx * dt, -4, 4);
        agent.shoveZ = THREE.MathUtils.clamp(agent.shoveZ + agent.shoveVz * dt, -4, 4);
      }
      agent.stunned = Math.max(0, agent.stunned - dt);
      if (agent.stunned === 0 && (agent.shoveX || agent.shoveZ || agent.shoveYaw)) {
        const back = Math.exp(-dt * 0.9);
        agent.shoveX = Math.abs(agent.shoveX) < 0.02 ? 0 : agent.shoveX * back;
        agent.shoveZ = Math.abs(agent.shoveZ) < 0.02 ? 0 : agent.shoveZ * back;
        agent.shoveYaw = Math.abs(agent.shoveYaw) < 0.01 ? 0 : agent.shoveYaw * back;
      }

      let desiredSpeed = agent.stunned > 0 ? 0 : agent.speed;
      const controlled = corridor.lights.find((light) => {
        const until = (light.distance - agent.distance) * agent.direction;
        return until > 4.8 && until < 17 && this.signals?.mustStop(light.id, before.dx, before.dz);
      });
      if (controlled) {
        const toLine = (controlled.distance - agent.distance) * agent.direction - 5.6;
        desiredSpeed = Math.min(desiredSpeed, Math.max(0, toLine * 1.2));
      }
      // Follow whatever is physically in the lane ahead, including vehicles from other mapped road pieces
      let obstructed = false;
      const yieldTo = (x: number, z: number, halfLength: number, halfWidth: number) => {
        const dx = x - mesh.position.x;
        const dz = z - mesh.position.z;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > 20) return;
        if (Math.abs(dx * fz - dz * fx) > agent.halfW + halfWidth + 0.35) return;
        const gap = ahead - agent.halfL - halfLength - 1.6;
        const limit = Math.max(0, gap * 1.15);
        if (limit < 0.5) obstructed = true;
        desiredSpeed = Math.min(desiredSpeed, limit);
      };
      let aside = 0;
      let shut = false;
      for (const other of this.agents) {
        if (other === agent) continue;
        const { x, z } = other.mesh.position;
        if (!other.wreck) {
          if (agent.blockedFor < 7) yieldTo(x, z, other.halfL, other.halfW);
          continue;
        }
        // Around a wreck, on whichever side the road leaves room
        const along = Math.abs(Math.cos(other.mesh.rotation.y - Math.atan2(-fx, -fz)));
        const wide = other.halfW * along + other.halfL * Math.sqrt(1 - along * along);
        const long = other.halfL * along + other.halfW * Math.sqrt(1 - along * along);
        const [dx, dz] = [x - mesh.position.x, z - mesh.position.z];
        const ahead = dx * fx + dz * fz;
        const off = dx * fz - dz * fx;
        const clear = agent.halfW + wide + 0.55;
        if (ahead > -agent.halfL - long - 1 && ahead < 28 && Math.abs(off) < clear + 0.3) {
          const lane = Math.min(2.55, corridor.width * 0.22);
          const room = Math.max(0.5, corridor.width * 0.5 + 1.4 - agent.halfW);
          const ways = [agent.dodge + off - clear, agent.dodge + off + clear].filter((way) => Math.abs(lane + way) <= room);
          if (ways.length) aside = ways.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
          desiredSpeed = Math.min(desiredSpeed, 4.5);
        }
        if (agent.blockedFor >= 7 && corridor.oneWay) continue;
        const free: boolean = obstructed;
        obstructed = false;
        yieldTo(x, z, long, wide);
        shut ||= obstructed;
        obstructed ||= free;
      }
      agent.dodge += THREE.MathUtils.clamp(aside - agent.dodge, -1.6 * dt, 1.6 * dt);
      yieldTo(playerX, playerZ, 2.4, 1);
      // Two vehicles waiting for each other at a junction: one eventually goes
      agent.blockedFor = obstructed ? agent.blockedFor + dt : agent.blockedFor >= 7 && agent.blockedFor < 10 ? agent.blockedFor + dt : 0;
      if (shut && agent.blockedFor > 4 && !corridor.oneWay) {
        // The road is shut: back the way it came
        agent.direction = agent.direction === 1 ? -1 : 1;
        agent.blockedFor = agent.dodge = 0;
      }
      if (agent.blockedFor >= 10) agent.blockedFor = 0;

      const change = desiredSpeed - agent.currentSpeed;
      agent.currentSpeed += THREE.MathUtils.clamp(change * (1 - Math.exp(-dt * 5)), -8.5 * dt, 2.4 * dt);
      agent.distance += dt * agent.currentSpeed * agent.direction;
      if (agent.distance > corridor.length || agent.distance < 0) {
        if (!this.advanceCorridor(agent, fx, fz)) {
          this.release(agent);
          this.agents.splice(index, 1);
          continue;
        }
      }
      this.place(agent, dt, dt <= 0);
      // Without solid bodies (headless use) fall back to a distance check
      if (!agent.body && this.hitCooldown <= 0 &&
          Math.hypot(mesh.position.x - playerX, mesh.position.z - playerZ) < agent.radius + 1.25) {
        this.hitCooldown = 0.9;
        onPlayerBump?.(agent.radius > 2 ? 1.4 : 0.75);
      }
    }
  }
}

const finer = new TessellateModifier(0.45, 5);

/** Separation of two oriented rectangles (negative = overlapping), by the separating-axis test. */
function boxGap(
  ax: number, az: number, aYaw: number, aHalfW: number, aHalfL: number,
  bx: number, bz: number, bYaw: number, bHalfW: number, bHalfL: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  let gap = -Infinity;
  for (const yaw of [aYaw, aYaw + Math.PI / 2, bYaw, bYaw + Math.PI / 2]) {
    const ux = Math.cos(yaw);
    const uz = -Math.sin(yaw);
    const reach = (own: number, halfW: number, halfL: number) =>
      Math.abs(Math.cos(own - yaw)) * halfW + Math.abs(Math.sin(own - yaw)) * halfL;
    gap = Math.max(gap, Math.abs(dx * ux + dz * uz) - reach(aYaw, aHalfW, aHalfL) - reach(bYaw, bHalfW, bHalfL));
  }
  return gap;
}
