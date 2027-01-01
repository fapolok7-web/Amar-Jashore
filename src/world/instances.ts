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
  constructor(private readonly obstacles?: ObstacleIndex, private readonly solid?: RegExp) {}

  add(
    key: string, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, w: number, h: number, d: number,
    yaw = 0, tint?: THREE.ColorRepresentation, pitch = 0, roll = 0,
  ): void {
    if (this.obstacles && this.solid?.test(key) && y - h * 0.5 < 1.0 && y + h * 0.5 > 0.45) {
      if (Math.abs(w - d) < 0.02 && w < 0.5) this.obstacles.addPost(x, z, w * 0.5, y + h * 0.5);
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
