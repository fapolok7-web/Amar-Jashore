import * as THREE from 'three';
import type { OsmPark } from '../world/osmLoader';
import type { GeoProjection, Point2D } from '../world/projection';
import type { BuildingSpatialGrid } from '../world/buildings';
import type { RoadSpatialGrid, TrafficRoad } from '../world/roads';
import type { ObstacleIndex } from '../world/obstacles';
import type { WaterIndex } from '../world/waterIndex';
import { pointInPolygon } from '../world/geometry';
import { restrictInstances, StreetInstances } from '../world/instances';
import {
  applyFoliageShader, bakeImpostors, createFoliageMaterials, createImpostorMaterial, createTreeModels, grassMaps,
  impostorFrame, seeded, TREE_KINDS, TREE_SHAPE, type TreeKind,
} from '../world/foliage';
import type { StallPost } from '../world/hawkers';
import type { GraphicsQuality } from '../store/save';
import { Crowd, policeOfficer, townsperson } from './people';

export interface TreePoint extends Point2D {
  kind: TreeKind; size: number; yaw: number; tint: number;
  /** How far it leans, in radians, and which way: bent by a car, or all the way down. */
  lean?: { angle: number; x: number; z: number; fallen: boolean };
  /** Its place among the detailed trees, as of which refill. */
  slot?: number; slotOf?: number;
}
interface WalkPath { a: Point2D; b: Point2D; length: number; y: number }
interface Pedestrian {
  id: number;
  x: number;
  z: number;
  path?: WalkPath;
  step: number;
  speed: number;
  phase: number;
  direction: number;
  height: number;
  /** On the beat: walks slower and does not run from a fire. */
  police: boolean;
  /** Set from the moment a car hits them until they are back on their path. */
  tumble?: Tumble;
  flight?: Flight;
  /** Seconds before someone taken to hospital can turn up again somewhere else. */
  away: number;
  /** Sells or buys at a street stall instead of walking. */
  trade?: 'seller' | 'customer';
  post?: StallPost;
}
/** A knocked-over walker: flies, bounces, lies a moment, gets up and hurries back. Position is the middle of the body. */
interface Tumble { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; pitch: number; spin: number; down: number; up: number; waiting: boolean; carried?: boolean }
export type Casualty = Tumble;
/** Running from a fire. */
interface Flight { x: number; z: number; yaw: number; pace: number; turn: number; calm: number }
const PANIC = 42;
/** How far people jump back from a stall a car ploughs into. */
const STARTLED = 13;
/** People out walking near the player. */
const WALKERS = 66;
const CLOSE = 15;
const SAFE = 40;
const MIDDLE = 0.9;
const SELLERS = 20;
const CUSTOMERS = 44;
/** How far from the player people stand at the stalls. */
const TRADING = 120;
/** Anywhere things are sold, with the places people stand at. */
interface Trading extends Point2D { posts: readonly StallPost[] }
interface GrassTuft { matrix: THREE.Matrix4; tint: THREE.Color }

/** What is left standing of a tree that broke. */
export const STUMP = 0.45;
const [treeMatrix, upright, tilted] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Quaternion()];
const [spot, hinge, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

const MAX_TREES = 11_000;
const TREE_CELL = 60;
const GRASS_CELL = 8;

export class WorldPropsManager {
  readonly group = new THREE.Group();
  private readonly treeCells = new Map<string, TreePoint[]>();
  private readonly nearTrees = new Map<TreeKind, THREE.InstancedMesh[]>();
  private readonly farTrees: THREE.InstancedMesh;
  private readonly farCell: THREE.InstancedBufferAttribute;
  private readonly wind = { value: 0 };
  readonly foliage = createFoliageMaterials(this.wind);
  readonly treeModels = createTreeModels();
  private readonly grass: THREE.InstancedMesh;
  private readonly grassCache = new Map<string, GrassTuft[]>();
  private readonly grassRadius = { value: 34 };
  private grassX = Infinity;
  private grassZ = Infinity;
  private readonly crowd = new Crowd(WALKERS + 4 + SELLERS + CUSTOMERS);
  private stalls: readonly Trading[] = [];
  private readonly gardens: THREE.Group;
  private readonly pedestrians: Pedestrian[] = [];
  private readonly paths = new Map<string, WalkPath[]>();
  private quality: GraphicsQuality = 'medium';
  private priorX = Infinity;
  private priorZ = Infinity;
  private pedCheck = 0;
  private nextWalk = 0;
  private alarm: Point2D | null = null;
  private alarmReach = PANIC;
  private fright = 0;
  private refills = 0;
  private readonly medics: number[] = [];
  /** How many are running for their lives. */
  panicked = 0;
  /** Called with the landing speed when someone hits the ground. */
  onLanding: (force: number) => void = () => undefined;
  readonly treeCount: number;

  constructor(
    parks: OsmPark[], corridors: TrafficRoad[], projection: GeoProjection,
    private readonly buildings: BuildingSpatialGrid, private readonly roads: RoadSpatialGrid,
    reservedPlots: readonly Point2D[][] = [], obstacles?: ObstacleIndex, private readonly water?: WaterIndex,
    ponds: readonly Point2D[][] = [], private readonly cultivated: (x: number, z: number) => boolean = () => false,
    /** Trees known to stand somewhere; `paved` ones on a pavement, as between two carriageways. */
    known: readonly (Point2D & { kind: TreeKind; size: number; paved?: boolean })[] = [],
  ) {
    this.group.name = 'Jashore vegetation and pedestrians';
    const points: TreePoint[] = [];
    const random = seeded(461);
    const treeGrid = new Map<string, TreePoint[]>();
    const roadside: TreeKind[] = ['rain', 'neem', 'mango', 'debdaru', 'coconut', 'rain', 'mango', 'neem', 'debdaru', 'palm'];
    const village: TreeKind[] = ['mango', 'coconut', 'neem', 'banyan', 'rain', 'coconut', 'mango', 'palm'];
    const waterside: TreeKind[] = ['coconut', 'coconut', 'palm', 'mango', 'coconut', 'neem'];
    // Multiplied with the leaf texture: slight shifts between fresh, deep and dusty greens
    const greens = [0xffffff, 0xe6f2cf, 0xd3e3c4, 0xf6efcf, 0xc9dcc0, 0xeaf6dc];
    const reserved = new Map<string, Point2D[][]>();
    for (const plot of reservedPlots) {
      const minX = Math.floor(Math.min(...plot.map((p) => p.x)) / 32);
      const minZ = Math.floor(Math.min(...plot.map((p) => p.z)) / 32);
      const maxX = Math.floor(Math.max(...plot.map((p) => p.x)) / 32);
      const maxZ = Math.floor(Math.max(...plot.map((p) => p.z)) / 32);
      for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
        const key = `${x},${z}`;
        const cell = reserved.get(key) ?? [];
        cell.push(plot);
        reserved.set(key, cell);
      }
    }
    const plantedArea = (point: Point2D) => (reserved.get(`${Math.floor(point.x / 32)},${Math.floor(point.z / 32)}`) ?? [])
      .some((plot) => pointInPolygon(point, plot));
    const plant = (point: Point2D, species: TreeKind[], own?: number, paved = false) => {
      if (points.length >= MAX_TREES) return;
      const cx = Math.floor(point.x / 7);
      const cz = Math.floor(point.z / 7);
      if (plantedArea(point) || (own === undefined && this.cultivated(point.x, point.z)) || roads.blocksPlacement(point, paved ? 0.6 : 0.88, !paved) || water?.contains(point.x, point.z, 1.1) ||
          buildings.blocksPlacement(point, 1.7)) return;
      for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
        if ((treeGrid.get(`${x},${z}`) ?? []).some((p) => Math.hypot(p.x - point.x, p.z - point.z) < 6.4)) return;
      }
      const key = `${cx},${cz}`;
      const cell = treeGrid.get(key) ?? [];
      const type = species[Math.floor(random() * species.length)];
      const tree = { x: point.x, z: point.z, kind: type, size: own ?? 0.72 + random() * 0.46, yaw: random() * Math.PI * 2,
        tint: greens[Math.floor(random() * greens.length)] };
      cell.push(tree);
      treeGrid.set(key, cell);
      points.push(tree);
      obstacles?.addPost(point.x, point.z, TREE_SHAPE[type].trunk * tree.size, 3, 'tree', tree);
    };

    for (const tree of known) plant(tree, [tree.kind], tree.size, tree.paved);

    const garden = new StreetInstances();
    const shrub = this.treeModels.mango.leaves.clone();
    shrub.computeBoundingBox();
    const crownBox = shrub.boundingBox!;
    const crownSize = crownBox.getSize(new THREE.Vector3());
    shrub.translate(0, -(crownBox.min.y + crownBox.max.y) / 2, 0).scale(2.1 / crownSize.x, 2.1 / crownSize.y, 2.1 / crownSize.z);
    const bedGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    const plank = new THREE.BoxGeometry(1, 1, 1);
    const green = this.foliage.leaf;
    const stone = new THREE.MeshStandardMaterial({ color: 0xb0a087, roughness: 0.90 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x976847, roughness: 0.82 });
    for (const park of parks) {
      const polygon = park.coords.map(([lat, lon]) => projection.project(lat, lon));
      if (polygon.length < 3) continue;
      const minX = Math.min(...polygon.map((p) => p.x));
      const minZ = Math.min(...polygon.map((p) => p.z));
      const maxX = Math.max(...polygon.map((p) => p.x));
      const maxZ = Math.max(...polygon.map((p) => p.z));
      const samples = Math.min(150, Math.ceil((maxX - minX) * (maxZ - minZ) / 34));
      for (let i = 0; i < samples; i++) {
        const p = { x: minX + random() * (maxX - minX), z: minZ + random() * (maxZ - minZ) };
        if (!pointInPolygon(p, polygon) || plantedArea(p) || roads.blocksPlacement(p, 1.1) || buildings.blocksPlacement(p, 1.3)) continue;
        if (i % 13 === 0) {
          garden.add('landscaped bed', bedGeo, stone, p.x, 0.15, p.z, 2.2, 0.26, 2.2);
          for (let j = 0; j < 5; j++) {
            const a = j * Math.PI * 2 / 5;
            garden.add('park plants', shrub, green, p.x + Math.cos(a) * 0.46, 0.42, p.z + Math.sin(a) * 0.46,
              0.40, 0.30, 0.40, a, [0xffffff, 0xdcebc8, 0xffa59a][j % 3]);
          }
          continue;
        }
        if (i % 20 === 0) {
          garden.add('park bench', plank, wood, p.x, 0.62, p.z, 1.58, 0.10, 0.40);
          garden.add('bench legs', plank, stone, p.x - 0.59, 0.32, p.z, 0.13, 0.6, 0.35);
          garden.add('bench legs', plank, stone, p.x + 0.59, 0.32, p.z, 0.13, 0.6, 0.35);
        } else plant(p, village);
      }
    }

    // Coconut and palm lined pond banks
    for (const pond of ponds) {
      for (let i = 0, j = pond.length - 1; i < pond.length; j = i++) {
        const a = pond[j];
        const b = pond[i];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        for (let d = random() * 8; d < length; d += 7 + random() * 8) {
          const side = random() < 0.5 ? -1 : 1;
          const out = (2.6 + random() * 1.6) * side;
          plant({ x: a.x + (b.x - a.x) * d / length - (b.z - a.z) / length * out,
            z: a.z + (b.z - a.z) * d / length + (b.x - a.x) / length * out }, waterside);
        }
      }
    }

    // Wide roads and the town centre are planted first so the tree budget is spent where people drive
    const centreDistance = (road: TrafficRoad) => Math.hypot(road.points[0].x, road.points[0].z);
    const ordered = [...corridors].sort((a, b) =>
      (centreDistance(a) - (a.tier === 'local' ? 0 : 2600)) - (centreDistance(b) - (b.tier === 'local' ? 0 : 2600)));
    for (const road of ordered) {
      if (road.width < 4.4) continue;
      let carry = 7 + (road.id % 12);
      const spacing = road.tier === 'local' ? 28 : 16;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1];
        const b = road.points[i];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        if (length < 0.25) continue;
        const nx = (a.z - b.z) / length;
        const nz = (b.x - a.x) / length;
        for (const side of [-1, 1]) {
          for (let d = carry; d < length; d += spacing) {
            const margin = (road.width / 2 + (road.tier === 'local' ? 1.5 : 2.75) + random() * 1.1) * side;
            plant({ x: a.x + (b.x - a.x) * d / length + nx * margin,
              z: a.z + (b.z - a.z) * d / length + nz * margin }, road.tier === 'local' ? village : roadside);
          }
          if (length < 11 || road.tier === 'local') continue;
          const offset = (road.width / 2 + 0.72) * side;
          const start = { x: a.x + nx * offset, z: a.z + nz * offset };
          const end = { x: b.x + nx * offset, z: b.z + nz * offset };
          const path = { a: start, b: end, length, y: road.elevation + 0.13 };
          const steps = Math.ceil(length / 22);
          for (let j = 0; j < steps; j++) {
            const t = (j + 0.5) / steps;
            const xx = start.x + (end.x - start.x) * t;
            const zz = start.z + (end.z - start.z) * t;
            const key = this.cellKey(xx, zz);
            const list = this.paths.get(key) ?? [];
            if (!list.includes(path)) list.push(path);
            this.paths.set(key, list);
          }
        }
        carry = ((carry - length) % spacing + spacing) % spacing;
      }
    }

    for (const tree of points) {
      const key = `${Math.floor(tree.x / TREE_CELL)},${Math.floor(tree.z / TREE_CELL)}`;
      const cell = this.treeCells.get(key);
      if (cell) cell.push(tree);
      else this.treeCells.set(key, [tree]);
    }
    this.treeCount = points.length;
    for (const kind of TREE_KINDS) {
      const model = this.treeModels[kind];
      const meshes = [
        new THREE.InstancedMesh(model.wood, this.foliage.wood, 90),
        new THREE.InstancedMesh(model.leaves, this.foliage[model.foliage], 90),
      ];
      for (const mesh of meshes) {
        mesh.name = `Tree ${kind}`;
        mesh.count = 0;
        mesh.frustumCulled = false; // refilled around the camera
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
      this.nearTrees.set(kind, meshes);
    }
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.farCell = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TREES), 1);
    card.setAttribute('cell', this.farCell);
    this.farTrees = new THREE.InstancedMesh(card, createImpostorMaterial(), MAX_TREES);
    this.farTrees.name = 'Distant trees';
    this.farTrees.count = 0;
    this.farTrees.frustumCulled = false;
    this.farTrees.visible = false; // until bake()

    const blade = grassMaps();
    const tuft = new THREE.PlaneGeometry(1, 1).translate(0, 0.46, 0);
    const crossed = tuft.clone().rotateY(Math.PI / 2);
    const tuftGeometry = new THREE.BufferGeometry();
    for (const name of ['position', 'uv'] as const) {
      const size = name === 'uv' ? 2 : 3;
      tuftGeometry.setAttribute(name, new THREE.Float32BufferAttribute(
        [...tuft.getAttribute(name).array, ...crossed.getAttribute(name).array], size));
    }
    // Upward normals light blades like the ground they grow from
    tuftGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array(8).fill([0, 1, 0]).flat(), 3));
    tuftGeometry.setIndex([...tuft.index!.array, ...[...tuft.index!.array].map((i) => i + 4)]);
    const grassMaterial = new THREE.MeshLambertMaterial({ ...blade, alphaTest: 0.4, side: THREE.DoubleSide });
    applyFoliageShader(grassMaterial, this.wind, 0.05, false);
    const sway = grassMaterial.onBeforeCompile;
    grassMaterial.onBeforeCompile = (shader, renderer) => {
      sway.call(grassMaterial, shader, renderer);
      shader.uniforms.grassRadius = this.grassRadius;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float grassRadius;')
        .replace('vec2 root = instanceMatrix[3].xz;', `vec2 root = instanceMatrix[3].xz;
          transformed *= 1.0 - smoothstep(grassRadius * 0.6, grassRadius * 0.96, distance(root, cameraPosition.xz));`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    };
    grassMaterial.customProgramCacheKey = () => 'grass-tufts';
    this.grass = new THREE.InstancedMesh(tuftGeometry, grassMaterial, 5200);
    this.grass.name = 'Grass';
    this.grass.count = 0;
    this.grass.frustumCulled = false;
    this.grass.receiveShadow = true;

    this.gardens = garden.build('Park beds and benches');
    this.group.add(this.farTrees, this.grass, this.gardens, this.crowd.mesh);
    const skins = [0x8a5a3c, 0xa06a45, 0x75482f, 0xb27b54];
    for (let i = 0, town = 0; i < WALKERS; i++) {
      const police = i % (i < 28 ? 7 : 19) === 2;
      const id = this.crowd.add(police ? policeOfficer(i) : townsperson(town++));
      this.pedestrians.push({
        id, x: 0, z: 0, step: 0, police, speed: police ? 0.85 : 1.05 + i % 5 * 0.1, phase: i * 1.4, direction: 1, height: police ? 1.02 : 0.92 + (i * 7 % 10) * 0.014, away: 0,
      });
    }
    for (let i = 0; i < 2; i++) this.medics.push(this.crowd.add({ shirt: 0xf4f6f6, pants: 0x1f4f8f, skin: skins[i], uniform: true }));
  }

  /** Gives the shops and street stalls their sellers and customers. */
  openStalls(stalls: readonly Trading[]): void {
    this.stalls = stalls;
    const men = [1, 0, 4, 6, 9, 3, 12];
    for (let i = 0; i < SELLERS + CUSTOMERS; i++) {
      const trade = i < SELLERS ? 'seller' : 'customer';
      const id = this.crowd.add(townsperson(trade === 'seller' ? men[i % men.length] + 16 * (i % 3) : i * 3 + 2));
      this.pedestrians.push({ id, x: 0, z: 0, step: 0, police: false, speed: 0, phase: i * 1.7, direction: 1, height: 0.93 + (i * 7 % 10) * 0.012, away: 0, trade });
    }
  }

  /** Sends the sellers and customers to the stalls nearest the player; whoever already stands at one of them stays. */
  private tendStalls(x: number, z: number): void {
    const near = this.stalls.filter((stall) => Math.hypot(stall.x - x, stall.z - z) < TRADING)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const trade of ['seller', 'customer'] as const) {
      const staff = this.pedestrians.filter((p) => p.trade === trade);
      const count = this.quality === 'high' ? staff.length : this.quality === 'medium' ? Math.ceil(staff.length * 0.8) : 7;
      const wanted = near.flatMap((stall) => stall.posts.filter((post) => post.seller === (trade === 'seller'))).slice(0, count);
      const open = new Set(wanted);
      const idle: Pedestrian[] = [];
      for (const p of staff) {
        if (p.away > 0) { p.away -= 1.4; continue; }
        const busy = p.tumble || p.flight;
        if (p.post && (open.delete(p.post) || (busy && Math.hypot(p.x - x, p.z - z) < 148))) continue;
        idle.push(p);
      }
      for (const p of idle) {
        const post = open.values().next().value;
        if (post) open.delete(post);
        else this.crowd.hide(p.id);
        p.post = post;
        p.tumble = p.flight = undefined;
        // A path that goes nowhere, so everything that can happen to a walker can happen to them too
        p.path = post && { a: post, b: { x: post.x + 0.01, z: post.z }, length: 0.01, y: post.y };
        p.step = 0;
        if (post) [p.x, p.z] = [post.x, post.z];
      }
    }
  }

  /** Photographs the detailed trees for distant cards. Needs a live renderer, so it is separate from construction. */
  bake(renderer: THREE.WebGLRenderer): void {
    const material = this.farTrees.material as THREE.MeshLambertMaterial;
    material.map = bakeImpostors(renderer, this.treeModels, this.foliage);
    material.needsUpdate = true;
    this.farTrees.visible = true;
  }

  /** Where a tree stands, and how: `matrix` is filled in. */
  private poseTree(tree: TreePoint, matrix: THREE.Matrix4): void {
    upright.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tree.yaw);
    spot.set(tree.x, 0, tree.z);
    if (tree.lean) {
      const { angle, x, z, fallen } = tree.lean;
      upright.premultiply(tilted.setFromAxisAngle(hinge.set(z, 0, -x), angle));
      // A broken trunk turns about the top of its stump, a bent one about its foot
      if (fallen) spot.add(hinge.set(0, STUMP, 0)).sub(hinge.applyQuaternion(upright));
    }
    matrix.compose(spot, upright, size.setScalar(tree.size));
  }

  /** Call after changing the `lean` of a tree close by. */
  moveTree(tree: TreePoint): void {
    if (tree.slotOf !== this.refills || tree.slot === undefined) {
      this.priorX = Infinity;
      return;
    }
    this.poseTree(tree, treeMatrix);
    for (const mesh of this.nearTrees.get(tree.kind)!) {
      mesh.setMatrixAt(tree.slot, treeMatrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private refillTrees(x: number, z: number, near: number, far: number): void {
    const matrix = new THREE.Matrix4();
    this.refills++;
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const tint = new THREE.Color();
    const counts = Object.fromEntries(TREE_KINDS.map((kind) => [kind, 0])) as Record<TreeKind, number>;
    const reach = Math.ceil(far / TREE_CELL);
    const cx = Math.floor(x / TREE_CELL);
    const cz = Math.floor(z / TREE_CELL);
    let distant = 0;
    // Nearest rings first, so if a species runs out of detailed slots only its farthest trees become cards
    for (let ring = 0; ring <= reach; ring++) {
      for (let dx = -ring; dx <= ring; dx++) for (let dz = -ring; dz <= ring; dz += Math.abs(dx) === ring ? 1 : Math.max(1, ring * 2)) {
        for (const tree of this.treeCells.get(`${cx + dx},${cz + dz}`) ?? []) {
          const range = Math.hypot(tree.x - x, tree.z - z);
          if (range > far) continue;
          tint.setHex(tree.tint);
          const meshes = this.nearTrees.get(tree.kind)!;
          const slot = counts[tree.kind];
          position.set(tree.x, 0, tree.z);
          if ((range < near || !this.farTrees.visible) && slot < meshes[0].instanceMatrix.count) {
            this.poseTree(tree, matrix);
            [tree.slot, tree.slotOf] = [slot, this.refills];
            for (const mesh of meshes) mesh.setMatrixAt(slot, matrix);
            meshes[1].setColorAt(slot, tint);
            counts[tree.kind]++;
          } else if (distant < MAX_TREES && !tree.lean?.fallen) {
            matrix.makeScale(1, 1, 1).scale(scale.setScalar(impostorFrame(tree.kind) * tree.size)).setPosition(position);
            this.farTrees.setMatrixAt(distant, matrix);
            this.farTrees.setColorAt(distant, tint);
            this.farCell.setX(distant++, TREE_KINDS.indexOf(tree.kind));
          }
        }
      }
    }
    for (const kind of TREE_KINDS) {
      for (const mesh of this.nearTrees.get(kind)!) {
        mesh.count = counts[kind];
        mesh.visible = counts[kind] > 0;
        mesh.castShadow = this.quality !== 'low';
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    this.farTrees.count = distant;
    this.farTrees.instanceMatrix.needsUpdate = true;
    this.farCell.needsUpdate = true;
    if (this.farTrees.instanceColor) this.farTrees.instanceColor.needsUpdate = true;
  }

  private grassAt(cx: number, cz: number): GrassTuft[] {
    const key = `${cx},${cz}`;
    const cached = this.grassCache.get(key);
    if (cached) return cached;
    const random = seeded((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0);
    random();
    const tufts: GrassTuft[] = [];
    const quaternion = new THREE.Quaternion();
    for (let i = 0; i < 46; i++) {
      const point = { x: (cx + random()) * GRASS_CELL, z: (cz + random()) * GRASS_CELL };
      // Patchy growth: bare earth shows between clumps
      const patch = Math.sin(point.x * 0.31 + Math.cos(point.z * 0.23) * 2) + Math.cos(point.z * 0.37 + point.x * 0.11);
      const size = 0.2 + random() * 0.26 + Math.max(0, patch) * 0.12;
      const yaw = random() * Math.PI;
      if (patch < -0.7 || this.cultivated(point.x, point.z) || this.roads.blocksPlacement(point, 0.22) || this.water?.contains(point.x, point.z, 0.2) ||
          this.buildings.blocksPlacement(point, 0.3)) continue;
      quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      tufts.push({
        matrix: new THREE.Matrix4().compose(new THREE.Vector3(point.x, 0, point.z), quaternion, new THREE.Vector3(size * 1.5, size, size * 1.5)),
        tint: new THREE.Color().setHSL(0.17 + random() * 0.06, 0.32, 0.68 + random() * 0.18),
      });
    }
    if (this.grassCache.size > 900) this.grassCache.clear();
    this.grassCache.set(key, tufts);
    return tufts;
  }

  private refillGrass(x: number, z: number): void {
    const radius = this.quality === 'high' ? 44 : 32;
    this.grassRadius.value = radius;
    let count = 0;
    if (this.quality !== 'low') {
      const reach = Math.ceil(radius / GRASS_CELL);
      const cx = Math.floor(x / GRASS_CELL);
      const cz = Math.floor(z / GRASS_CELL);
      const capacity = this.grass.instanceMatrix.count;
      for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
        if (Math.hypot(dx, dz) > reach) continue;
        for (const tuft of this.grassAt(cx + dx, cz + dz)) {
          if (count >= capacity) break;
          this.grass.setMatrixAt(count, tuft.matrix);
          this.grass.setColorAt(count++, tuft.tint);
        }
      }
    }
    this.grass.count = count;
    this.grass.visible = count > 0;
    this.grass.instanceMatrix.needsUpdate = true;
    if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true;
  }

  private cellKey(x: number, z: number): string {
    return `${Math.floor(x / 84)},${Math.floor(z / 84)}`;
  }

  rebuildForQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.priorX = Infinity;
    this.grassX = Infinity;
    this.pedCheck = 0;
  }

  /** Throws anyone standing in front of a moving car. Returns the fastest blow in m/s, 0 if nobody was touched. */
  strike(x: number, z: number, heading: number, halfW: number, halfL: number, velocity: { x: number; z: number }): number {
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed < 3) return 0;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    let hardest = 0;
    for (const p of this.pedestrians) {
      if (!p.path || p.tumble) continue;
      const [dx, dz] = [p.x - x, p.z - z];
      const side = dx * cos - dz * sin;
      if (Math.abs(side) > halfW + 0.28 || Math.abs(dx * sin + dz * cos) > halfL + 0.3) continue;
      const throwSpeed = Math.min(20, speed * 0.85);
      const aside = side / halfW * throwSpeed * 0.22;
      p.tumble = {
        x: p.x, y: p.path.y + MIDDLE, z: p.z,
        vx: velocity.x / speed * throwSpeed + cos * aside, vy: Math.min(9.5, 2.8 + speed * 0.28), vz: velocity.z / speed * throwSpeed - sin * aside,
        yaw: heading, pitch: 0, spin: -(4 + Math.min(9, speed * 0.4)), down: 0, up: 0, waiting: true,
      };
      p.flight = undefined;
      hardest = Math.max(hardest, speed);
    }
    return hardest;
  }

  /** Something is burning here: whoever is near runs from it. Null once it is over. */
  setAlarm(place: Point2D | null): void {
    if (!place && this.fright > 0) return;
    this.alarm = place && { x: place.x, z: place.z };
    this.alarmReach = PANIC;
  }

  /** A sudden crash: those right beside it run a few steps, then come back to look. */
  startle(place: Point2D): void {
    if (this.alarm && this.alarmReach === PANIC) return;
    this.alarm = { x: place.x, z: place.z };
    this.alarmReach = STARTLED;
    this.fright = 2.2;
  }

  /** The nearest person lying hurt with nobody seeing to them yet. */
  casualty(x: number, z: number, within: number): Casualty | null {
    let nearest: Casualty | null = null;
    for (const { tumble } of this.pedestrians) {
      if (!tumble?.waiting || tumble.down < 0.6) continue;
      const far = Math.hypot(tumble.x - x, tumble.z - z);
      if (far < within) [nearest, within] = [tumble, far];
    }
    return nearest;
  }

  isDown(casualty: Casualty): boolean {
    return casualty.waiting && this.pedestrians.some((p) => p.tumble === casualty);
  }

  /** No help is coming: they get up by themselves. */
  letUp(casualty: Casualty): void {
    casualty.waiting = casualty.carried = false;
  }

  carry(casualty: Casualty, x: number, y: number, z: number, yaw: number): void {
    Object.assign(casualty, { x, y, z, yaw, vx: 0, vy: 0, vz: 0, pitch: -Math.PI / 2, carried: true });
  }

  /** Into the ambulance. */
  takeAway(casualty: Casualty): void {
    for (const p of this.pedestrians) {
      if (p.tumble !== casualty) continue;
      p.tumble = p.path = p.post = undefined;
      p.away = 40;
      this.crowd.hide(p.id);
    }
  }

  placeCrew(i: number, x: number, z: number, yaw: number, phase: number, stride: number, arms: number): void {
    this.crowd.place(this.medics[i], x, 0.05, z, yaw, phase, stride, 1, arms);
  }

  hideCrew(): void {
    for (const id of this.medics) this.crowd.hide(id);
  }

  private updateFlight(p: Pedestrian, f: Flight, dt: number, home: Point2D, ground: number): void {
    const { alarm } = this;
    const safe = Math.min(SAFE, this.alarmReach - 2);
    const danger = alarm ? Math.hypot(f.x - alarm.x, f.z - alarm.z) : Infinity;
    let [dx, dz] = [home.x - f.x, home.z - f.z];
    let pace = 0;
    let arms = 0;
    if (alarm && danger < (p.police ? Math.min(CLOSE, safe) : safe)) {
      // Straight away from the flames at first, then this way and that without knowing where to go
      f.turn += dt;
      const lost = THREE.MathUtils.smoothstep(danger, CLOSE, CLOSE + 8);
      const inward = THREE.MathUtils.smoothstep(danger, safe - 12, safe - 2) * 0.9;
      const away = Math.atan2(alarm.x - f.x, alarm.z - f.z) + (p.id % 2 ? 1 : -1) * lost * (1.15 + inward) + Math.sin(f.turn * 0.9 + p.id) * (0.3 + 0.9 * lost);
      [dx, dz] = [-Math.sin(away), -Math.cos(away)];
      pace = f.pace;
      arms = p.id % 3 ? -2.5 : -0.5;
      f.calm = 0;
      this.panicked++;
    } else if (alarm) {
      // Ran further than that: stops and stares at it
      [dx, dz] = [alarm.x - f.x, alarm.z - f.z];
      arms = p.police || p.id % 2 ? -0.4 : 0;
    } else {
      f.calm += dt;
      const far = Math.hypot(dx, dz);
      if (far < 0.25) { p.flight = undefined; return; }
      if (f.calm > 1.5) pace = 1.7;
    }
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    if (pace > 0) {
      const step = Math.min(pace * dt, alarm ? Infinity : length);
      // Round a wall rather than through it
      let clear = false;
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const [ax, az] = [dx * c - dz * s, dx * s + dz * c];
        if (alarm && (this.buildings.blocksPlacement({ x: f.x + ax * 0.9, z: f.z + az * 0.9 }, 0.3) || this.water?.contains(f.x + ax * 1.2, f.z + az * 1.2, 0.3))) continue;
        [dx, dz] = [ax, az];
        clear = true;
        break;
      }
      if (clear) {
        f.x += dx * step;
        f.z += dz * step;
        p.phase += dt * pace * 3.1;
      }
    }
    const yaw = Math.atan2(-dx, -dz);
    f.yaw += Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)) * (1 - Math.exp(-9 * dt));
    [p.x, p.z] = [f.x, f.z];
    this.crowd.place(p.id, f.x, ground, f.z, f.yaw, p.phase, pace > 3 ? 0.95 : pace ? 0.5 : 0, p.height, arms);
  }

  private updateTumble(p: Pedestrian, t: Tumble, dt: number, home: Point2D, ground: number): void {
    if (t.up >= 1) {
      // Back on their feet and off to the path at a run
      const [dx, dz] = [home.x - t.x, home.z - t.z];
      const far = Math.hypot(dx, dz);
      const pace = Math.min(far, 3.4 * dt);
      if (far < 0.2) { p.tumble = undefined; return; }
      t.x += dx / far * pace;
      t.z += dz / far * pace;
      p.phase += dt * 13;
      [p.x, p.z] = [t.x, t.z];
      this.crowd.place(p.id, t.x, ground, t.z, Math.atan2(-dx, -dz), p.phase, 0.8, p.height);
      return;
    }
    if (t.carried) {
      const back = MIDDLE * Math.sin(t.pitch);
      [p.x, p.z] = [t.x, t.z];
      this.crowd.place(p.id, t.x + Math.sin(t.yaw) * back, t.y, t.z + Math.cos(t.yaw) * back, t.yaw, p.phase, 0, p.height, 0, t.pitch);
      return;
    }
    const lying = ground + 0.16;
    const flying = t.y > lying || t.vy > 0;
    if (flying) {
      t.vy -= 14 * dt;
      t.y += t.vy * dt;
      t.pitch += t.spin * dt;
      p.phase += dt * 16;
      if (t.y <= lying) {
        t.y = lying;
        this.onLanding(-t.vy);
        const bounces = t.vy < -4;
        t.vy = bounces ? -t.vy * 0.32 : 0;
        t.spin *= 0.4;
        t.vx *= 0.55;
        t.vz *= 0.55;
        // Come to rest flat on the back or the face, whichever is nearer
        if (!bounces) t.pitch = Math.round((t.pitch - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
      }
    } else {
      const slow = Math.exp(-5 * dt);
      t.vx *= slow;
      t.vz *= slow;
      t.down += dt;
      if (t.down > 110) t.waiting = false; // an ambulance that never came
      if (t.down > 2.2 && !t.waiting) t.up = Math.min(1, t.up + dt * 1.3);
    }
    const next = { x: t.x + t.vx * dt, z: t.z + t.vz * dt };
    if (this.buildings.blocksPlacement(next, 0.3)) {
      t.vx *= -0.3;
      t.vz *= -0.3;
    } else [t.x, t.z] = [next.x, next.z];
    const rise = t.up * t.up * (3 - 2 * t.up);
    const upright = Math.round(t.pitch / (Math.PI * 2)) * Math.PI * 2;
    const pitch = t.pitch + (upright - t.pitch) * rise;
    const middle = t.y + (ground + MIDDLE - t.y) * rise;
    // The figure turns about its feet, so put them where the middle of the body ends up right
    const back = MIDDLE * Math.sin(pitch);
    [p.x, p.z] = [t.x, t.z];
    this.crowd.place(p.id, t.x + Math.sin(t.yaw) * back, middle - MIDDLE * Math.cos(pitch), t.z + Math.cos(t.yaw) * back,
      t.yaw, p.phase, flying ? 0.9 : 0.12, p.height, flying ? -2.3 : t.waiting ? -0.25 : -0.9 * (1 - rise), pitch);
  }

  update(dt: number, time: number, x: number, z: number, carSpeed = 0, altitude = 0): void {
    this.wind.value = time;
    if (this.fright > 0 && (this.fright -= dt) <= 0) this.setAlarm(null);
    const lod = this.quality === 'high' ? 105 : this.quality === 'medium' ? 72 : 42;
    const high = altitude > 40;
    if (Math.hypot(this.priorX - x, this.priorZ - z) > (high ? 45 : 12)) {
      this.priorX = x;
      this.priorZ = z;
      this.refillTrees(x, z, lod, this.quality === 'low' ? 420 : 900);
      restrictInstances(this.gardens, x, z, lod * 2.2);
    }
    if (high) {
      // Blades of grass cannot be made out from up here
      this.grass.visible = false;
      this.grassX = Infinity;
    } else if (Math.hypot(this.grassX - x, this.grassZ - z) > 5) {
      this.grassX = x;
      this.grassZ = z;
      this.refillGrass(x, z);
    }

    this.pedCheck -= dt;
    if (this.pedCheck <= 0) {
      this.pedCheck = 1.4;
      const choices = new Set<WalkPath>();
      for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
        for (const path of this.paths.get(this.cellKey(x + ox * 84, z + oz * 84)) ?? []) choices.add(path);
      }
      const nearby = [...choices];
      const count = this.quality === 'high' ? WALKERS : this.quality === 'medium' ? 40 : 14;
      this.tendStalls(x, z);
      this.pedestrians.forEach((ped, i) => {
        if (ped.trade) return;
        if (i >= count) {
          ped.path = ped.tumble = ped.flight = undefined;
          this.crowd.hide(ped.id);
          return;
        }
        if (ped.path && Math.hypot(ped.x - x, ped.z - z) < 125) return;
        ped.tumble = ped.flight = undefined;
        ped.away -= 1.4;
        if (ped.away > 0) return;
        // Of a few places to turn up, the one nearest the player: that is where the town has to look busy
        let path: WalkPath | undefined;
        let nearest = Infinity;
        for (let k = 0; k < 3 && nearby.length; k++) {
          const way = nearby[this.nextWalk++ % nearby.length];
          const t = 0.06 + ((i * 0.387 + this.nextWalk * 0.151) % 0.88);
          const range = Math.hypot(way.a.x + (way.b.x - way.a.x) * t - x, way.a.z + (way.b.z - way.a.z) * t - z);
          if (range > nearest) continue;
          [path, nearest] = [way, range];
          ped.step = t * way.length;
        }
        if (!path) {
          ped.path = undefined;
          this.crowd.hide(ped.id);
          return;
        }
        ped.path = path;
        ped.direction = i % 2 ? 1 : -1;
      });
    }

    this.panicked = 0;
    const standing: StallPost[] = [];
    for (const { post } of this.pedestrians) if (post) standing.push(post);
    for (const p of this.pedestrians) {
      const path = p.path;
      if (!path) continue;
      if (!p.tumble && !p.flight) p.step += p.direction * p.speed * dt;
      if (p.step < 0 || p.step > path.length) {
        p.direction *= -1;
        p.step = THREE.MathUtils.clamp(p.step, 0, path.length);
      }
      const t = p.step / path.length;
      const dx = path.b.x - path.a.x;
      const dz = path.b.z - path.a.z;
      const point = { x: path.a.x + dx * t, z: path.a.z + dz * t };
      if (p.tumble) {
        this.updateTumble(p, p.tumble, dt, point, path.y);
        continue;
      }
      if (!p.flight && this.alarm && Math.hypot(p.x - this.alarm.x, p.z - this.alarm.z) < this.alarmReach) {
        p.flight = { x: p.x, z: p.z, yaw: Math.atan2(-dx * p.direction, -dz * p.direction), pace: 4.3 + (p.id * 7 % 10) * 0.16, turn: p.id, calm: 0 };
      }
      if (p.flight) {
        this.updateFlight(p, p.flight, dt, point, path.y);
        if (p.flight) continue;
      }
      if (p.post) {
        [p.x, p.z] = [point.x, point.z];
        const sway = Math.sin(time * (p.trade === 'seller' ? 3.1 : 0.9) + p.phase);
        this.crowd.place(p.id, p.x, path.y, p.z, p.post.yaw + sway * 0.06, p.phase, 0.02, p.height, p.trade === 'seller' ? -0.62 + sway * 0.16 : -0.34 + sway * 0.08);
        continue;
      }
      if (this.roads.blocksPlacement(point, 0.34, false) || this.buildings.blocksPlacement(point, 0.34)) {
        p.path = undefined;
        this.crowd.hide(p.id);
        continue;
      }
      // Step aside for a car creeping up on them; a fast one leaves no time
      const awayX = point.x - x;
      const awayZ = point.z - z;
      const gap = Math.hypot(awayX, awayZ);
      const dodge = gap < 3.2 && carSpeed < 3 ? (3.2 - gap) / (gap || 1) : 0;
      p.x = point.x + awayX * dodge;
      p.z = point.z + awayZ * dodge;
      // Round those standing at a stall
      for (const post of standing) {
        const ox = point.x - post.x;
        const oz = point.z - post.z;
        if (ox > 0.75 || ox < -0.75 || oz > 0.75 || oz < -0.75) continue;
        const room = Math.hypot(ox, oz);
        if (room > 0.75 || room < 0.01) continue;
        p.x += ox / room * (0.75 - room);
        p.z += oz / room * (0.75 - room);
      }
      p.phase += dt * p.speed * 4.4;
      this.crowd.place(p.id, p.x, path.y, p.z, Math.atan2(-dx * p.direction, -dz * p.direction), p.phase, 0.5, p.height);
    }
    this.crowd.commit(x, z);
  }
}
