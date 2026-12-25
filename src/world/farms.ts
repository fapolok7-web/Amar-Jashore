import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Crowd } from '../game/people';
import type { GraphicsQuality } from '../store/save';
import type { BuildingSpatialGrid } from './buildings';
import { applyFoliageShader, seeded } from './foliage';
import { StreetInstances, restrictInstances } from './instances';
import { pointInPolygon } from './geometry';
import type { Point2D } from './projection';
import type { RoadSpatialGrid, TrafficRoad } from './roads';
import type { WaterIndex } from './waterIndex';

type CropId = 'paddy' | 'ripe' | 'mustard' | 'marigold' | 'jute' | 'maize' | 'cabbage' | 'tomato' | 'ploughed';

interface Crop {
  /** Plant height in metres. */
  height: number;
  /** Height of the closed leaf canopy as a share of the plant height; 0 leaves soil visible between rows. */
  canopy: number;
  rowGap: number;
  soil: number;
  wind: number;
  side?: (c: CanvasRenderingContext2D, w: number, h: number, random: () => number) => void;
  top?: { base: string; dots: string[]; size: number; count: number };
}

const line = (c: CanvasRenderingContext2D, color: string, width: number, points: number[]) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  if (points.length === 6) c.quadraticCurveTo(points[2], points[3], points[4], points[5]);
  else c.lineTo(points[2], points[3]);
  c.stroke();
};
const dot = (c: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry = rx, turn = 0) => {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
};
const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];

/** Grass-like blades, optionally ending in drooping ears of grain. */
const blades = (greens: string[], ear?: string) => (c: CanvasRenderingContext2D, w: number, h: number, random: () => number) => {
  for (let i = 0; i < 260; i++) {
    const x = random() * w;
    const lean = (random() - 0.5) * 34;
    const top = h * (0.08 + random() * 0.4);
    line(c, pick(greens, random), 2.4 + random() * 2, [x, h, x + lean * 0.2, h * 0.5, x + lean, top]);
    if (ear && random() > 0.45) {
      for (let k = 0; k < 6; k++) dot(c, ear, x + lean + Math.sign(lean) * k * 2.4, top + k * k * 0.9, 2.6, 3.4, 0.5);
    }
  }
};

/** Leafy stems topped with small flowers. */
const flowering = (leaf: string[], petals: string[], size: number, crownShare: number) =>
  (c: CanvasRenderingContext2D, w: number, h: number, random: () => number) => {
    for (let i = 0; i < 90; i++) {
      const x = random() * w;
      const top = h * (0.12 + random() * 0.24);
      line(c, leaf[0], 2.4, [x, h, x + (random() - 0.5) * 14, top]);
      for (let k = 0; k < 5; k++) dot(c, pick(leaf, random), x + (random() - 0.5) * 24, top + (h - top) * (0.25 + random() * 0.75), 8, 3.6, random() * 3);
    }
    for (let i = 0; i < 300; i++) dot(c, pick(petals, random), random() * w, h * (0.05 + random() * crownShare), size * (0.7 + random() * 0.6));
  };

const CROPS: Record<CropId, Crop> = {
  paddy: {
    height: 0.62, canopy: 0.76, rowGap: 1.5, soil: 0x4a4a34, wind: 0.09,
    side: blades(['#5c9a2c', '#78b838', '#93cc4c', '#4a8426']),
    top: { base: '#5d9430', dots: ['#74b23a', '#8cc64a', '#4b7f28', '#a3d45c'], size: 5, count: 2600 },
  },
  ripe: {
    height: 0.86, canopy: 0.78, rowGap: 1.5, soil: 0x6d5a38, wind: 0.08,
    side: blades(['#c39a3a', '#d8b24c', '#a88a34', '#97943a'], '#e3bd58'),
    top: { base: '#b8923a', dots: ['#d6ae4c', '#e6c566', '#9b8330', '#c79f42'], size: 5, count: 2600 },
  },
  mustard: {
    height: 1.05, canopy: 0.8, rowGap: 1.6, soil: 0x5c5136, wind: 0.07,
    side: flowering(['#5f8f34', '#79a840', '#4c7a2c'], ['#ffd91f', '#ffe552', '#f2c30e'], 5.2, 0.42),
    top: { base: '#8a9a2c', dots: ['#ffd91f', '#ffe552', '#f4c814', '#ffdf38'], size: 6, count: 3600 },
  },
  marigold: {
    height: 0.66, canopy: 0.7, rowGap: 1.5, soil: 0x54442f, wind: 0.04,
    side: flowering(['#3f7030', '#558a38', '#335f28'], ['#ff8a12', '#ffa524', '#f56a0a', '#ffc12e'], 9, 0.45),
    top: { base: '#3f6c2c', dots: ['#ff8a12', '#ffa524', '#f56a0a', '#4f8434'], size: 9, count: 1500 },
  },
  jute: {
    height: 2.7, canopy: 0.84, rowGap: 1.5, soil: 0x574a34, wind: 0.045,
    side: (c, w, h, random) => {
      for (let i = 0; i < 70; i++) {
        const x = random() * w;
        const lean = (random() - 0.5) * 8;
        const top = h * (0.04 + random() * 0.12);
        line(c, pick(['#7f9a3c', '#8f7f3a', '#6f8f38'], random), 3, [x, h, x + lean, top]);
        for (let k = 0; k < 13; k++) {
          const at = k < 9 ? random() * 0.45 : random();
          dot(c, pick(['#4f8a2e', '#66a23a', '#3f7426', '#7db548'], random), x + lean + (random() - 0.5) * 26, top + (h - top) * at, 10, 3.6, (random() - 0.5) * 1.6);
        }
      }
    },
    top: { base: '#47762a', dots: ['#5f9a38', '#76b046', '#3a6523'], size: 7, count: 2400 },
  },
  maize: {
    height: 2.2, canopy: 0, rowGap: 1.3, soil: 0x5d4c35, wind: 0.05,
    side: (c, w, h, random) => {
      for (let i = 0; i < 17; i++) {
        const x = (i + 0.3 + random() * 0.4) * w / 17;
        line(c, '#6f9a3e', 5, [x, h, x, h * 0.14]);
        for (let k = 0; k < 7; k++) {
          const y = h * (0.26 + k * 0.1);
          const side = k % 2 ? 1 : -1;
          line(c, pick(['#4f8c30', '#66a63c', '#7cb84a'], random), 7, [x, y, x + side * 20, y - 24, x + side * (32 + random() * 10), y + 12]);
        }
        for (let k = 0; k < 7; k++) line(c, '#d8c078', 2, [x, h * 0.16, x + (k - 3) * 4, h * 0.03]);
        dot(c, '#d9b43c', x + 5, h * 0.52, 4, 11, 0.2);
      }
    },
  },
  cabbage: { height: 0.42, canopy: 0, rowGap: 1.1, soil: 0x634e36, wind: 0 },
  tomato: {
    height: 1.25, canopy: 0, rowGap: 1.7, soil: 0x5f4b34, wind: 0.02,
    side: (c, w, h, random) => {
      for (let i = 0; i < 11; i++) {
        const x = (i + 0.5) * w / 11;
        line(c, '#b99a62', 4, [x, h, x + (random() - 0.5) * 5, h * 0.03]);
        for (let k = 0; k < 34; k++) {
          dot(c, pick(['#3f7a2e', '#55943a', '#326626', '#6aa848'], random), x + (random() - 0.5) * 34, h * (0.2 + random() * 0.76), 8, 5, random() * 3);
        }
        for (let k = 0; k < 7; k++) dot(c, pick(['#d8321e', '#e8501f', '#9fb23a'], random), x + (random() - 0.5) * 28, h * (0.34 + random() * 0.55), 4.6);
      }
      line(c, '#c9b07a', 2, [0, h * 0.24, w, h * 0.24]);
      line(c, '#c9b07a', 2, [0, h * 0.55, w, h * 0.55]);
    },
  },
  ploughed: { height: 0, canopy: 0, rowGap: 0, soil: 0x6d5439, wind: 0 },
};
/** Neighbouring plots cycle through this order, so the roadside reads as a patchwork. */
const ROTATION: CropId[] = ['paddy', 'mustard', 'ripe', 'cabbage', 'paddy', 'jute', 'marigold', 'ploughed', 'maize', 'ripe', 'tomato', 'mustard'];

interface Plot {
  x: number;
  z: number;
  /** Yaw that turns local +X along the road. */
  yaw: number;
  length: number;
  depth: number;
  crop: CropId;
  outline: Point2D[];
}

interface Farmer {
  /** Figure borrowed from the pool while the player is near, or -1. */
  id: number;
  plot: Plot;
  job: 'field' | 'bund' | 'plough';
  lane: number;
  speed: number;
  phase: number;
  height: number;
}

function sideTexture(crop: Crop, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.lineCap = 'round';
  crop.side!(c, 512, 128, seeded(seed));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

function topTexture(top: NonNullable<Crop['top']>, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const random = seeded(seed);
  c.fillStyle = top.base;
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < top.count; i++) {
    dot(c, pick(top.dots, random), random() * 256, random() * 256, top.size * (0.5 + random() * 0.6), top.size * (0.3 + random() * 0.4), random() * 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** Furrowed earth: light ridges and dark gaps along the rows. */
function soilTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const random = seeded(5);
  for (let y = 0; y < 256; y++) {
    const ridge = 205 + Math.sin(y / 256 * Math.PI * 2 * 8) * 42;
    c.fillStyle = `rgb(${ridge}, ${ridge}, ${ridge})`;
    c.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 2600; i++) {
    const shade = Math.floor(120 + random() * 130);
    dot(c, `rgba(${shade}, ${shade}, ${shade}, 0.55)`, random() * 256, random() * 256, 1 + random() * 3.4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function painted(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const tint = new THREE.Color(color);
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

const block = (w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, pitch = 0) =>
  painted(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z), color);
const ball = (rx: number, ry: number, rz: number, x: number, y: number, z: number, color: THREE.ColorRepresentation) =>
  painted(new THREE.SphereGeometry(1, 10, 7).scale(rx, ry, rz).translate(x, y, z), color);

function cowGeometry(coat: number, patch: number): THREE.BufferGeometry {
  const parts = [
    ball(0.3, 0.33, 0.72, 0, 0.98, 0, coat), ball(0.25, 0.27, 0.3, 0, 1.1, -0.42, coat), ball(0.31, 0.24, 0.3, 0, 1.02, 0.22, patch),
    ball(0.12, 0.17, 0.32, 0, 0.92, -0.86, coat), ball(0.1, 0.11, 0.2, 0, 0.7, -1.06, patch),
    block(0.05, 0.6, 0.05, 0, 0.86, 0.73, patch, 0.12),
  ];
  for (const x of [-0.17, 0.17]) {
    for (const z of [-0.44, 0.46]) parts.push(painted(new THREE.CylinderGeometry(0.06, 0.045, 0.78, 6).translate(x, 0.39, z), coat));
    parts.push(painted(new THREE.ConeGeometry(0.03, 0.18, 5).rotateZ(-x * 3).translate(x * 0.55, 1.12, -0.86), 0xd9cfb8));
    parts.push(ball(0.11, 0.035, 0.05, x * 1.1, 1.0, -0.8, coat));
  }
  return mergeGeometries(parts)!;
}

/** Two-wheeled power tiller; the operator walks behind the handles. */
function tillerGeometry(): THREE.BufferGeometry {
  const parts = [
    block(0.44, 0.4, 0.72, 0, 0.72, -0.35, 0xb3261e), block(0.36, 0.14, 0.4, 0, 0.99, -0.35, 0x2b2f31),
    block(0.5, 0.1, 1.1, 0, 0.5, -0.1, 0x3a3f42), block(1.0, 0.34, 0.42, 0, 0.32, 0.52, 0x8d2018),
    block(0.07, 0.4, 0.07, 0.14, 1.2, -0.5, 0x202325),
  ];
  for (const x of [-0.42, 0.42]) {
    parts.push(painted(new THREE.CylinderGeometry(0.38, 0.38, 0.18, 14).rotateZ(Math.PI / 2).translate(x, 0.38, -0.2), 0x1b1d1e));
    parts.push(painted(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 10).rotateZ(Math.PI / 2).translate(x, 0.38, -0.2), 0xd6b52c));
    parts.push(block(0.045, 0.045, 1.35, x * 0.62, 0.92, 0.75, 0x33383a, 0.22));
  }
  return mergeGeometries(parts)!;
}

function scarecrowGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    block(0.07, 1.9, 0.07, 0, 0.95, 0, 0x7a5c38), block(1.5, 0.06, 0.06, 0, 1.36, 0, 0x7a5c38),
    block(0.5, 0.62, 0.2, 0, 1.2, 0, 0xc7472e), block(0.42, 0.19, 0.15, 0.44, 1.36, 0, 0xc7472e), block(0.42, 0.19, 0.15, -0.44, 1.36, 0, 0xc7472e),
    ball(0.17, 0.2, 0.17, 0, 1.78, 0, 0x2a2521), block(0.05, 0.05, 0.02, 0.07, 1.83, -0.165, 0xf2ead8), block(0.05, 0.05, 0.02, -0.07, 1.83, -0.165, 0xf2ead8),
    block(0.14, 0.03, 0.02, 0, 1.71, -0.165, 0xf2ead8),
  ])!;
}

function haystackGeometry(): THREE.BufferGeometry {
  const profile = [[0.001, 0], [1.25, 0], [1.55, 0.7], [1.6, 1.35], [1.25, 2.1], [0.6, 2.75], [0.12, 3.1], [0.001, 3.12]];
  return mergeGeometries([
    painted(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 14), 0xc9a653),
    painted(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5).translate(0, 3.35, 0), 0x7a5c38),
  ])!;
}

export interface Farms {
  group: THREE.Group;
  /** Plot outlines, so trees and wild grass stay out of the crops. */
  outlines: Point2D[][];
  contains(x: number, z: number): boolean;
  setNightMode(night: boolean): void;
  update(x: number, z: number, time: number, quality: GraphicsQuality): void;
}

const MAX_PLOTS = 560;
/** Farmers drawn at once: the ones closest to the player take a figure from this pool. */
const MAX_FIGURES = 72;
const FARMER_RANGE = 170;
const BUND = 0.7;

/** Fills the open land along the given roads with worked fields, farmers, cattle and tillers. */
export function buildFarms(
  roads: TrafficRoad[], grid: RoadSpatialGrid, buildings: BuildingSpatialGrid, water: WaterIndex, reserved: readonly Point2D[][],
  /** Which side of a road is farmed, -1 or 1, counted across its direction. */
  sideOf: (road: TrafficRoad) => 1 | -1,
): Farms {
  const random = seeded(1971);
  const plots: Plot[] = [];
  const cells = new Map<string, Plot[]>();
  const keep = (point: Point2D) => reserved.some((area) => pointInPolygon(point, area));
  const plotAt = (x: number, z: number, margin: number) => (cells.get(`${Math.floor(x / 48)},${Math.floor(z / 48)}`) ?? []).some((plot) => {
    const dx = x - plot.x;
    const dz = z - plot.z;
    const cos = Math.cos(plot.yaw);
    const sin = Math.sin(plot.yaw);
    return Math.abs(dx * cos - dz * sin) < plot.length / 2 + margin && Math.abs(dx * sin + dz * cos) < plot.depth / 2 + margin;
  });
  const corner = (x: number, z: number, yaw: number, along: number, across: number): Point2D => ({
    x: x + Math.cos(yaw) * along + Math.sin(yaw) * across,
    z: z - Math.sin(yaw) * along + Math.cos(yaw) * across,
  });
  const free = (x: number, z: number, yaw: number, length: number, depth: number) => {
    for (let u = 0; u <= 6; u++) for (let v = 0; v <= 5; v++) {
      const p = corner(x, z, yaw, (u / 6 - 0.5) * length, (v / 5 - 0.5) * depth);
      if (grid.blocksPlacement(p, 1.6) || buildings.blocksPlacement(p, 2.4) || water.contains(p.x, p.z, 2.5) ||
          plotAt(p.x, p.z, 0.1) || keep(p)) return false;
    }
    return true;
  };

  for (const road of roads) {
    let carry = 0;
    for (let i = 1; i < road.points.length && plots.length < MAX_PLOTS; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const span = Math.hypot(b.x - a.x, b.z - a.z);
      if (span < 1) continue;
      const ux = (b.x - a.x) / span;
      const uz = (b.z - a.z) / span;
      const yaw = Math.atan2(-uz, ux);
      let at = carry + 16;
      for (; at < span + 6 && plots.length < MAX_PLOTS; at += 31) {
        {
          const side = sideOf(road);
          let offset = road.width / 2 + 8;
          for (let row = 0; row < 4 && plots.length < MAX_PLOTS; row++) {
            const depth = 19 + random() * 5;
            const length = 29;
            const across = side * (offset + depth / 2);
            offset += depth + 0.9;
            const x = a.x + ux * at - uz * across;
            const z = a.z + uz * at + ux * across;
            // Where a full plot does not fit, try a half-length one before giving the land up
            const size = free(x, z, yaw, length, depth) ? length : free(x, z, yaw, length * 0.5, depth) ? length * 0.5 : 0;
            if (!size) continue;
            const index = Math.floor(at / 31) + i * 3 + row * 5 + (side > 0 ? 7 : 0);
            const plot: Plot = {
              x, z, yaw, length: size, depth, crop: ROTATION[index % ROTATION.length],
              outline: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => corner(x, z, yaw, u * size / 2, v * depth / 2)),
            };
            plots.push(plot);
            const reach = Math.hypot(size, depth) / 2 + 1;
            for (let cx = Math.floor((x - reach) / 48); cx <= Math.floor((x + reach) / 48); cx++) {
              for (let cz = Math.floor((z - reach) / 48); cz <= Math.floor((z + reach) / 48); cz++) {
                const cell = cells.get(`${cx},${cz}`);
                if (cell) cell.push(plot);
                else cells.set(`${cx},${cz}`, [plot]);
              }
            }
          }
        }
      }
      carry = Math.max(0, at - span - 16);
    }
  }

  const group = new THREE.Group();
  group.name = 'Farmland';
  const wind = { value: 0 };
  const ground = new StreetInstances();
  const standing = new StreetInstances();
  const details = new StreetInstances();

  // World-space UVs keep furrows and leaves the same size on every plot
  const tiled = (material: THREE.MeshLambertMaterial, metres: number) => {
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
        #include <uv_vertex>
        #ifdef USE_INSTANCING
          vMapUv = position.xz * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) / ${metres.toFixed(1)};
        #endif`);
    };
    material.customProgramCacheKey = () => `farm-tiled-${metres}`;
    return material;
  };
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const soil = tiled(new THREE.MeshLambertMaterial({ map: soilTexture() }), 6);
  const bund = new THREE.MeshLambertMaterial({ color: 0x7d7a45 });
  const strip = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  strip.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(strip.getAttribute('position').count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const stripMaterials = new Map<CropId, THREE.MeshLambertMaterial>();
  const topMaterials = new Map<CropId, THREE.MeshLambertMaterial>();
  (Object.keys(CROPS) as CropId[]).forEach((id, i) => {
    const crop = CROPS[id];
    if (crop.side) {
      const material = new THREE.MeshLambertMaterial({ map: sideTexture(crop, 300 + i), alphaTest: 0.38, side: THREE.DoubleSide, color: 0xb9bda6 });
      applyFoliageShader(material, wind, crop.wind, false);
      const base = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        base.call(material, shader, renderer);
        // Lit from above on both faces, like the leaves of a crop, and darker towards the roots
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
          .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.5 + 0.6 * smoothstep(0.0, 0.75, vMapUv.y);');
      };
      material.customProgramCacheKey = () => `farm-strip-${crop.wind}`;
      stripMaterials.set(id, material);
    }
    if (crop.top) topMaterials.set(id, tiled(new THREE.MeshLambertMaterial({ map: topTexture(crop.top, 400 + i), color: 0xd6d6c2 }), 2.6));
  });
  const painted3d = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lump = (radius: number, height: number, y: number, color: number) =>
    painted(new THREE.SphereGeometry(1, 7, 4).scale(radius, height, radius).translate(0, y, 0), color);
  const head = mergeGeometries([lump(0.48, 0.4, 0.42, 0x9cc37e), lump(0.78, 0.2, 0.24, 0x5f9656)])!;
  const tints = [0xffffff, 0xf2f6e4, 0xe6eccf, 0xfdf4dc];

  const scarecrow = scarecrowGeometry();
  const haystack = haystackGeometry();
  const cows: THREE.Matrix4[][] = [[], []];
  const ploughed: Plot[] = [];
  const matrix = new THREE.Matrix4();
  plots.forEach((plot, index) => {
    const crop = CROPS[plot.crop];
    const { x, z, yaw, length, depth } = plot;
    const wet = plot.crop === 'paddy';
    ground.add('field soil', flat, soil, x, 0.045, z, length, 1, depth, yaw, wet ? 0x5f6a50 : crop.soil);
    for (const side of [-1, 1]) {
      const edge = corner(x, z, yaw, 0, side * depth / 2);
      ground.add('field bund', cube, bund, edge.x, 0.08, edge.z, length + BUND, 0.24, BUND, yaw);
      const end = corner(x, z, yaw, side * length / 2, 0);
      ground.add('field bund', cube, bund, end.x, 0.08, end.z, BUND, 0.24, depth, yaw);
    }
    const inner = { length: length - 1.5, depth: depth - 1.5 };
    const tint = pick(tints, random);
    const size = 0.9 + random() * 0.18;
    const top = topMaterials.get(plot.crop);
    if (top) ground.add(`${plot.crop} canopy`, flat, top, x, crop.height * crop.canopy * size, z, inner.length, 1, inner.depth, yaw, tint);
    const material = stripMaterials.get(plot.crop);
    if (material) {
      const pieces = Math.max(1, Math.round(inner.length / 7));
      const piece = inner.length / pieces;
      const rows = Math.floor(inner.depth / crop.rowGap);
      for (let row = 0; row <= rows; row++) {
        const across = (row / rows - 0.5) * inner.depth;
        for (let k = 0; k < pieces; k++) {
          const p = corner(x, z, yaw, ((k + 0.5) / pieces - 0.5) * inner.length, across + (random() - 0.5) * 0.24);
          standing.add(`${plot.crop} rows`, strip, material, p.x, 0.02, p.z, piece * (random() > 0.5 ? 1 : -1), crop.height * size * (0.9 + random() * 0.2), 1, yaw, tint);
        }
      }
      if (crop.canopy) {
        // Cross rows close the view along the furrows
        const lanes = Math.floor(inner.length / 3.4);
        const parts = Math.max(1, Math.round(inner.depth / 7));
        for (let lane = 0; lane <= lanes; lane++) for (let k = 0; k < parts; k++) {
          const p = corner(x, z, yaw, (lane / lanes - 0.5) * inner.length, ((k + 0.5) / parts - 0.5) * inner.depth);
          standing.add(`${plot.crop} rows`, strip, material, p.x, 0.02, p.z, inner.depth / parts, crop.height * size, 1, yaw + Math.PI / 2, tint);
        }
      }
    }
    if (plot.crop === 'cabbage') {
      for (let v = -inner.depth / 2 + 0.6; v < inner.depth / 2; v += crop.rowGap) for (let u = -inner.length / 2 + 0.5; u < inner.length / 2; u += 1.05) {
        const p = corner(x, z, yaw, u + (random() - 0.5) * 0.16, v);
        const s = 0.46 + random() * 0.16;
        standing.add('cabbage heads', head, painted3d, p.x, 0.05, p.z, s, s, s, random() * 6, tint);
      }
    }
    if (plot.crop === 'ploughed') ploughed.push(plot);
    if (index % 9 === 4 && plot.crop !== 'jute' && plot.crop !== 'maize') {
      const p = corner(x, z, yaw, length * 0.2, depth * 0.1);
      details.add('scarecrow', scarecrow, painted3d, p.x, 0.05, p.z, 1, 1, 1, yaw + random() * 3);
    }
    if (plot.crop === 'ripe' && index % 2 === 0) {
      const p = corner(x, z, yaw, -length / 2 + 2.6, depth / 2 - 2.6);
      details.add('haystack', haystack, painted3d, p.x, 0.04, p.z, 0.85, 0.85, 0.85, random() * 6);
    }
    if (index % 7 === 2) {
      for (let k = 0; k < 2; k++) {
        const p = corner(x, z, yaw, (random() - 0.5) * length * 0.8, depth / 2 + 0.2 + random() * 0.4);
        matrix.makeRotationY(random() * 6.28).setPosition(p.x, 0.12, p.z);
        cows[(index + k) % 2].push(matrix.clone());
      }
    }
  });


  const groundGroup = ground.build('Fields');
  const standingGroup = standing.build('Standing crops');
  const detailGroup = details.build('Field details');
  group.add(groundGroup, standingGroup, detailGroup);
  const herd = cows.map((list, i) => {
    const mesh = new THREE.InstancedMesh(cowGeometry(i ? 0x8a5a36 : 0xe9e2d2, i ? 0x5f3b22 : 0x2f2a26), painted3d, Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach((m, k) => mesh.setMatrixAt(k, m));
    mesh.name = 'Cattle';
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  });

  // Farmers: weeding and harvesting between the rows, walking the bunds, and driving the tillers
  const jobs: { plot: Plot; job: Farmer['job'] }[] = [];
  plots.forEach((plot, i) => {
    if (plot.crop === 'ploughed') jobs.push({ plot, job: 'plough' });
    else if (plot.crop !== 'jute' && plot.crop !== 'maize') {
      if (i % 2 === 0) jobs.push({ plot, job: 'field' });
      if (i % 4 === 0) jobs.push({ plot, job: 'field' }, { plot, job: 'field' });
    }
    if (i % 5 === 1) jobs.push({ plot, job: 'bund' });
  });
  const crowd = new Crowd(MAX_FIGURES);
  const shirts = [0xd8d2c2, 0x3f6f9e, 0xa33c34, 0xc98a2c, 0x4d7a52, 0x8a5c9a, 0xe4ddcb];
  const lungis = [0x31507a, 0x7a3140, 0x3f6148, 0x86603a, 0x5a4a7a];
  const skins = [0x6d4630, 0x5a3925, 0x7d5338];
  const farmers: Farmer[] = jobs.map(({ plot, job }) => ({
    id: -1, plot, job, lane: random() - 0.5, speed: 0.8 + random() * 0.4, phase: random() * 100, height: 0.93 + random() * 0.1,
  }));
  const spare = Array.from({ length: MAX_FIGURES }, (_, i) =>
    crowd.add({ shirt: pick(shirts, random), pants: pick(lungis, random), skin: pick(skins, random), wrap: true, hat: i % 4 !== 3 }));
  const tillers = new THREE.InstancedMesh(tillerGeometry(), painted3d, Math.max(1, ploughed.length));
  tillers.name = 'Power tillers';
  tillers.frustumCulled = false;
  tillers.count = 0;
  group.add(crowd.mesh, tillers);

  let night = false;
  let lastX = Infinity;
  let lastZ = Infinity;
  let lastQuality: GraphicsQuality | null = null;
  const turned = new THREE.Quaternion();
  const place = new THREE.Vector3();
  const unit = new THREE.Vector3(1, 1, 1);
  /** Back-and-forth position in -1..1 with the travel direction. */
  const shuttle = (distance: number, span: number): [number, number] => {
    const lap = ((distance / span) % 2 + 2) % 2;
    return lap < 1 ? [lap - 0.5, 1] : [1.5 - lap, -1];
  };

  return {
    group,
    outlines: plots.map((plot) => plot.outline),
    contains: (x, z) => plotAt(x, z, 0.5),
    setNightMode(value) { night = value; },
    update(x, z, time, quality) {
      wind.value = time;
      if (Math.hypot(x - lastX, z - lastZ) > 14 || quality !== lastQuality) {
        lastX = x;
        lastZ = z;
        lastQuality = quality;
        const range = quality === 'high' ? 210 : quality === 'medium' ? 130 : 70;
        restrictInstances(groundGroup, x, z, quality === 'low' ? 380 : 640);
        restrictInstances(standingGroup, x, z, range);
        restrictInstances(detailGroup, x, z, range * 1.6);
        for (const mesh of herd) mesh.visible = mesh.count > 0 && Math.hypot(mesh.boundingSphere!.center.x - x, mesh.boundingSphere!.center.z - z) < mesh.boundingSphere!.radius + 260;
      }
      let tiller = 0;
      let shown = 0;
      for (const farmer of farmers) {
        const { plot } = farmer;
        if (night || (plot.x - x) ** 2 + (plot.z - z) ** 2 > FARMER_RANGE ** 2) {
          if (farmer.id >= 0) {
            crowd.hide(farmer.id);
            spare.push(farmer.id);
            farmer.id = -1;
          }
          continue;
        }
        if (farmer.id < 0) {
          const figure = spare.pop();
          if (figure === undefined) continue;
          farmer.id = figure;
        }
        shown++;
        if (farmer.job === 'field') {
          // Shuffles slowly along a row, bent over the crop
          const [at, way] = shuttle(time * 0.09 * farmer.speed + farmer.phase, plot.length);
          const p = corner(plot.x, plot.z, plot.yaw, at * (plot.length - 4), farmer.lane * (plot.depth - 4));
          const resting = Math.sin(time * 0.11 + farmer.phase) > 0.86;
          crowd.place(farmer.id, p.x, 0.05, p.z, plot.yaw - way * Math.PI / 2, time * 3.4 * farmer.speed + farmer.phase, resting ? 0 : 0.42, farmer.height, resting ? 0 : 1.12);
        } else if (farmer.job === 'bund') {
          const [at, way] = shuttle(time * 1.05 * farmer.speed + farmer.phase, plot.length);
          const p = corner(plot.x, plot.z, plot.yaw, at * plot.length, plot.depth / 2);
          crowd.place(farmer.id, p.x, 0.19, p.z, plot.yaw - way * Math.PI / 2, time * 6.4 * farmer.speed + farmer.phase, 0.42, farmer.height);
        } else {
          const span = plot.length - 7;
          const travelled = time * 0.75 + farmer.phase;
          const [at, way] = shuttle(travelled, span);
          const lanes = Math.max(1, Math.floor((plot.depth - 4) / 1.2));
          const lane = (Math.floor(travelled / span) % lanes + 0.5) / lanes - 0.5;
          const heading = plot.yaw - way * Math.PI / 2;
          const p = corner(plot.x, plot.z, plot.yaw, at * span, lane * (plot.depth - 4));
          matrix.compose(place.set(p.x, 0.02 + Math.sin(time * 21) * 0.006, p.z), turned.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading), unit);
          tillers.setMatrixAt(tiller++, matrix);
          const back = corner(plot.x, plot.z, plot.yaw, at * span - way * 1.75, lane * (plot.depth - 4));
          crowd.place(farmer.id, back.x, 0.05, back.z, heading, time * 4.6 + farmer.phase, 0.36, farmer.height, 0.16);
        }
      }
      crowd.mesh.visible = shown > 0;
      if (shown) crowd.commit(x, z);
      tillers.count = tiller;
      tillers.visible = tiller > 0;
      if (tiller) tillers.instanceMatrix.needsUpdate = true;
    },
  };
}
