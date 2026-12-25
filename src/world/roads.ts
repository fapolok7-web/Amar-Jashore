import * as THREE from 'three';
import { keepNear } from './instances';
import type { GraphicsQuality, TimeOfDay } from '../store/save';
import type { OsmRoad } from './osmLoader';
import type { GeoProjection, Point2D } from './projection';
import {
  cellKey,
  polygonArea,
  polygonIntersectsCapsule,
  segmentDistanceSquared,
  trimOutsideCapsule,
  type Segment2D,
} from './geometry';

export type RoadTier = 'major' | 'secondary' | 'local' | 'path';

export interface RoadStyle {
  tier: RoadTier;
  width: number;
  yOffset: number;
}

const ROAD_STYLE_MAP: Record<string, RoadStyle> = {
  motorway: { tier: 'major', width: 14, yOffset: 0.18 },
  motorway_link: { tier: 'major', width: 10, yOffset: 0.175 },
  trunk: { tier: 'major', width: 13, yOffset: 0.18 },
  trunk_link: { tier: 'major', width: 9, yOffset: 0.172 },
  primary: { tier: 'major', width: 12, yOffset: 0.17 },
  primary_link: { tier: 'major', width: 8.5, yOffset: 0.165 },
  secondary: { tier: 'secondary', width: 9, yOffset: 0.14 },
  secondary_link: { tier: 'secondary', width: 7.5, yOffset: 0.135 },
  tertiary: { tier: 'secondary', width: 7, yOffset: 0.12 },
  tertiary_link: { tier: 'secondary', width: 6, yOffset: 0.115 },
  residential: { tier: 'local', width: 5, yOffset: 0.095 },
  unclassified: { tier: 'local', width: 5, yOffset: 0.09 },
  living_street: { tier: 'local', width: 4.5, yOffset: 0.088 },
  road: { tier: 'local', width: 5, yOffset: 0.088 },
  service: { tier: 'local', width: 3.5, yOffset: 0.08 },
  track: { tier: 'path', width: 3, yOffset: 0.068 },
  pedestrian: { tier: 'path', width: 3, yOffset: 0.068 },
  cycleway: { tier: 'path', width: 2.2, yOffset: 0.065 },
  footway: { tier: 'path', width: 2, yOffset: 0.062 },
  path: { tier: 'path', width: 2, yOffset: 0.062 },
  steps: { tier: 'path', width: 2, yOffset: 0.062 },
};

export function getRoadStyle(highway: string): RoadStyle {
  return ROAD_STYLE_MAP[highway] ?? { tier: 'local', width: 4.5, yOffset: 0.085 };
}

/** Large-scale asphalt variation in world space: patches, oil-dark lanes and dusty edges that never tile. */
function weatherAsphalt(material: THREE.MeshStandardMaterial, ribbon: boolean): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec2 vRoad;
      float roadHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float roadNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), f.x),
                   mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + 1.0), f.x), f.y);
      }
    `).replace('#include <map_fragment>', `
      vec3 asphalt = texture2D(map, vRoad / 2.6).rgb;
      float worn = roadNoise(vRoad / 9.0) * 0.6 + roadNoise(vRoad / 2.1) * 0.4;
      asphalt *= 0.74 + worn * 0.56;
      asphalt *= 1.0 - 0.2 * smoothstep(0.66, 0.72, roadNoise(vRoad / 5.0 + 31.0)); // tar repairs
      ${ribbon ? `
      float fromEdge = min(vMapUv.x, 1.0 - vMapUv.x);
      float dust = smoothstep(0.13, 0.0, fromEdge + (worn - 0.5) * 0.07);
      asphalt = mix(asphalt, vec3(0.2, 0.158, 0.108), dust * 0.55);
      asphalt *= 1.0 - 0.13 * smoothstep(0.075, 0.0, abs(abs(vMapUv.x - 0.5) - 0.25));` : ''}
      diffuseColor.rgb *= asphalt;
    `);
  };
  material.customProgramCacheKey = () => `asphalt-${ribbon}`;
}

interface TierBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  capPositions: number[];
  capNormals: number[];
  capUvs: number[];
  capIndices: number[];
}

function createBuffers(): TierBuffers {
  return {
    positions: [],
    normals: [],
    uvs: [],
    indices: [],
    capPositions: [],
    capNormals: [],
    capUvs: [],
    capIndices: [],
  };
}

const ASPHALT_COLORS: Record<RoadTier, number> = {
  major: 74,
  secondary: 82,
  local: 92,
  path: 122,
};

function createRoadTexture(tier: RoadTier, subtleGrain: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(256, 256);
  const tone = ASPHALT_COLORS[tier];
  let seed = 42;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const gravel = (seed >>> 26) - 32;
      const track = subtleGrain ? 3 * Math.cos((x * Math.PI) / 32) : 0;
      const grain = tone + gravel * 0.26 + track + Math.sin(x / 15 + Math.cos(y / 24)) * 2.5;
      const pixel = (y * 256 + x) * 4;
      image.data.set([grain + 2, grain + 1, grain - 2, 255], pixel);
    }
  }
  ctx.putImageData(image, 0, 0);

  if (subtleGrain && tier !== 'path') {
    ctx.strokeStyle = '#39373350';
    ctx.beginPath();
    ctx.moveTo(42, 60);
    ctx.lineTo(56, 66);
    ctx.lineTo(70, 65);
    ctx.lineTo(82, 73);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createSidewalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#554b43';
  ctx.fillRect(0, 0, 128, 128);
  const bricks = ['#926657', '#a57b67', '#ad8671', '#826258', '#b18e7b'];
  for (let y = 0; y < 8; y++) {
    for (let x = -1; x < 4; x++) {
      ctx.fillStyle = bricks[((x + 1) * 7 + y * 13) % bricks.length];
      ctx.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

let sharedPuddleTexture: THREE.CanvasTexture | undefined;

function getPuddleRoughnessTexture(): THREE.CanvasTexture {
  if (sharedPuddleTexture) return sharedPuddleTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const n =
        0.5 +
        0.22 * Math.sin(u * 2 + Math.cos(v * 3)) +
        0.16 * Math.cos(v * 2 - Math.sin(u * 2)) +
        0.12 * Math.sin(u * 5 + v * 4);
      const val = Math.max(55, Math.min(215, Math.round(70 + n * 135)));
      const idx = (y * size + x) * 4;
      image.data[idx] = val;
      image.data[idx + 1] = val;
      image.data[idx + 2] = val;
      image.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  sharedPuddleTexture = tex;
  return tex;
}

export interface TrafficRoad {
  id: number;
  points: Point2D[];
  nodeIds: number[];
  name?: string;
  width: number;
  tier: RoadTier;
  oneWay: -1 | 0 | 1;
  elevation: number;
}

export interface JunctionApproach {
  road: TrafficRoad;
  dx: number;
  dz: number;
  length: number;
}

export interface ControlledJunction {
  id: number;
  point: Point2D;
  axis: JunctionApproach;
  approaches: JunctionApproach[];
  offset: number;
  canSignal: boolean;
}

export function computeControlledJunctions(corridors: TrafficRoad[]): {
  junctions: ControlledJunction[];
  crosswalkCenters: Array<{ x: number; z: number; radius: number }>;
} {
  const nodes = new Map<number, { point: Point2D; approaches: JunctionApproach[] }>();
  for (const road of corridors) {
    for (let i = 0; i < road.points.length; i++) {
      const id = road.nodeIds[i];
      if (id === undefined) continue;
      const point = road.points[i];
      const node = nodes.get(id) ?? { point, approaches: [] };
      for (const direction of [-1, 1]) {
        const next = road.points[i + direction];
        if (!next) continue;
        const length = Math.hypot(next.x - point.x, next.z - point.z);
        if (length < 0.2) continue;
        const dx = (next.x - point.x) / length;
        const dz = (next.z - point.z) / length;
        const same = node.approaches.some((other) => other.dx * dx + other.dz * dz > 0.965);
        if (!same) node.approaches.push({ road, dx, dz, length });
      }
      nodes.set(id, node);
    }
  }

  const controlled: Point2D[] = [];
  const junctions: ControlledJunction[] = [];
  const crosswalkCenters: Array<{ x: number; z: number; radius: number }> = [];

  for (const [id, { point, approaches }] of nodes) {
    if (approaches.length < 3) continue;
    const avenues = approaches.filter((approach) => approach.road.width >= 6);
    if (avenues.length < 2) continue;
    const axis = avenues.reduce((a, b) => (a.road.width >= b.road.width ? a : b));
    if (controlled.some((other) => Math.hypot(point.x - other.x, point.z - other.z) < 31)) continue;

    const offset = id % 19;
    const canSignal = approaches.length >= 4 || (avenues.length >= 3 && axis.road.tier === 'major');
    controlled.push(point);
    junctions.push({ id, point, axis, approaches, offset, canSignal });

    for (const approach of approaches) {
      const { dx, dz, road, length } = approach;
      if (length < 8 || road.width < 4.5) continue;
      const crossingDist = Math.min(length - 1.3, Math.max(6, axis.road.width * 0.54 + 3));
      const cx = point.x + dx * crossingDist;
      const cz = point.z + dz * crossingDist;
      crosswalkCenters.push({ x: cx, z: cz, radius: 2.8 });
    }
  }

  return { junctions, crosswalkCenters };
}

export function findBoulevardSpawn(
  roads: TrafficRoad[],
  origin: Point2D,
): { point: Point2D; heading: number } | null {
  let closest = 115;
  let spawn: { point: Point2D; heading: number } | null = null;
  for (const road of roads) {
    if (road.tier !== 'major') continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 14) continue;
      const t = THREE.MathUtils.clamp(
        ((origin.x - a.x) * dx + (origin.z - a.z) * dz) / length ** 2,
        0.17,
        0.83,
      );
      const x = a.x + dx * t;
      const z = a.z + dz * t;
      const distance = Math.hypot(x - origin.x, z - origin.z);
      if (distance >= closest) continue;
      closest = distance;
      const direction = road.oneWay || (dz > 0 ? -1 : 1);
      const lane = (road.width * 0.2 * direction) / length;
      spawn = {
        point: { x: x + dz * lane, z: z - dx * lane },
        heading: Math.atan2(-dx * direction, -dz * direction),
      };
    }
  }
  return spawn;
}

interface CircleZone {
  x: number;
  z: number;
  radius: number;
  maxY: number;
  tier: RoadTier;
}

class ZoneSpatialIndex<T extends { x: number; z: number; radius: number }> {
  private readonly cellSize = 48;
  private readonly cells = new Map<string, T[]>();

  insert(zone: T): void {
    const minX = Math.floor((zone.x - zone.radius - 4) / this.cellSize);
    const maxX = Math.floor((zone.x + zone.radius + 4) / this.cellSize);
    const minZ = Math.floor((zone.z - zone.radius - 4) / this.cellSize);
    const maxZ = Math.floor((zone.z + zone.radius + 4) / this.cellSize);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const key = `${cx},${cz}`;
        let list = this.cells.get(key);
        if (!list) {
          list = [];
          this.cells.set(key, list);
        }
        list.push(zone);
      }
    }
  }

  contains(x: number, z: number, extraRadius = 0): boolean {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const list = this.cells.get(`${cx},${cz}`);
    if (!list) return false;
    for (const zItem of list) {
      const r = zItem.radius + extraRadius;
      const dx = x - zItem.x;
      const dz = z - zItem.z;
      if (dx * dx + dz * dz <= r * r) return true;
    }
    return false;
  }
}

function computePolyMiters(pts: Point2D[]): Point2D[] {
  const n = pts.length;
  if (n < 2) return pts.map(() => ({ x: 0, z: 1 }));

  const closed = Math.hypot(pts[0].x - pts[n - 1].x, pts[0].z - pts[n - 1].z) < 0.5;
  const segNormals: Point2D[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dz = pts[i + 1].z - pts[i].z;
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) segNormals.push({ x: -dz / len, z: dx / len });
    else segNormals.push({ x: 0, z: 1 });
  }

  const miters: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const nPrev =
      i > 0
        ? segNormals[i - 1]
        : closed
          ? segNormals[segNormals.length - 1]
          : segNormals[0];
    const nNext =
      i < n - 1
        ? segNormals[i]
        : closed
          ? segNormals[0]
          : segNormals[segNormals.length - 1];

    const mx = nPrev.x + nNext.x;
    const mz = nPrev.z + nNext.z;
    const mLen = Math.hypot(mx, mz);
    if (mLen < 1e-4) {
      miters.push(nNext);
      continue;
    }
    const ux = mx / mLen;
    const uz = mz / mLen;
    const dot = ux * nNext.x + uz * nNext.z;
    const scale = Math.min(1.65, 1 / Math.max(0.55, dot));
    miters.push({ x: ux * scale, z: uz * scale });
  }
  return miters;
}

function appendSidewalkPolyline(
  bufferAt: (x: number, z: number, key: 'sidewalk' | 'curb') => TierBuffers,
  pts: Point2D[],
  miters: Point2D[],
  style: RoadStyle,
  roadId: number,
  roads: RoadSpatialGrid,
): void {
  const half = style.width * 0.5;
  const pavementWidth = style.tier === 'major' ? 1.65 : style.tier === 'secondary' ? 1.15 : 0.85;
  const top = style.yOffset + 0.12;

  for (const side of [-1, 1]) {
    let distCursor = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.2) continue;

      const ma = miters[i];
      const mb = miters[i + 1];
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const pavement = bufferAt(midX, midZ, 'sidewalk');
      const curb = bufferAt(midX, midZ, 'curb');

      const pointAt = (t: number, offset: number, y: number): [number, number, number] => {
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        const nx = ma.x + (mb.x - ma.x) * t;
        const nz = ma.z + (mb.z - ma.z) * t;
        return [px + nx * side * offset, y, pz + nz * side * offset];
      };

      const dx = (b.x - a.x) / length;
      const dz = (b.z - a.z) / length;
      const write = (
        buf: TierBuffers,
        t0: number,
        t1: number,
        inner: number,
        outer: number,
        low: number,
        high: number,
        normal: number[],
        repeat: number,
      ) => {
        const base = buf.positions.length / 3;
        buf.positions.push(
          ...pointAt(t0, inner, low),
          ...pointAt(t0, outer, high),
          ...pointAt(t1, inner, low),
          ...pointAt(t1, outer, high),
        );
        for (let k = 0; k < 4; k++) buf.normals.push(...normal);
        const d0 = distCursor + t0 * length;
        const d1 = distCursor + t1 * length;
        buf.uvs.push(0, d0 / repeat, 1, d0 / repeat, 0, d1 / repeat, 1, d1 / repeat);
        if (side > 0) {
          buf.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        } else {
          buf.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      };

      const stepM = 1.25;
      let runStartT: number | null = null;
      const flushRun = (endT: number) => {
        if (runStartT === null || (endT - runStartT) * length < 0.5) {
          runStartT = null;
          return;
        }
        write(pavement, runStartT, endT, half + 0.18, half + pavementWidth, top, top, [0, 1, 0], 1.15);
        write(
          curb,
          runStartT,
          endT,
          half - 0.04,
          half + 0.18,
          style.yOffset + 0.004,
          top + 0.008,
          [dz * side * 0.65, 0.76, -dx * side * 0.65],
          2.4,
        );
        runStartT = null;
      };

      for (let d = 0; d < length; d += stepM) {
        const dEnd = Math.min(length, d + stepM);
        const t0 = d / length;
        const tMid = ((d + dEnd) * 0.5) / length;
        const [ix, , iz] = pointAt(tMid, half + 0.28, 0);
        const [ox, , oz] = pointAt(tMid, half + pavementWidth * 0.9, 0);

        const blocked =
          roads.blocksPlacement({ x: ix, z: iz }, 0.08, false, roadId, true) ||
          roads.blocksPlacement({ x: ox, z: oz }, 0.08, false, roadId, true);

        if (blocked) {
          flushRun(t0);
        } else {
          if (runStartT === null) runStartT = t0;
        }
      }
      flushRun(1);
      distCursor += length;
    }
  }
}

function appendMarkingQuad(
  buf: TierBuffers,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfW: number,
  y: number,
): void {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.1) return;
  const nx = (-dz / len) * halfW;
  const nz = (dx / len) * halfW;
  const base = buf.positions.length / 3;
  buf.positions.push(
    ax + nx, y, az + nz,
    ax - nx, y, az - nz,
    bx + nx, y, bz + nz,
    bx - nx, y, bz - nz,
  );
  for (let i = 0; i < 4; i++) buf.normals.push(0, 1, 0);
  buf.uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
  buf.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
}

function appendRoadMarkings(
  bufferAt: (x: number, z: number, key: 'markWhite' | 'markYellow') => TierBuffers,
  pts: Point2D[],
  miters: Point2D[],
  width: number,
  yOffset: number,
  roadId: number,
  roads: RoadSpatialGrid,
  junctions: ZoneSpatialIndex<CircleZone>,
  crosswalks: ZoneSpatialIndex<{ x: number; z: number; radius: number }>,
): void {
  const halfW = width * 0.5;
  const edgeOffset = halfW - 0.36;
  const edgeY = yOffset + 0.011;
  const centerY = yOffset + 0.013;

  let dashCursor = 0;
  const dashPeriod = 9.5;
  const dashOn = 4.0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) continue;

    const ux = dx / len;
    const uz = dz / len;
    const ma = miters[i];
    const mb = miters[i + 1];
    const yellowBuf = bufferAt((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 'markYellow');
    const whiteBuf = bufferAt((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 'markWhite');

    const edgePoint = (t: number, side: -1 | 1, offset: number): [number, number] => {
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const nx = ma.x + (mb.x - ma.x) * t;
      const nz = ma.z + (mb.z - ma.z) * t;
      return [px + nx * side * offset, pz + nz * side * offset];
    };

    // 1. Mitered yellow edge lines (continuous around curves & unbroken on T-junction backs)
    const edgeStep = 1.4;
    for (const side of [-1, 1] as const) {
      let runStartT: number | null = null;
      const flushEdge = (endT: number) => {
        if (runStartT === null || (endT - runStartT) * len < 0.5) {
          runStartT = null;
          return;
        }
        const [ax, az] = edgePoint(runStartT, side, edgeOffset);
        const [bx, bz] = edgePoint(endT, side, edgeOffset);
        appendMarkingQuad(yellowBuf, ax, az, bx, bz, 0.11, edgeY);
        runStartT = null;
      };

      for (let d = 0; d < len; d += edgeStep) {
        const dEnd = Math.min(len, d + edgeStep);
        const t0 = d / len;
        const tMid = ((d + dEnd) * 0.5) / len;
        const [mx, mz] = edgePoint(tMid, side, edgeOffset);
        const blocked = roads.isOnOtherRoad({ x: mx, z: mz }, roadId, 0.65);
        if (blocked) {
          flushEdge(t0);
        } else {
          if (runStartT === null) runStartT = t0;
        }
      }
      flushEdge(1);
    }

    // 2. White dashed center line (skips junctions, crosswalks, and overlapping roads)
    const dashStep = 1.0;
    for (let d = 0; d < len; d += dashStep) {
      const dEnd = Math.min(len, d + dashStep);
      const midDist = (d + dEnd) * 0.5;
      const phase = (dashCursor + midDist) % dashPeriod;
      if (phase > dashOn) continue;

      const mx = a.x + ux * midDist;
      const mz = a.z + uz * midDist;
      const blocked =
        junctions.contains(mx, mz, 1.4) ||
        crosswalks.contains(mx, mz, 0.35) ||
        roads.isOnOtherRoad({ x: mx, z: mz }, roadId, 0.25);
      if (blocked) continue;

      appendMarkingQuad(
        whiteBuf,
        a.x + ux * d,
        a.z + uz * d,
        a.x + ux * dEnd,
        a.z + uz * dEnd,
        0.115,
        centerY,
      );
    }

    dashCursor += len;
  }
}

function surfaceMesh(buf: TierBuffers, material: THREE.Material, name: string): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geometry.setIndex(buf.indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

function appendDiskCap(
  buf: TierBuffers,
  x: number,
  z: number,
  radius: number,
  y: number,
  segments = 12,
): void {
  const base = buf.capPositions.length / 3;
  buf.capPositions.push(x, y, z);
  buf.capNormals.push(0, 1, 0);
  buf.capUvs.push(0.5, 0.5);
  for (let s = 0; s < segments; s++) {
    const ang = (s / segments) * Math.PI * 2;
    buf.capPositions.push(x + Math.cos(ang) * radius, y, z + Math.sin(ang) * radius);
    buf.capNormals.push(0, 1, 0);
    buf.capUvs.push(0.5 + 0.5 * Math.cos(ang), 0.5 + 0.5 * Math.sin(ang));
  }
  for (let s = 0; s < segments; s++) {
    const next = (s + 1) % segments;
    buf.capIndices.push(base, base + 1 + next, base + 1 + s);
  }
}

function appendRibbonPolyline(
  buffersAt: (x: number, z: number) => TierBuffers,
  points: Point2D[],
  width: number,
  y: number,
  trimStartM = 0,
  trimEndM = 0,
): void {
  const halfW = width * 0.5;
  let distAccum = 0;

  for (let i = 0; i < points.length - 1; i++) {
    let a = points[i];
    let b = points[i + 1];
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    let len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    // Pull back terminating road ends slightly into junction pads so corners never poke out
    const startPull = i === 0 && trimStartM > 0 ? Math.min(len * 0.35, trimStartM) : 0;
    const endPull = i === points.length - 2 && trimEndM > 0 ? Math.min(len * 0.35, trimEndM) : 0;
    if (startPull > 0 || endPull > 0) {
      const ux = dx / len;
      const uz = dz / len;
      a = { x: a.x + ux * startPull, z: a.z + uz * startPull };
      b = { x: b.x - ux * endPull, z: b.z - uz * endPull };
      dx = b.x - a.x;
      dz = b.z - a.z;
      len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
    }

    const buf = buffersAt((a.x + b.x) * 0.5, (a.z + b.z) * 0.5);
    const nx = (-dz / len) * halfW;
    const nz = (dx / len) * halfW;
    const v0 = distAccum / 14;
    distAccum += len;
    const v1 = distAccum / 14;

    const base = buf.positions.length / 3;
    buf.positions.push(
      a.x + nx, y, a.z + nz,
      a.x - nx, y, a.z - nz,
      b.x + nx, y, b.z + nz,
      b.x - nx, y, b.z - nz,
    );
    for (let k = 0; k < 4; k++) {
      buf.normals.push(0, 1, 0);
    }
    buf.uvs.push(0, v0, 1, v0, 0, v1, 1, v1);
    buf.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  // Smooth corner caps at internal bends slightly underneath ribbon
  const capY = y - 0.002;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    appendDiskCap(buffersAt(p.x, p.z), p.x, p.z, halfW, capY, 8);
  }
}

interface RoadSegmentEntry extends Segment2D {
  roadId: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  sidewalk: number;
  drivable: boolean;
  elevation: number;
}

export class RoadSpatialGrid {
  private readonly cellSize = 50;
  private readonly cells = new Map<number, RoadSegmentEntry[]>();

  addPolyline(
    pts: Point2D[],
    width: number,
    sidewalk = 0,
    drivable = true,
    roadId = 0,
    elevation = 0,
  ): void {
    const halfWidth = width * 0.5;
    const indexWidth = halfWidth + sidewalk + 10;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (Math.hypot(b.x - a.x, b.z - a.z) < 0.025) continue;
      const seg: RoadSegmentEntry = {
        roadId,
        a,
        b,
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        halfWidth,
        sidewalk,
        drivable,
        elevation,
      };
      const minCx = Math.floor((Math.min(a.x, b.x) - indexWidth) / this.cellSize);
      const maxCx = Math.floor((Math.max(a.x, b.x) + indexWidth) / this.cellSize);
      const minCz = Math.floor((Math.min(a.z, b.z) - indexWidth) / this.cellSize);
      const maxCz = Math.floor((Math.max(a.z, b.z) + indexWidth) / this.cellSize);

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = cellKey(cx, cz);
          let list = this.cells.get(key);
          if (!list) {
            list = [];
            this.cells.set(key, list);
          }
          list.push(seg);
        }
      }
    }
  }

  isOnRoad(x: number, z: number, margin = 0): boolean {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const list = this.cells.get(cellKey(cx, cz));
    if (!list) return false;

    const point = { x, z };
    return list.some(
      (segment) =>
        segment.drivable &&
        segmentDistanceSquared(point, segment) <= Math.max(0, segment.halfWidth + margin) ** 2,
    );
  }

  /** Height of the paved surface under a point: asphalt first, then raised sidewalk, else ground (0). */
  surfaceHeight(x: number, z: number): number {
    const list = this.cells.get(cellKey(Math.floor(x / this.cellSize), Math.floor(z / this.cellSize)));
    if (!list) return 0;
    const point = { x, z };
    let asphalt = 0;
    let pavement = 0;
    for (const segment of list) {
      const reach = segment.halfWidth + segment.sidewalk;
      const distanceSq = segmentDistanceSquared(point, segment);
      if (distanceSq > reach * reach) continue;
      if (distanceSq <= segment.halfWidth * segment.halfWidth) asphalt = Math.max(asphalt, segment.elevation);
      else pavement = Math.max(pavement, segment.elevation + 0.12);
    }
    return asphalt || pavement;
  }

  isOnOtherRoad(point: Point2D, excludeRoadId: number, margin = 0): boolean {
    const cx = Math.floor(point.x / this.cellSize);
    const cz = Math.floor(point.z / this.cellSize);
    const list = this.cells.get(cellKey(cx, cz));
    if (!list) return false;
    return list.some(
      (segment) =>
        segment.drivable &&
        segment.roadId !== excludeRoadId &&
        segmentDistanceSquared(point, segment) <= Math.max(0, segment.halfWidth + margin) ** 2,
    );
  }

  blocksPlacement(
    point: Point2D,
    radius: number,
    includeSidewalk = true,
    excludeRoadId?: number,
    drivableOnly = false,
  ): boolean {
    const key = cellKey(Math.floor(point.x / this.cellSize), Math.floor(point.z / this.cellSize));
    return (this.cells.get(key) ?? []).some(
      (segment) =>
        (!drivableOnly || segment.drivable) &&
        (excludeRoadId === undefined || segment.roadId !== excludeRoadId) &&
        segmentDistanceSquared(point, segment) <=
          (segment.halfWidth + radius + (includeSidewalk ? segment.sidewalk : 0)) ** 2,
    );
  }

  nearMainRoad(point: Point2D, margin: number): boolean {
    const key = cellKey(Math.floor(point.x / this.cellSize), Math.floor(point.z / this.cellSize));
    return (this.cells.get(key) ?? []).some(
      (segment) =>
        segment.sidewalk > 0 &&
        segmentDistanceSquared(point, segment) <= (segment.halfWidth + margin) ** 2,
    );
  }

  private footprintSegments(points: readonly Point2D[]): Set<RoadSegmentEntry> {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const point of points) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.z);
      bottom = Math.max(bottom, point.z);
    }
    const segments = new Set<RoadSegmentEntry>();
    for (let x = Math.floor(left / this.cellSize); x <= Math.floor(right / this.cellSize); x++) {
      for (let z = Math.floor(top / this.cellSize); z <= Math.floor(bottom / this.cellSize); z++) {
        for (const segment of this.cells.get(cellKey(x, z)) ?? []) {
          const radius = segment.halfWidth + segment.sidewalk + 1.6;
          if (
            Math.max(segment.ax, segment.bx) + radius < left ||
            Math.min(segment.ax, segment.bx) - radius > right ||
            Math.max(segment.az, segment.bz) + radius < top ||
            Math.min(segment.az, segment.bz) - radius > bottom
          ) {
            continue;
          }
          segments.add(segment);
        }
      }
    }
    return segments;
  }

  footprintConflicts(points: readonly Point2D[], setback = 0.9): boolean {
    if (points.length < 3) return false;
    for (const segment of this.footprintSegments(points)) {
      if (polygonIntersectsCapsule(points, segment, segment.halfWidth + segment.sidewalk + setback)) {
        return true;
      }
    }
    return false;
  }

  fitBuildingFootprint(points: Point2D[]): Point2D[] {
    const minimumArea = Math.max(1.25, Math.abs(polygonArea(points)) * 0.17);
    let footprint = points;
    for (const segment of this.footprintSegments(points)) {
      footprint = trimOutsideCapsule(
        footprint,
        segment,
        segment.halfWidth + segment.sidewalk + 0.9,
        minimumArea,
      );
      if (footprint.length < 3) return [];
    }
    return footprint;
  }

  launchHeading(point: Point2D, preferredHeading: number): number {
    const cx = Math.floor(point.x / this.cellSize);
    const cz = Math.floor(point.z / this.cellSize);
    const segments = this.cells.get(cellKey(cx, cz)) ?? [];
    let heading = preferredHeading;
    let bestScore = Infinity;
    for (const segment of segments) {
      if (!segment.drivable) continue;
      const dx = segment.bx - segment.ax;
      const dz = segment.bz - segment.az;
      const length = Math.hypot(dx, dz);
      if (length < 0.1) continue;
      const t = THREE.MathUtils.clamp(
        ((point.x - segment.ax) * dx + (point.z - segment.az) * dz) / (length * length),
        0,
        1,
      );
      const distance = Math.hypot(point.x - segment.ax - dx * t, point.z - segment.az - dz * t);
      for (const direction of [-1, 1]) {
        const angle = Math.atan2(-dx * direction, -dz * direction);
        const alignment = Math.cos(angle - preferredHeading);
        const room = (direction === 1 ? 1 - t : t) * length;
        const score =
          distance * 2 - alignment * 1.6 - Math.min(room, 9) * 0.18 - segment.halfWidth * 0.15;
        if (score >= bestScore) continue;
        bestScore = score;
        heading = angle;
      }
    }
    return heading;
  }
}

const TIER_PRIORITY: Record<RoadTier, number> = {
  major: 3,
  secondary: 2,
  local: 1,
  path: 0,
};

export function buildRoadMeshes(
  roads: OsmRoad[],
  projection: GeoProjection,
): {
  group: THREE.Group;
  roadCount: number;
  roadGrid: RoadSpatialGrid;
  trafficRoads: TrafficRoad[];
  setRoadAtmosphere: (mode: TimeOfDay) => void;
  updateVisibility: (x: number, z: number, quality: GraphicsQuality, reach?: number) => void;
} {
  const tileSize = 384;
  const tiers: RoadTier[] = ['major', 'secondary', 'local', 'path'];
  type BufferKey = RoadTier | 'sidewalk' | 'curb' | 'markWhite' | 'markYellow';
  const tiles = new Map<string, Partial<Record<BufferKey, TierBuffers>>>();
  const bufferAt = (x: number, z: number, key: BufferKey) => {
    const tileKey = `${Math.floor(x / tileSize)},${Math.floor(z / tileSize)}`;
    let tile = tiles.get(tileKey);
    if (!tile) {
      tile = {};
      tiles.set(tileKey, tile);
    }
    return (tile[key] ??= createBuffers());
  };

  const roadGrid = new RoadSpatialGrid();
  const trafficRoads: TrafficRoad[] = [];

  const projected = roads
    .filter((road) => road.coords.length >= 2)
    .map((road) => {
      const base = getRoadStyle(road.highway);
      const oneWay: TrafficRoad['oneWay'] =
        road.oneway === '-1' ? -1 : /^(yes|true|1)$/.test(road.oneway ?? '') ? 1 : 0;
      const style =
        oneWay && base.tier === 'major'
          ? { ...base, width: THREE.MathUtils.clamp((road.lanes ?? 2) * 3.15 + 0.35, 4.2, base.width) }
          : base;
      const pts = road.coords.map(([lat, lon]) => projection.project(lat, lon));
      const sidewalk =
        style.tier === 'major' ? 1.65 : style.tier === 'secondary' ? 1.15 : style.tier === 'local' ? 0.85 : 0;
      roadGrid.addPolyline(pts, style.width, sidewalk, style.tier !== 'path', road.id, style.yOffset);
      return { road, pts, style, oneWay };
    });

  // Detect all multi-road junction nodes (shared nodeIds across drivable roads)
  const nodeMeet = new Map<
    number,
    { point: Point2D; maxWidth: number; maxY: number; tier: RoadTier; roadIds: Set<number> }
  >();
  for (const { road, pts, style } of projected) {
    if (style.tier === 'path') continue;
    for (let i = 0; i < road.nodeIds.length; i++) {
      const nid = road.nodeIds[i];
      const pt = pts[i];
      const entry = nodeMeet.get(nid);
      if (!entry) {
        nodeMeet.set(nid, {
          point: pt,
          maxWidth: style.width,
          maxY: style.yOffset,
          tier: style.tier,
          roadIds: new Set([road.id]),
        });
      } else {
        entry.roadIds.add(road.id);
        if (style.width > entry.maxWidth) entry.maxWidth = style.width;
        if (style.yOffset > entry.maxY) entry.maxY = style.yOffset;
        if (TIER_PRIORITY[style.tier] > TIER_PRIORITY[entry.tier]) entry.tier = style.tier;
      }
    }
  }

  const junctionIndex = new ZoneSpatialIndex<CircleZone>();
  const junctionPadZones: CircleZone[] = [];
  for (const info of nodeMeet.values()) {
    if (info.roadIds.size < 2) continue;
    const zone: CircleZone = {
      x: info.point.x,
      z: info.point.z,
      radius: info.maxWidth * 0.52 + 0.4,
      maxY: info.maxY,
      tier: info.tier,
    };
    junctionIndex.insert(zone);
    junctionPadZones.push(zone);
  }

  for (const { road, pts, style, oneWay } of projected) {
    // Micro-elevation per road ID prevents coplanar z-fighting between same-tier roads
    const microY = style.yOffset + (road.id % 13) * 0.0005;

    const firstNid = road.nodeIds[0];
    const lastNid = road.nodeIds[road.nodeIds.length - 1];
    const firstMeet = nodeMeet.get(firstNid);
    const lastMeet = nodeMeet.get(lastNid);
    const trimStart =
      style.tier !== 'path' && firstMeet && firstMeet.roadIds.size > 1
        ? Math.max(0, firstMeet.maxWidth * 0.25)
        : 0;
    const trimEnd =
      style.tier !== 'path' && lastMeet && lastMeet.roadIds.size > 1
        ? Math.max(0, lastMeet.maxWidth * 0.25)
        : 0;

    appendRibbonPolyline(
      (x, z) => bufferAt(x, z, style.tier),
      pts,
      style.width,
      microY,
      trimStart,
      trimEnd,
    );

    if (style.tier !== 'path') {
      trafficRoads.push({
        id: road.id,
        points: pts,
        nodeIds: road.nodeIds,
        name: road.name,
        width: style.width,
        tier: style.tier,
        oneWay,
        elevation: style.yOffset,
      });
    }
  }

  // Add clean asphalt junction pads slightly above meeting road ends
  for (const zone of junctionPadZones) {
    appendDiskCap(
      bufferAt(zone.x, zone.z, zone.tier),
      zone.x,
      zone.z,
      zone.radius,
      zone.maxY + 0.007,
      14,
    );
  }

  // Compute crosswalk positions so dashed center lines stop before crosswalks
  const { crosswalkCenters } = computeControlledJunctions(trafficRoads);
  const crosswalkIndex = new ZoneSpatialIndex<{ x: number; z: number; radius: number }>();
  for (const cw of crosswalkCenters) {
    crosswalkIndex.insert(cw);
  }

  // Generate clean mitered lane markings & continuous sidewalks (all drivable roads including local sub-roads)
  for (const { road, pts, style } of projected) {
    if (style.tier === 'path') continue;
    const miters = computePolyMiters(pts);
    if (style.tier === 'major' || style.tier === 'secondary') {
      appendRoadMarkings(
        (x, z, key) => bufferAt(x, z, key),
        pts,
        miters,
        style.width,
        style.yOffset,
        road.id,
        roadGrid,
        junctionIndex,
        crosswalkIndex,
      );
    }

    appendSidewalkPolyline(
      (x, z, key) => bufferAt(x, z, key),
      pts,
      miters,
      style,
      road.id,
      roadGrid,
    );
  }

  const group = new THREE.Group();
  group.name = 'Roads';

  const materials = new Map(
    tiers.map((tier) => {
      const asphalt = createRoadTexture(tier, true);
      const capAsphalt = createRoadTexture(tier, false);
      return [
        tier,
        {
          ribbon: new THREE.MeshStandardMaterial({
            map: asphalt,
            bumpMap: asphalt,
            bumpScale: 0.015,
            roughness: 0.86,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          }),
          cap: new THREE.MeshStandardMaterial({
            map: capAsphalt,
            roughness: 0.88,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        },
      ];
    }),
  );

  for (const tile of tiles.values()) {
    for (const tier of tiers) {
      const buf = tile[tier];
      const mats = materials.get(tier)!;
      if (!buf) continue;
      if (buf.indices.length) group.add(surfaceMesh(buf, mats.ribbon, `Roads-${tier}`));
      if (buf.capIndices.length) {
        const caps = {
          ...buf,
          positions: buf.capPositions,
          normals: buf.capNormals,
          uvs: buf.capUvs,
          indices: buf.capIndices,
        };
        group.add(surfaceMesh(caps, mats.cap, `Road-corners-${tier}`));
      }
    }
  }

  for (const { ribbon, cap } of materials.values()) {
    weatherAsphalt(ribbon, true);
    weatherAsphalt(cap, false);
  }

  const whiteMarkMat = new THREE.MeshStandardMaterial({
    color: 0xeae6d7,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const yellowMarkMat = new THREE.MeshStandardMaterial({
    color: 0xd2a749,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 16;
  curbCanvas.height = 64;
  const curbCtx = curbCanvas.getContext('2d')!;
  curbCtx.fillStyle = '#292923';
  curbCtx.fillRect(0, 0, 16, 64);
  curbCtx.fillStyle = '#dbb23a';
  curbCtx.fillRect(0, 0, 16, 32);
  const curbMap = new THREE.CanvasTexture(curbCanvas);
  curbMap.colorSpace = THREE.SRGBColorSpace;
  curbMap.wrapT = THREE.RepeatWrapping;
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: createSidewalkTexture(),
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbMap,
    roughness: 0.82,
    side: THREE.DoubleSide,
  });

  for (const tile of tiles.values()) {
    if (tile.markWhite?.indices.length) {
      group.add(surfaceMesh(tile.markWhite, whiteMarkMat, 'Road-markings-white'));
    }
    if (tile.markYellow?.indices.length) {
      group.add(surfaceMesh(tile.markYellow, yellowMarkMat, 'Road-markings-yellow'));
    }
    if (tile.sidewalk?.indices.length) group.add(surfaceMesh(tile.sidewalk, sidewalkMat, 'Brick sidewalks'));
    if (tile.curb?.indices.length) group.add(surfaceMesh(tile.curb, curbMat, 'Raised curbs'));
  }

  for (const child of group.children) (child as THREE.Mesh).geometry.computeBoundingSphere();
  /** Fine detail (paint, kerbs, corner fillets) stops well before the asphalt itself does. */
  const reach = new Map(group.children.map((child) => [child,
    /markings|curbs|corners|sidewalks/.test(child.name) ? 0.45 : /path|local/.test(child.name) ? 0.7 : 1]));
  const updateVisibility = (x: number, z: number, quality: GraphicsQuality, further = 1): void => {
    const far = (quality === 'low' ? 560 : 960) * further;
    keepNear(group, (child) => {
      const { center, radius } = (child as THREE.Mesh).geometry.boundingSphere!;
      return Math.hypot(center.x - x, center.z - z) - radius < far * reach.get(child)!;
    });
  };

  const puddleMap = getPuddleRoughnessTexture();
  let lastRain: boolean | null = null;

  const setRoadAtmosphere = (mode: TimeOfDay): void => {
    const isRain = mode === 'rain';
    const isGolden = mode === 'golden';
    const needsRecompile = lastRain !== isRain;
    lastRain = isRain;

    for (const [tier, mats] of materials) {
      const isDrivable = tier !== 'path';
      for (const mat of [mats.ribbon, mats.cap]) {
        const isCap = mat === mats.cap;
        if (isRain) {
          mat.color.setHex(isDrivable ? 0x7b8591 : 0xb4bbc4);
          mat.roughness = isDrivable ? (isCap ? 0.48 : 0.42) : 0.68;
          mat.envMapIntensity = isDrivable ? 1.85 : 1.15;
          mat.roughnessMap = isDrivable ? puddleMap : null;
        } else {
          mat.color.setHex(isDrivable ? 0xd2d6dc : 0xffffff);
          mat.roughness = isDrivable ? 0.9 : 0.95;
          mat.envMapIntensity = isGolden ? 0.8 : 0.6;
          mat.roughnessMap = null;
        }
        if (needsRecompile && isDrivable) {
          mat.needsUpdate = true;
        }
      }
    }

    whiteMarkMat.roughness = isRain ? 0.34 : 0.82;
    whiteMarkMat.envMapIntensity = isRain ? 1.25 : 1.0;
    yellowMarkMat.roughness = isRain ? 0.34 : 0.82;
    yellowMarkMat.envMapIntensity = isRain ? 1.25 : 1.0;

    sidewalkMat.color.setHex(isRain ? 0xc2c7ce : 0xffffff);
    sidewalkMat.roughness = isRain ? 0.54 : 0.95;
    sidewalkMat.envMapIntensity = isRain ? 1.2 : 1.0;

    curbMat.color.setHex(isRain ? 0xc6cbd2 : 0xffffff);
    curbMat.roughness = isRain ? 0.48 : 0.82;
    curbMat.envMapIntensity = isRain ? 1.2 : 1.0;
  };

  return { group, roadCount: projected.length, roadGrid, trafficRoads, setRoadAtmosphere, updateVisibility };
}
