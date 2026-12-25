import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  resolveColorHex,
  type GraphicsQuality,
  type PaintFinish,
  type WheelFinish,
} from '../store/save';
import type { VehicleSpec } from './vehicle';
import { decodeModel, type MergedPart, type PreparedModel } from './bakedModel';
import { buildAfterburners } from './aircraft';
import { buildBusWheel, buildDriverArea, type CockpitSpec } from './cockpit';

export interface GlbModelConfig {
  url: string;
  mtlUrl?: string;
  rotationYDeg?: number;
  scaleMultiplier?: number;
  yOffset?: number;
  paintMaterials?: string[];
  /** Factory colour printed into the paint picture. It gives way to the chosen paint; badges and stripes stay. */
  paintMapBase?: string;
  wheelMaterials?: string[];
  glassMaterials?: string[];
  wheelNodes?: string[];
  /** The rims share materials with the bodywork, so the wheels are found by the shape of their tyres instead. */
  wheelsByShape?: boolean;
  /** Pieces that come and go on their own (landing gear, canopy): source node name to the name they are found by. */
  moving?: Record<string, string>;
  maxTexture?: number;
  /** The same model made ready by scripts/bake-vehicles.html. */
  baked?: string;
}

export interface GlbManifest {
  models: Record<string, GlbModelConfig>;
}

export interface GlbBuiltVehicle {
  group: THREE.Group;
  /** Everything above the axles; tilted by the suspension. */
  body: THREE.Object3D;
  /** Spinning wheel nodes (rotation.x). */
  wheels: THREE.Object3D[];
  /** Steering pivots of the front axle (rotation.y). */
  frontWheels: THREE.Object3D[];
  wheelRadius: number;
  /** Spins about its own Z axis with the steering; null if the cabin has none. */
  steeringWheel: THREE.Object3D | null;
  /** Opaque body materials that light up softly while the camera sits inside. */
  cabinMaterials: CabinMaterial[];
}

export interface CabinMaterial {
  material: THREE.MeshStandardMaterial;
  tint: THREE.Color;
}

/** Turns geometry around the steering hub into the wheel's own space: hub at the origin, rim facing +Z. */
function steeringFrame(wheel: CockpitSpec['wheel']): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationX(-wheel.lean).setPosition(...wheel.center);
}

/** Splits a triangle soup into the part inside the steering wheel's disc and the rest. */
function cutSteering(entry: MergedPart, wheel: CockpitSpec['wheel']): { rim: MergedPart | null; rest: MergedPart | null } {
  const position = entry.geometry.getAttribute('position');
  const toWheel = steeringFrame(wheel).invert();
  const point = new THREE.Vector3();
  const inside: number[] = [];
  const outside: number[] = [];
  for (let triangle = 0; triangle < position.count / 3; triangle++) {
    let within = true;
    for (let k = 0; k < 3 && within; k++) {
      point.fromBufferAttribute(position, triangle * 3 + k);
      if (Math.abs(point.y - wheel.center[1]) > 0.4 || Math.abs(point.z - wheel.center[2]) > 0.4) within = false;
      else {
        point.applyMatrix4(toWheel);
        within = Math.hypot(point.x, point.y) < wheel.radius && point.z > -0.075 && point.z < 0.13;
      }
    }
    (within ? inside : outside).push(triangle);
  }
  if (!inside.length) return { rim: null, rest: entry };
  const none = new THREE.Vector3();
  const rim = pickTriangles(entry.geometry, inside, none);
  rim.applyMatrix4(toWheel);
  return {
    rim: { ...entry, geometry: rim },
    rest: outside.length ? { ...entry, geometry: pickTriangles(entry.geometry, outside, none) } : null,
  };
}

const PAINT_HINT = /paint|body|chassis|carpaint|exterior|hood|door|fender|bumper|roof|spoiler/i;
const GLASS_HINT = /glass|window|windshield|windscreen|canopy_glass|visor/i;
const WHEEL_MAT_HINT = /rim|alloy|wheel_metal|spoke|hub/i;
const WHEEL_PART_HINT = /tire|tyre|rim_|^rim|wheel|hub|bolt/i;
/** Parts that sit at the wheel but must not spin with it. */
const WHEEL_STATIC_HINT = /caliper|brake|breaks|steering/i;

/** Copies one material group of a mesh as a plain float position/normal/uv triangle soup in model space. */
function extractTriangles(mesh: THREE.Mesh, group: { start: number; count: number } | null): THREE.BufferGeometry | null {
  const source = mesh.geometry;
  const position = source.getAttribute('position');
  if (!position) return null;
  const normal = source.getAttribute('normal');
  const uv = source.getAttribute('uv');
  const index = source.index;
  const total = index ? index.count : position.count;
  const start = group ? group.start : 0;
  const count = Math.floor(Math.min(total - start, group ? group.count : total) / 3) * 3;
  if (count < 3) return null;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const mirrored = mesh.matrixWorld.determinant() < 0;
  for (let i = 0; i < count; i++) {
    // A mirrored node flips triangle winding, so swap two corners back
    const corner = mirrored ? i - (i % 3) + [0, 2, 1][i % 3] : i;
    const k = index ? index.getX(start + corner) : start + corner;
    v.fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld).toArray(positions, i * 3);
    if (normal) v.fromBufferAttribute(normal, k).applyMatrix3(normalMatrix).normalize().toArray(normals, i * 3);
    if (uv) {
      uvs[i * 2] = uv.getX(k);
      uvs[i * 2 + 1] = uv.getY(k);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (!normal) out.computeVertexNormals();
  return out;
}

function pickTriangles(source: THREE.BufferGeometry, triangles: number[], offset: THREE.Vector3): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const attribute = source.getAttribute(name) as THREE.BufferAttribute;
    const size = attribute.itemSize;
    const data = new Float32Array(triangles.length * 3 * size);
    triangles.forEach((triangle, i) => {
      data.set((attribute.array as Float32Array).subarray(triangle * 3 * size, (triangle + 1) * 3 * size), i * 3 * size);
    });
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  out.translate(-offset.x, -offset.y, -offset.z);
  return out;
}

const casters = new WeakMap<PreparedModel, THREE.BufferGeometry>();

/**
 * One coarse shell that stands in for the whole vehicle in the shadow pass, which runs every frame. Corners closer than
 * a shadow texel are merged, so it has a few percent of the triangles and takes a single draw call.
 */
function shadowCaster(model: PreparedModel, styled: (part: MergedPart) => THREE.Material): THREE.Mesh {
  const solid = model.body.filter((part) => !styled(part).transparent);
  let geometry = casters.get(model);
  if (!geometry) {
    const GRID = 0.045;
    const points: number[] = [];
    const index: number[] = [];
    const cells = new Map<number, number>();
    const seen = new Set<number>();
    const add = (source: THREE.BufferGeometry, offset?: THREE.Vector3) => {
      const position = source.getAttribute('position');
      const corner = new Uint32Array(position.count);
      for (let i = 0; i < position.count; i++) {
        const x = Math.round((position.getX(i) + (offset?.x ?? 0)) / GRID);
        const y = Math.round((position.getY(i) + (offset?.y ?? 0)) / GRID);
        const z = Math.round((position.getZ(i) + (offset?.z ?? 0)) / GRID);
        const key = ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
        let id = cells.get(key);
        if (id === undefined) {
          cells.set(key, id = points.length / 3);
          points.push(x * GRID, y * GRID, z * GRID);
        }
        corner[i] = id;
      }
      for (let i = 0; i < source.index!.count; i += 3) {
        const [a, b, c] = [corner[source.index!.getX(i)], corner[source.index!.getX(i + 1)], corner[source.index!.getX(i + 2)]];
        if (a === b || b === c || c === a) continue;
        const low = Math.min(a, b, c);
        const [m, n] = low === a ? [b, c] : low === b ? [c, a] : [a, b];
        const key = (low * 131072 + m) * 131072 + n;
        if (seen.has(key)) continue;
        seen.add(key);
        index.push(a, b, c);
      }
    };
    const whole = new THREE.Box3();
    for (const { geometry: part } of solid) {
      if (!part.boundingBox) part.computeBoundingBox();
      whole.union(part.boundingBox!);
    }
    const size = whole.getSize(new THREE.Vector3());
    const span = new THREE.Vector3();
    // Only what reaches the outside of the vehicle can shape its shadow
    for (const { geometry: part } of solid) if (part.boundingBox!.getSize(span).x > size.x * 0.84 && span.z > size.z * 0.8) add(part);
    for (const wheel of model.wheels) for (const part of wheel.parts) add(part.geometry, wheel.center);
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    geometry.setDrawRange(0, 0);
    casters.set(model, geometry);
  }
  // It borrows a body material, so no shader is made for it, and has nothing to draw outside the shadow pass
  const caster = new THREE.Mesh(geometry, styled(solid.reduce((a, b) => (b.geometry.index!.count > a.geometry.index!.count ? b : a))));
  caster.name = 'Shadow shell';
  caster.castShadow = true;
  caster.onBeforeShadow = () => geometry.setDrawRange(0, Infinity);
  caster.onAfterShadow = () => geometry.setDrawRange(0, 0);
  return caster;
}

interface Island { triangles: number[]; box: THREE.Box3 }

/** Splits a triangle soup into the pieces that hang together. */
function islands(geometry: THREE.BufferGeometry): Island[] {
  const position = geometry.getAttribute('position');
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const find = (a: number) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const corner = new Int32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const key = `${Math.round(position.getX(i) * 2000)},${Math.round(position.getY(i) * 2000)},${Math.round(position.getZ(i) * 2000)}`;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, id = parent.length);
      parent.push(id);
    }
    corner[i] = id;
  }
  for (let i = 0; i < position.count; i += 3) {
    parent[find(corner[i + 1])] = find(corner[i]);
    parent[find(corner[i + 2])] = find(corner[i]);
  }
  const found = new Map<number, Island>();
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    const root = find(corner[i]);
    let island = found.get(root);
    if (!island) found.set(root, island = { triangles: [], box: new THREE.Box3() });
    island.triangles.push(i / 3);
    for (let k = 0; k < 3; k++) island.box.expandByPoint(point.fromBufferAttribute(position, i + k));
  }
  return [...found.values()];
}

/** Finds the tyres, then takes everything that sits inside them and turns with the axle: rims, discs, hub caps and bolts. */
function cutWheels(wheelEntries: MergedPart[], bodyEntries: MergedPart[], limit: number): {
  wheels: { center: THREE.Vector3; radius: number; front: boolean; entries: MergedPart[] }[];
  body: MergedPart[];
} {
  const all = [...wheelEntries, ...bodyEntries].map((entry, i) => ({ entry, wheelish: i < wheelEntries.length, pieces: islands(entry.geometry) }));
  const wheels: { box: THREE.Box3; entries: MergedPart[] }[] = [];
  for (const { wheelish, pieces } of all) {
    if (!wheelish) continue;
    for (const { box } of pieces) {
      const height = box.max.y - box.min.y;
      const length = box.max.z - box.min.z;
      // A tyre is round, big and stands on the road
      if (height < 0.5 || height / 2 > limit || Math.abs(height - length) > height * 0.1 || box.min.y > 0.15 || box.max.x - box.min.x > 0.6) continue;
      const twin = wheels.find((wheel) => wheel.box.min.x * box.min.x > 0 &&
        Math.abs(wheel.box.min.z + wheel.box.max.z - box.min.z - box.max.z) < 0.2);
      if (twin) twin.box.union(box);
      else wheels.push({ box: box.clone(), entries: [] });
    }
  }
  const body: MergedPart[] = [];
  for (const { entry, wheelish, pieces } of all) {
    const rest: number[] = [];
    const taken = new Map<(typeof wheels)[number], number[]>();
    for (const { triangles, box } of pieces) {
      const wheel = wheels.find(({ box: tyre }) => {
        const radius = (tyre.max.y - tyre.min.y) / 2;
        const y = (tyre.min.y + tyre.max.y) / 2;
        const z = (tyre.min.z + tyre.max.z) / 2;
        const off = Math.hypot((box.min.y + box.max.y) / 2 - y, (box.min.z + box.max.z) / 2 - z);
        return box.min.x > tyre.min.x - 0.08 && box.max.x < tyre.max.x + 0.08 && box.min.y > tyre.min.y - 0.01 && box.max.y < tyre.max.y + 0.01 &&
          box.min.z > tyre.min.z - 0.01 && box.max.z < tyre.max.z + 0.01 &&
          // Brake calipers sit off the axle and stay where they are
          off < radius * (wheelish ? 1 : 0.22);
      });
      if (wheel) taken.set(wheel, [...(taken.get(wheel) ?? []), ...triangles]);
      else for (const triangle of triangles) rest.push(triangle);
    }
    for (const [wheel, triangles] of taken) wheel.entries.push({ ...entry, geometry: pickTriangles(entry.geometry, triangles, wheel.box.getCenter(new THREE.Vector3())) });
    if (rest.length) body.push(taken.size ? { ...entry, geometry: pickTriangles(entry.geometry, rest, new THREE.Vector3()) } : entry);
  }
  return {
    body,
    wheels: wheels.map(({ box, entries }) => {
      const center = box.getCenter(new THREE.Vector3());
      return { center, radius: (box.max.y - box.min.y) / 2, front: center.z < 0, entries };
    }),
  };
}

/** Merges soups that share a material into one indexed geometry. */
function mergeParts(entries: MergedPart[], apart: readonly string[] = []): MergedPart[] {
  if (apart.length) {
    return [undefined, ...apart].flatMap((name) => mergeParts(entries.filter((entry) => (apart.includes(entry.nodeName) ? entry.nodeName : undefined) === name)));
  }
  const byMaterial = new Map<THREE.Material, MergedPart[]>();
  for (const entry of entries) {
    const list = byMaterial.get(entry.material);
    if (list) list.push(entry);
    else byMaterial.set(entry.material, [entry]);
  }
  const parts: MergedPart[] = [];
  for (const [material, list] of byMaterial) {
    const merged = list.length === 1 ? list[0].geometry : mergeGeometries(list.map((entry) => entry.geometry));
    if (!merged) continue;
    parts.push({ geometry: mergeVertices(merged, 1e-4), material, nodeName: list[0].nodeName });
  }
  return parts;
}
const IGNORE_PAINT_HINT = /glass|window|tire|tyre|rubber|black|trim|grille|interior|seat|dash|light|lamp|lens|exhaust|brake|caliper|plate|badge|mirror_glass|chrome/i;

function rimMaterialProps(wheelFinish: WheelFinish): { color: number; roughness: number; metalness: number } {
  switch (wheelFinish) {
    case 'silver':
      return { color: 0xe2e6ea, roughness: 0.16, metalness: 0.90 };
    case 'bronze':
      return { color: 0x9c7744, roughness: 0.28, metalness: 0.82 };
    case 'graphite':
      return { color: 0x3b4149, roughness: 0.26, metalness: 0.80 };
    case 'factory':
    default:
      return { color: 0xc5cad0, roughness: 0.20, metalness: 0.84 };
  }
}

function repaint(material: THREE.Material, factoryColor: string): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.factoryColor = { value: new THREE.Color(factoryColor) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 factoryColor;')
      .replace('#include <map_fragment>', `
        vec3 printed = texture2D(map, vMapUv).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, printed, smoothstep(0.03, 0.1, distance(printed, factoryColor)));
      `);
  };
  material.customProgramCacheKey = () => 'repaint';
}

export class GlbVehicleLibrary {
  private readonly loader = new GLTFLoader();
  private manifest: GlbManifest = { models: {} };
  /** Models ready to build from, by source url. */
  private readonly ready = new Map<string, PreparedModel>();
  private readonly loading = new Map<string, Promise<boolean>>();
  private readonly customFileConfigs = new Map<string, { objectUrl: string; config: GlbModelConfig }>();
  private manifestLoaded = false;

  async loadManifest(): Promise<void> {
    if (this.manifestLoaded) return;
    this.manifestLoaded = true;
    try {
      const res = await fetch('/assets/models/manifest.json');
      if (!res.ok) return;
      const json = (await res.json()) as Partial<GlbManifest>;
      if (json && json.models && typeof json.models === 'object') {
        this.manifest = { models: { ...json.models } };
      }
    } catch {
      // Optional manifest; silently fall back to procedural models
    }
  }

  getConfig(vehicleId: string): GlbModelConfig | null {
    const custom = this.customFileConfigs.get(vehicleId);
    if (custom) return custom.config;
    return this.manifest.models[vehicleId] ?? null;
  }

  /** True for a model the player imported, whose cabin layout is unknown. */
  isCustom(vehicleId: string): boolean {
    return this.customFileConfigs.has(vehicleId);
  }

  hasModel(vehicleId: string): boolean {
    return this.getConfig(vehicleId) !== null;
  }

  listConfiguredIds(): string[] {
    return Array.from(
      new Set([
        ...Object.keys(this.manifest.models),
        ...this.customFileConfigs.keys(),
      ]),
    );
  }

  /** True once buildInstance can make this vehicle without waiting. */
  isReady(vehicleId: string): boolean {
    const cfg = this.getConfig(vehicleId);
    return cfg !== null && this.ready.has(cfg.url);
  }

  /** Resolves to whether the model is ready to build. */
  load(spec: VehicleSpec): Promise<boolean> {
    const cfg = this.getConfig(spec.id);
    if (!cfg) return Promise.resolve(false);
    if (this.ready.has(cfg.url)) return Promise.resolve(true);
    let pending = this.loading.get(cfg.url);
    if (!pending) {
      pending = (async () => {
        const model = await this.loadBaked(spec, cfg) ?? await this.loadSource(spec);
        this.loading.delete(cfg.url);
        if (model) this.ready.set(cfg.url, model);
        return model !== null;
      })();
      this.loading.set(cfg.url, pending);
    }
    return pending;
  }

  /** Everything besides the source file that shapes a prepared model. */
  bakeKey(spec: VehicleSpec): string {
    const { baked: _baked, paintMapBase: _base, ...cfg } = this.getConfig(spec.id) ?? { url: '' };
    return JSON.stringify([cfg, spec.halfLength, spec.height, spec.cockpit?.wheel, spec.cockpit?.openWindow]);
  }

  private async loadBaked(spec: VehicleSpec, cfg: GlbModelConfig): Promise<PreparedModel | null> {
    if (!cfg.baked) return null;
    try {
      const response = await fetch(cfg.baked).catch(() => fetch(cfg.baked!)); // one more try after a dropped connection
      const model = response.ok ? await decodeModel(await response.arrayBuffer(), this.bakeKey(spec)) : null;
      if (!model) console.warn(`[GlbVehicleLibrary] ${cfg.baked} is out of date; opening the original model instead.`);
      return model;
    } catch (err) {
      console.warn(`[GlbVehicleLibrary] Could not read ${cfg.baked}; opening the original model instead.`, err);
      return null;
    }
  }

  /** Opens the original model file and prepares it. */
  async loadSource(spec: VehicleSpec): Promise<PreparedModel | null> {
    const cfg = this.getConfig(spec.id);
    if (!cfg) return null;
    try {
      const lowerUrl = cfg.url.toLowerCase();
      let scene: THREE.Object3D;
      if (lowerUrl.endsWith('.fbx')) {
        scene = await new FBXLoader().loadAsync(cfg.url);
      } else if (lowerUrl.endsWith('.obj')) {
        const objLoader = new OBJLoader();
        if (cfg.mtlUrl) {
          const mtlLoader = new MTLLoader();
          const lastSlash = cfg.mtlUrl.lastIndexOf('/');
          if (lastSlash >= 0) mtlLoader.setResourcePath(cfg.mtlUrl.slice(0, lastSlash + 1));
          const materials = await mtlLoader.loadAsync(cfg.mtlUrl);
          materials.preload();
          objLoader.setMaterials(materials);
        }
        scene = await objLoader.loadAsync(cfg.url);
      } else {
        scene = (await this.loader.loadAsync(cfg.url)).scene;
      }
      return this.prepare(scene, spec, cfg);
    } catch (err) {
      console.warn(`[GlbVehicleLibrary] Failed to load model for "${spec.id}" from ${cfg.url}:`, err);
      return null;
    }
  }

  async importLocalFile(vehicleId: string, file: File): Promise<boolean> {
    const prev = this.customFileConfigs.get(vehicleId);
    if (prev) {
      this.ready.delete(prev.objectUrl);
      URL.revokeObjectURL(prev.objectUrl);
      this.customFileConfigs.delete(vehicleId);
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      await this.loader.loadAsync(objectUrl); // rejects files that are not a model
      this.customFileConfigs.set(vehicleId, {
        objectUrl,
        config: {
          url: objectUrl,
          rotationYDeg: 0,
          scaleMultiplier: 1.0,
        },
      });
      return true;
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      console.warn('[GlbVehicleLibrary] Invalid local GLB/GLTF file:', err);
      return false;
    }
  }

  clearCustomFile(vehicleId: string): void {
    const prev = this.customFileConfigs.get(vehicleId);
    if (!prev) return;
    this.ready.delete(prev.objectUrl);
    URL.revokeObjectURL(prev.objectUrl);
    this.customFileConfigs.delete(vehicleId);
  }

  /**
   * Bakes a downloaded model once: scaled to the vehicle, grounded, merged per material (a car drops from
   * 40-180 draw calls to about 25) and with each wheel cut out around its own axle so it spins in place.
   */
  private prepare(scene: THREE.Object3D, spec: VehicleSpec, cfg: GlbModelConfig): PreparedModel {
    const root = new THREE.Group();
    root.add(scene);
    root.rotation.y = ((cfg.rotationYDeg ?? 0) * Math.PI) / 180;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = ((spec.halfLength * 2) / Math.max(size.x, size.z, 0.001)) * (cfg.scaleMultiplier ?? 1);
    root.scale.setScalar(scale);
    root.position.set(
      -((box.min.x + box.max.x) / 2) * scale,
      -box.min.y * scale + (cfg.yOffset ?? 0),
      -((box.min.z + box.max.z) / 2) * scale,
    );
    root.updateMatrixWorld(true);

    const wheelMaterials = new Set((cfg.wheelMaterials ?? []).map((name) => name.toLowerCase()));
    const bodyEntries: MergedPart[] = [];
    const wheelEntries: MergedPart[] = [];
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const multi = Array.isArray(object.material);
      const materials: THREE.Material[] = multi ? object.material : [object.material];
      const groups = multi && object.geometry.groups.length ? object.geometry.groups : [null];
      for (const group of groups) {
        const material = materials[group?.materialIndex ?? 0] ?? materials[0];
        const geometry = extractTriangles(object, group);
        if (!geometry || !material) continue;
        const nodeName = cfg.moving?.[object.name.toLowerCase()] ?? object.name.toLowerCase();
        const materialName = material.name.toLowerCase();
        const isWheel = !WHEEL_STATIC_HINT.test(`${nodeName} ${materialName}`) &&
          (wheelMaterials.has(materialName) || WHEEL_PART_HINT.test(materialName) || WHEEL_PART_HINT.test(nodeName));
        (isWheel ? wheelEntries : bodyEntries).push({ geometry, material, nodeName });
      }
    });

    // Split wheel triangles by corner of the car. Anything that is not wheel-shaped goes back to the body.
    const wheels: PreparedModel['wheels'] = [];
    const leftover: MergedPart[] = [];
    const corners = new Map<string, { entry: MergedPart; triangles: number[]; box: THREE.Box3 }[]>();
    const point = new THREE.Vector3();
    for (const entry of wheelEntries) {
      const position = entry.geometry.getAttribute('position');
      const buckets = new Map<string, { triangles: number[]; box: THREE.Box3 }>();
      for (let triangle = 0; triangle < position.count / 3; triangle++) {
        let x = 0;
        let z = 0;
        for (let k = 0; k < 3; k++) {
          x += position.getX(triangle * 3 + k);
          z += position.getZ(triangle * 3 + k);
        }
        const id = `${x < 0 ? 'L' : 'R'}${z < 0 ? 'F' : 'B'}`;
        let bucket = buckets.get(id);
        if (!bucket) {
          bucket = { triangles: [], box: new THREE.Box3() };
          buckets.set(id, bucket);
        }
        bucket.triangles.push(triangle);
        for (let k = 0; k < 3; k++) bucket.box.expandByPoint(point.fromBufferAttribute(position, triangle * 3 + k));
      }
      for (const [id, bucket] of buckets) {
        const list = corners.get(id) ?? [];
        list.push({ entry, ...bucket });
        corners.set(id, list);
      }
    }
    const limit = Math.min(0.75, spec.height * 0.36);
    if (cfg.wheelsByShape) {
      const cut = cutWheels(wheelEntries, bodyEntries, limit);
      wheels.push(...cut.wheels.map(({ entries, ...wheel }) => ({ ...wheel, parts: mergeParts(entries) })));
      bodyEntries.splice(0, bodyEntries.length, ...cut.body);
      corners.clear();
    }
    for (const [id, list] of corners) {
      const usable = list.filter(({ box: b }) => (b.max.y - b.min.y) * 0.5 <= limit && (b.max.z - b.min.z) * 0.5 <= limit);
      const bounds = usable.reduce((all, { box: b }) => all.union(b), new THREE.Box3());
      const height = bounds.max.y - bounds.min.y;
      const length = bounds.max.z - bounds.min.z;
      const round = usable.length > 0 && height > 0.3 && height * 0.5 <= limit && Math.abs(height - length) < height * 0.16;
      for (const item of list) {
        if (round && usable.includes(item)) continue;
        leftover.push({ ...item.entry, geometry: pickTriangles(item.entry.geometry, item.triangles, new THREE.Vector3()) });
      }
      if (!round) continue;
      const center = bounds.getCenter(new THREE.Vector3());
      wheels.push({
        center, radius: height * 0.5, front: id.endsWith('F'),
        parts: mergeParts(usable.map(({ entry, triangles }) => ({
          ...entry, geometry: pickTriangles(entry.geometry, triangles, center),
        }))),
      });
    }
    let bodySoup = [...bodyEntries, ...leftover];
    const steeringSoup: MergedPart[] = [];
    const rig = this.isCustom(spec.id) ? undefined : spec.cockpit?.wheel;
    if (rig && !rig.build) {
      bodySoup = bodySoup.flatMap((entry) => {
        const { rim, rest } = cutSteering(entry, rig);
        if (rim) steeringSoup.push(rim);
        return rest ? [rest] : [];
      });
    }
    const blind = this.isCustom(spec.id) ? undefined : spec.cockpit?.openWindow;
    if (blind) {
      const area = new THREE.Box3(new THREE.Vector3(...blind.min), new THREE.Vector3(...blind.max));
      bodySoup = bodySoup.map((entry) => {
        if (entry.material.name !== blind.material) return entry;
        const position = entry.geometry.getAttribute('position');
        const keep: number[] = [];
        for (let triangle = 0; triangle < position.count / 3; triangle++) {
          let inside = 0;
          for (let k = 0; k < 3; k++) if (area.containsPoint(point.fromBufferAttribute(position, triangle * 3 + k))) inside++;
          if (inside < 3) keep.push(triangle);
        }
        return { ...entry, geometry: pickTriangles(entry.geometry, keep, new THREE.Vector3()) };
      });
    }
    return { body: mergeParts(bodySoup, Object.values(cfg.moving ?? {})), steering: mergeParts(steeringSoup), wheels };
  }

  /** Only for a vehicle that isReady. */
  buildInstance(
    spec: VehicleSpec,
    colorOrId: string,
    finish: PaintFinish,
    wheelFinish: WheelFinish,
    graphicsQuality: GraphicsQuality,
  ): GlbBuiltVehicle {
    const cfg = this.getConfig(spec.id) ?? { url: '' };
    const model = this.ready.get(cfg.url)!;
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const paintSet = new Set((cfg.paintMaterials ?? []).map((n) => n.toLowerCase()));
    const wheelMatSet = new Set((cfg.wheelMaterials ?? []).map((n) => n.toLowerCase()));
    const glassMatSet = new Set((cfg.glassMaterials ?? []).map((n) => n.toLowerCase()));

    const hex = resolveColorHex(colorOrId);
    const rimProps = rimMaterialProps(wheelFinish);

    const makePaintMat = (base: THREE.Material): THREE.Material => {
      const std = base as THREE.MeshStandardMaterial;
      const preserveMap = std.map ?? null;
      const preserveNormal = std.normalMap ?? null;
      const preserveAo = std.aoMap ?? null;
      const color = new THREE.Color(hex);
      if (graphicsQuality === 'low') {
        return new THREE.MeshStandardMaterial({
          color,
          map: preserveMap,
          normalMap: preserveNormal,
          aoMap: preserveAo,
          roughness: finish === 'satin' ? 0.42 : 0.16,
          metalness: finish === 'pearl' ? 0.52 : 0.36,
        });
      }
      if (finish === 'satin') {
        return new THREE.MeshPhysicalMaterial({
          color,
          map: preserveMap,
          normalMap: preserveNormal,
          aoMap: preserveAo,
          roughness: 0.34,
          metalness: 0.45,
          clearcoat: 0.28,
          clearcoatRoughness: 0.38,
          envMapIntensity: 1.05,
        });
      }
      if (finish === 'pearl') {
        const pearlTint = new THREE.Color(hex).lerp(new THREE.Color(0xfff6e5), 0.7);
        return new THREE.MeshPhysicalMaterial({
          color,
          map: preserveMap,
          normalMap: preserveNormal,
          aoMap: preserveAo,
          roughness: 0.12,
          metalness: 0.56,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          sheen: 0.65,
          sheenRoughness: 0.28,
          sheenColor: pearlTint,
          iridescence: 0.72,
          iridescenceIOR: 1.38,
          envMapIntensity: 1.45,
        });
      }
      return new THREE.MeshPhysicalMaterial({
        color,
        map: preserveMap,
        normalMap: preserveNormal,
        aoMap: preserveAo,
        roughness: 0.10,
        metalness: 0.42,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.35,
      });
    };

    const smokedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1520,
      roughness: 0.04,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.65,
    });

    const wheelMat = new THREE.MeshStandardMaterial({
      color: rimProps.color,
      roughness: rimProps.roughness,
      metalness: rimProps.metalness,
      envMapIntensity: 1.25,
    });

    const materialCache = new Map<THREE.Material, THREE.Material>();
    const styled = ({ material, nodeName }: MergedPart): THREE.Material => {
      const cached = materialCache.get(material);
      if (cached) return cached;
      const matName = (material.name ?? '').toLowerCase();
      const testStr = `${matName} ${nodeName}`;
      let result = material;
      if (glassMatSet.has(matName) || GLASS_HINT.test(matName)) {
        result = smokedGlassMat;
      } else if (wheelFinish !== 'factory' && (wheelMatSet.has(matName) || WHEEL_MAT_HINT.test(matName))) {
        result = wheelMat;
      } else if (paintSet.size ? paintSet.has(matName) : PAINT_HINT.test(testStr) && !IGNORE_PAINT_HINT.test(testStr)) {
        result = makePaintMat(material);
        if (cfg.paintMapBase && (material as THREE.MeshStandardMaterial).map) repaint(result, cfg.paintMapBase);
      }
      materialCache.set(material, result);
      return result;
    };
    const attach = (part: MergedPart, parent: THREE.Object3D) => {
      const mesh = new THREE.Mesh(part.geometry, styled(part));
      mesh.name = part.material.name;
      mesh.userData.part = part.nodeName;
      mesh.receiveShadow = true;
      parent.add(mesh);
    };

    for (const part of model.body) attach(part, body);
    body.add(shadowCaster(model, styled));
    if (spec.kind === 'jet') body.add(buildAfterburners());
    let steeringWheel: THREE.Object3D | null = null;
    const cabin = this.isCustom(spec.id) ? undefined : spec.cockpit;
    if (cabin) {
      const column = new THREE.Group();
      steeringFrame(cabin.wheel).decompose(column.position, column.quaternion, column.scale);
      steeringWheel = cabin.wheel.build ? buildBusWheel(cabin.wheel.radius) : new THREE.Group();
      for (const part of model.steering) attach(part, steeringWheel);
      column.add(steeringWheel);
      body.add(column);
      if (cabin.driverArea) body.add(buildDriverArea(cabin));
    }
    const cabinMaterials = new Map<THREE.Material, CabinMaterial>();
    body.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const material = object.material as THREE.MeshStandardMaterial;
      if (!material.emissive || !material.color || material.transparent || cabinMaterials.has(material)) return;
      const known = material.userData.cabinTint as THREE.Color | undefined;
      if (!known && (material.emissiveMap || material.emissive.getHex() !== 0)) return; // real lamps and screens
      const tint = known ?? material.color.clone();
      if (!known) {
        // Untextured near-black plastic would stay a flat black shape
        if (!material.map && tint.r + tint.g + tint.b < 0.12) tint.setRGB(0.115, 0.12, 0.13);
        material.emissiveMap = material.map;
        material.userData.cabinTint = tint;
        material.needsUpdate = true;
      }
      material.emissive.setRGB(0, 0, 0);
      cabinMaterials.set(material, { material, tint });
    });
    const wheels: THREE.Object3D[] = [];
    const frontWheels: THREE.Object3D[] = [];
    let wheelRadius = 0;
    for (const wheel of model.wheels) {
      const steer = new THREE.Group();
      steer.position.copy(wheel.center);
      const hub = new THREE.Group();
      steer.add(hub);
      root.add(steer);
      for (const part of wheel.parts) attach(part, hub);
      wheels.push(hub);
      if (wheel.front) frontWheels.push(steer);
      wheelRadius = Math.max(wheelRadius, wheel.radius);
    }

    return { group: root, body, wheels, frontWheels, wheelRadius: wheelRadius || 0.36, steeringWheel, cabinMaterials: [...cabinMaterials.values()] };
  }
}

export const glbVehicles = new GlbVehicleLibrary();
