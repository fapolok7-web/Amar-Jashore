import * as THREE from 'three';
import type { ObstacleIndex } from './obstacles';

interface InstanceSet {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Sixteen numbers for each piece, and its tint. */
  matrices: number[];
  tints: (THREE.ColorRepresentation | undefined)[];
}

export class StreetInstances {
  private readonly chunks = new Map<string, Map<string, InstanceSet>>();
  private readonly dummy = new THREE.Object3D();

  /** Parts whose name matches `solid` and that stand at bumper height also become collision obstacles. */
  constructor(private readonly obstacles?: ObstacleIndex, private readonly solid?: RegExp, /** Of the solid ones, those a car can knock over. */ private readonly weak?: RegExp) {}

  add(
    key: string, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, w: number, h: number, d: number,
    yaw = 0, tint?: THREE.ColorRepresentation, pitch = 0, roll = 0,
  ): void {
    if (this.obstacles && this.solid?.test(key) && y - h * 0.5 < 1.0 && y + h * 0.5 > 0.45) {
      if (Math.abs(w - d) < 0.02 && w < 0.5) this.obstacles.addPost(x, z, w * 0.5, y + h * 0.5, this.weak?.test(key) ? 'post' : undefined);
      else this.obstacles.addBox(x, z, w, d, yaw, y + h * 0.5);
    }
    const cell = `${Math.floor(x / 160)},${Math.floor(z / 160)}`;
    let bucket = this.chunks.get(cell);
    if (!bucket) {
      bucket = new Map();
      this.chunks.set(cell, bucket);
    }
    const sharedBatch = `${geometry.id}/${material.uuid}`;
    let set = bucket.get(sharedBatch);
    if (!set) {
      set = { name: key, geometry, material, matrices: [], tints: [] };
      bucket.set(sharedBatch, set);
    }
    const dummy = this.dummy;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(pitch, yaw, roll, 'YXZ');
    dummy.updateMatrix();
    const m = dummy.matrix.elements;
    for (let i = 0; i < 16; i++) set.matrices.push(m[i]);
    set.tints.push(tint);
  }

  build(name: string): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    const color = new THREE.Color();
    for (const bucket of this.chunks.values()) {
      for (const set of bucket.values()) {
        const mesh = new THREE.InstancedMesh(set.geometry, set.material, set.tints.length);
        mesh.name = set.name;
        mesh.instanceMatrix.array.set(set.matrices);
        set.tints.forEach((tint, i) => { if (tint !== undefined) mesh.setColorAt(i, color.set(tint)); });
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    return group;
  }
}

const WHOLE = [1, 1, 1] as const;

export interface Placed { model: Model; x: number; y: number; z: number; yaw: number; scale: readonly [number, number, number]; tint: THREE.ColorRepresentation; gone?: boolean }
interface Model { near: THREE.InstancedMesh; far: THREE.InstancedMesh | null }

/**
 * Detailed things scattered over the whole city, of which only those around the player are drawn: full models close by,
 * plain ones further off, one draw call for each model whatever the number.
 */
export class NearbyModels {
  readonly group = new THREE.Group();
  private readonly models = new Map<string, Model>();
  private readonly items: Placed[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly tone = new THREE.Color();
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastReach = 0;
  /** Everything within reach at the last look round. */
  private close: { range: number; item: Placed }[] = [];

  constructor(name: string, readonly material: THREE.Material, private readonly closeUp = 42) {
    this.group.name = name;
  }

  has(name: string): boolean {
    return this.models.has(name);
  }

  /** Without a `far` model the thing is simply not there from a distance. */
  define(name: string, near: THREE.BufferGeometry, far: THREE.BufferGeometry | null, most = 48): void {
    const make = (geometry: THREE.BufferGeometry, count: number, suffix: string) => {
      const mesh = new THREE.InstancedMesh(geometry, this.material, count);
      mesh.name = name + suffix;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
      mesh.count = 0;
      mesh.frustumCulled = false; // refilled around the player
      mesh.receiveShadow = true;
      return mesh;
    };
    this.models.set(name, { near: make(near, most, ''), far: far && make(far, most * 3, ' far') });
  }

  add(name: string, x: number, y: number, z: number, yaw: number, scale: readonly [number, number, number] = WHOLE, tint: THREE.ColorRepresentation = 0xffffff): Placed {
    const item: Placed = { model: this.models.get(name)!, x, y, z, yaw, scale, tint }; // there are tens of thousands: no matrices until needed
    this.items.push(item);
    return item;
  }

  /** Takes something out of the scene, or puts it back. */
  setGone(item: Placed, gone: boolean): void {
    item.gone = gone;
    this.lastX = Infinity;
  }

  /** What stands within `range` of a point near the player. */
  around(x: number, z: number, range: number): Placed[] {
    return this.close.flatMap(({ item }) => (!item.gone && Math.hypot(item.x - x, item.z - z) < range ? [item] : []));
  }

  update(x: number, z: number, reach: number, shadows: boolean): void {
    if (this.lastReach === reach && Math.hypot(this.lastX - x, this.lastZ - z) < 8) return;
    [this.lastX, this.lastZ, this.lastReach] = [x, z, reach];
    const close = this.close = [] as { range: number; item: Placed }[];
    for (const item of this.items) {
      const range = Math.hypot(item.x - x, item.z - z);
      if (range < reach && !item.gone) close.push({ range, item });
    }
    close.sort((a, b) => a.range - b.range); // should a model run out of places, the farthest go without
    const used = new Map<THREE.InstancedMesh, number>();
    for (const { range, item } of close) {
      const { near, far } = item.model;
      const mesh = range > this.closeUp || (used.get(near) ?? 0) >= near.instanceMatrix.count ? far : near;
      if (!mesh) continue;
      const slot = used.get(mesh) ?? 0;
      if (slot >= mesh.instanceMatrix.count) continue;
      const { dummy } = this;
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(slot, dummy.matrix);
      mesh.setColorAt(slot, this.tone.set(item.tint));
      used.set(mesh, slot + 1);
    }
    this.group.clear();
    for (const [mesh, count] of used) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.castShadow = shadows && !mesh.name.endsWith(' far');
      this.group.add(mesh);
    }
  }
}

/** Layers whose far pieces are currently taken out of the scene, with everything they own. */
const layers = new WeakMap<THREE.Object3D, THREE.Object3D[]>();

/**
 * Leaves only the pieces that pass `near` in a layer. Hiding is not enough: the renderer still walks every hidden
 * object each frame, and the city has tens of thousands.
 */
export function keepNear(group: THREE.Object3D, near: (piece: THREE.Object3D) => boolean): void {
  let all = layers.get(group);
  if (!all) {
    group.updateWorldMatrix(true, true); // pieces that come back later keep the place they were built in
    layers.set(group, all = group.children);
  }
  group.children = all.filter(near);
}

/** For a layer that never moves: its positions are worked out once instead of every frame. */
export function freeze(group: THREE.Object3D): void {
  group.updateWorldMatrix(true, true);
  group.updateMatrixWorld = () => {};
}

export function restrictInstances(group: THREE.Group, x: number, z: number, distance: number): void {
  const limit = distance ** 2;
  keepNear(group, (child) => {
    const bounds = (child as THREE.InstancedMesh).boundingSphere;
    if (!bounds) return true;
    const dx = Math.max(0, Math.abs(bounds.center.x - x) - bounds.radius);
    const dz = Math.max(0, Math.abs(bounds.center.z - z) - bounds.radius);
    return dx * dx + dz * dz <= limit;
  });
}

/** Cuts one city-wide mesh into square tiles, so each frame only submits the ground near the camera. */
export function tileMesh(mesh: THREE.Mesh, size = 260): THREE.Group {
  const source = mesh.geometry;
  const index = source.index!;
  const position = source.getAttribute('position');
  const tiles = new Map<string, number[]>();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const key = `${Math.floor(position.getX(a) / size)},${Math.floor(position.getZ(a) / size)}`;
    const tile = tiles.get(key) ?? [];
    if (!tile.length) tiles.set(key, tile);
    tile.push(a, index.getX(i + 1), index.getX(i + 2));
  }
  const group = new THREE.Group();
  group.name = mesh.name;
  /** The corner's number in the tile being cut, or -1. */
  const remap = new Int32Array(position.count).fill(-1);
  for (const vertices of tiles.values()) {
    const used: number[] = [];
    const indices = vertices.map((v) => {
      if (remap[v] < 0) remap[v] = used.push(v) - 1;
      return remap[v];
    });
    for (const v of used) remap[v] = -1;
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(source.attributes)) {
      const width = attribute.itemSize;
      const data = new Float32Array(used.length * width);
      for (let to = 0; to < used.length; to++) for (let k = 0; k < width; k++) data[to * width + k] = attribute.getComponent(used[to], k);
      geometry.setAttribute(name, new THREE.BufferAttribute(data, width));
    }
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const tile = new THREE.Mesh(geometry, mesh.material);
    tile.name = mesh.name;
    tile.receiveShadow = mesh.receiveShadow;
    tile.renderOrder = mesh.renderOrder;
    group.add(tile);
  }
  source.dispose();
  return group;
}

export function restrictTiles(group: THREE.Group, x: number, z: number, distance: number): void {
  keepNear(group, (child) => {
    const bounds = (child as THREE.Mesh).geometry.boundingSphere;
    return !bounds || Math.hypot(bounds.center.x - x, bounds.center.z - z) - bounds.radius < distance;
  });
}
