import * as THREE from 'three';
import type { GraphicsQuality } from '../store/save';
import type { BuildingSpatialGrid } from './buildings';
import { polygonArea, polygonContainsPolygon, polygonIntersectsCapsule, polygonsOverlap, rectangle } from './geometry';
import { restrictInstances, StreetInstances } from './instances';
import type { ObstacleIndex } from './obstacles';
import type { OsmInfrastructure, OsmPark, OsmPublicSpace, OsmWaterway } from './osmLoader';
import type { GeoProjection, Point2D } from './projection';
import type { RoadSpatialGrid, TrafficRoad } from './roads';

export interface PublicPlot {
  id: string;
  center: Point2D;
  outline: Point2D[];
  width: number;
  length: number;
  yaw: number;
  usage: 'garden' | 'play' | 'football' | 'cricket' | 'court' | 'plaza';
  mapped: boolean;
}

const square = new THREE.BoxGeometry(1, 1, 1);
const disc = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
const pole = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const shrub = new THREE.IcosahedronGeometry(1, 1);

type Water = { outline: Point2D[]; area: boolean; radius: number };

function createGroundTile(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b4b0a0';
  ctx.fillRect(0, 0, 96, 96);
  let seed = 231;
  for (let i = 0; i < 850; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    ctx.fillStyle = i % 2 ? '#544f362e' : '#f3e8d440';
    ctx.fillRect((seed >>> 24) % 96, ((seed >>> 12) & 255) % 96, 1 + i % 3, 1 + i % 7);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(7);
  map.anisotropy = 4;
  return map;
}

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(24, 24, 1, 24, 24, 24);
  glow.addColorStop(0, '#ffdc9e93');
  glow.addColorStop(0.6, '#ffc6873d');
  glow.addColorStop(1, '#ffc68700');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 48, 48);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function protectedWater(waterways: OsmWaterway[], infrastructure: OsmInfrastructure[], projection: GeoProjection): Water[] {
  return [
    ...waterways.map((water) => ({
      outline: water.coords.map(([lat, lon]) => projection.project(lat, lon)), area: water.isArea,
      radius: water.waterway === 'river' ? 10.5 : water.waterway === 'canal' ? 5 : 3,
    })),
    ...infrastructure.filter(({ kind }) => kind !== 'platform').map(({ coords, kind, width }) => ({
      outline: coords.map(([lat, lon]) => projection.project(lat, lon)), area: kind === 'apron',
      radius: kind === 'rail' ? 3 : (width ?? (kind === 'runway' ? 46 : 14)) * 0.5 + 1,
    })),
  ];
}

function plotBounds(outline: readonly Point2D[]) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const { x, z } of outline) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ };
}

function intersectsProtected(outline: readonly Point2D[], reservations: Water[]): boolean {
  const { minX, minZ, maxX, maxZ } = plotBounds(outline);
  for (const area of reservations) {
    const { outline: points, radius } = area;
    const bounds = plotBounds(points);
    if (minX - radius > bounds.maxX || minZ - radius > bounds.maxZ ||
        maxX + radius < bounds.minX || maxZ + radius < bounds.minZ) continue;
    if (area.area && polygonsOverlap(outline, points, 0.8)) return true;
    if (!area.area) {
      for (let i = 1; i < points.length; i++) {
        if (polygonIntersectsCapsule(outline, { a: points[i - 1], b: points[i] }, radius)) return true;
      }
    }
  }
  return false;
}

function findPlots(
  parks: OsmPark[], publicSpaces: OsmPublicSpace[], waterways: OsmWaterway[], infrastructure: OsmInfrastructure[],
  corridors: TrafficRoad[], projection: GeoProjection, roads: RoadSpatialGrid, buildings: BuildingSpatialGrid,
): PublicPlot[] {
  const plots: PublicPlot[] = [];
  const reserved = protectedWater(waterways, infrastructure, projection);
  const safe = (outline: Point2D[]) => !roads.footprintConflicts(outline, 0.55) &&
    !buildings.footprintConflicts(outline, 0.65) && !intersectsProtected(outline, reserved) &&
    plots.every((existing) => !polygonsOverlap(outline, existing.outline, 1.4));
  const mapped = new Map<string, OsmPublicSpace>();
  for (const site of parks) mapped.set(site.id, { ...site, kind: 'park' });
  for (const site of publicSpaces) mapped.set(site.id, site);
  let grounds = 0;
  for (const site of mapped.values()) {
    if (/circle|technology/i.test(site.name ?? '')) continue;
    const outline = site.coords.map(([lat, lon]) => projection.project(lat, lon));
    if (Math.abs(polygonArea(outline)) < 145) continue;
    const { minX, minZ, maxX, maxZ } = plotBounds(outline);
    const isSport = site.kind === 'playground' || site.kind === 'pitch' || /maydan/i.test(site.name ?? '');
    const cricket = site.sport === 'cricket' || (isSport && !site.sport && ++grounds % 3 === 2);
    let heading = 0;
    let longest = 0;
    for (let i = 1; i < outline.length; i++) {
      const a = outline[i - 1];
      const b = outline[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length <= longest) continue;
      heading = Math.atan2(b.x - a.x, b.z - a.z);
      longest = length;
    }
    const layouts: [number, number, PublicPlot['usage']][] = isSport
      ? cricket ? [[28, 32, 'cricket'], [14, 24, 'cricket'], [13, 14, 'play']]
        : site.sport === 'tennis' || site.sport === 'multi'
          ? [[15, 27, 'court'], [10, 19, 'court'], [10, 13, 'play']]
          : [[29, 47, 'football'], [20, 32, 'football'], [13, 21, 'court'], [10, 14, 'play'], [7, 9, 'play']]
      : [[27, 35, 'garden'], [18, 24, 'garden'], [12, 16, 'garden'], [8, 11, 'garden']];
    const fractions = [0.5, 0.28, 0.72, 0.15, 0.85];
    let placed = false;
    for (const [width, length, usage] of layouts) {
      for (const yaw of [heading, 0, heading + Math.PI / 2]) {
        for (const z of fractions) {
          for (const x of fractions) {
            const center = { x: minX + (maxX - minX) * x, z: minZ + (maxZ - minZ) * z };
            const bounds = rectangle(center, width, length, yaw);
            if (!polygonContainsPolygon(outline, bounds) || !safe(bounds)) continue;
            plots.push({ id: site.id, center, outline: bounds, width, length, yaw, usage, mapped: true });
            placed = true;
            break;
          }
          if (placed) break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
  }

  const downtown = projection.project(23.1663, 89.209);
  const pockets: Point2D[] = [];
  for (const road of corridors) {
    if (road.tier !== 'major' && road.tier !== 'secondary') continue;
    let left = 23 + road.id % 20;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.15) continue;
      const dx = (b.x - a.x) / length;
      const dz = (b.z - a.z) / length;
      for (let t = left; t < length; t += 73) {
        const p = { x: a.x + dx * t, z: a.z + dz * t };
        if (Math.hypot(downtown.x - p.x, downtown.z - p.z) > 1780 ||
            pockets.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 105)) continue;
        if (buildings.queryRadius(p.x, p.z, 31).length < 4) continue;
        for (const side of [-1, 1]) {
          const range = road.width * 0.5 + 8.4;
          const center = { x: p.x + dz * range * side, z: p.z - dx * range * side };
          const yaw = Math.atan2(dx, dz);
          const usage = (road.id + i) % 3 === 0 ? 'play' : (road.id + i) % 3 === 1 ? 'plaza' : 'garden';
          const width = 11.1;
          const length = usage === 'plaza' ? 15 : 13.5;
          const bounds = rectangle(center, width, length, yaw);
          if (!safe(bounds)) continue;
          plots.push({ id: `pocket/${road.id}/${i}/${t}`, center, outline: bounds, width, length, yaw, usage, mapped: false });
          pockets.push(p);
          break;
        }
      }
      left = ((left - length) % 73 + 73) % 73;
    }
  }

  return plots;
}

export function buildPublicSpaces(
  parks: OsmPark[], publicSpaces: OsmPublicSpace[], waterways: OsmWaterway[], infrastructure: OsmInfrastructure[],
  corridors: TrafficRoad[], projection: GeoProjection, roads: RoadSpatialGrid, buildings: BuildingSpatialGrid,
  obstacles?: ObstacleIndex,
) {
  const group = new THREE.Group();
  group.name = 'Parks, grounds and neighborhood plazas';
  const plots = findPlots(parks, publicSpaces, waterways, infrastructure, corridors, projection, roads, buildings);
  const parts = new StreetInstances(obstacles, /lamp columns|bench|planter rims|goals|Fountain basin|net uprights|Swing frame/i, /lamp columns/i);
  const lights = new StreetInstances();
  const surface = new THREE.MeshStandardMaterial({ color: 0xffffff, map: createGroundTile(), roughness: 0.93 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const line = new THREE.MeshStandardMaterial({ color: 0xedeee0, roughness: 0.79 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.49, metalness: 0.24 });
  const wood = new THREE.MeshStandardMaterial({ color: 0xad7651, roughness: 0.85 });
  const blades = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xf1dec3, emissive: 0xffc677, emissiveIntensity: 0.06, roughness: 0.52 });
  const lightDisk = new THREE.MeshBasicMaterial({
    map: glowTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
  const water = new THREE.MeshStandardMaterial({ color: 0x4c9488, roughness: 0.22, metalness: 0.36 });
  const fountainSpray = new THREE.MeshStandardMaterial({
    color: 0xaad0ce, emissive: 0x25443d, emissiveIntensity: 0.11, roughness: 0.24, metalness: 0.14,
  });

  for (const plot of plots) {
    const { center, width, length, yaw } = plot;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const point = (u: number, v: number): Point2D => ({ x: center.x + u * cos + v * sin, z: center.z - u * sin + v * cos });
    const at = (key: string, shape: THREE.BufferGeometry, material: THREE.Material,
      x: number, y: number, z: number, w: number, h: number, d: number,
      tint?: THREE.ColorRepresentation, angle = 0, pitch = 0, roll = 0): void => {
      const p = point(x, z);
      parts.add(key, shape, material, p.x, y, p.z, w, h, d, yaw + angle, tint, pitch, roll);
    };
    const field = ['football', 'cricket', 'court'].includes(plot.usage);
    const lawn = plot.usage === 'garden' || plot.usage === 'play' || plot.usage === 'football' || plot.usage === 'cricket';
    at('Public-space ground', plane, surface, 0, 0.035, 0, width, 1, length,
      lawn ? 0x7b995d : plot.usage === 'court' ? 0x5e816b : 0xb79477);
    const w = width * 0.5, l = length * 0.5;
    const paving = field ? 0.72 : 0.99;
    for (const side of [-1, 1]) {
      at('Perimeter footpaths', plane, surface, side * (w - paving / 2), 0.044, 0, paving, 1, length, 0xd1b99c);
      at('Perimeter footpaths', plane, surface, 0, 0.044, side * (l - paving / 2), width - paving * 2, 1, paving, 0xd1b99c);
    }

    for (const side of [-1, 1]) {
      const sx = side * (w - 1.6);
      const sz = side * (l - 1.75);
      at('Park lamp columns', pole, metal, sx, 1.55, sz, 0.095, 3.07, 0.095, 0x57665c);
      at('Lantern base', disc, concrete, sx, 0.10, sz, 0.34, 0.20, 0.34, 0xc0ac86);
      at('Garden lantern', disc, lamp, sx, 3.09, sz, 0.29, 0.23, 0.29);
      const p = point(sx, sz);
      lights.add('Soft park light pools', plane, lightDisk, p.x, 0.050, p.z, 5.5, 1, 5.5);
      if (field) continue;
      const bx = side * (w - 1.57);
      at('Park benches', square, wood, bx, 0.54, 0.3, 0.40, 0.10, 1.55);
      at('Park bench backs', square, wood, bx + side * 0.16, 0.85, 0.3, 0.075, 0.26, 1.55);
      for (const end of [-0.55, 0.55]) {
        at('Bench legs', square, metal, bx, 0.24, 0.3 + end, 0.30, 0.46, 0.09, 0x655c50);
      }
      const bed = point(-sx, sz);
      at('Raised planter rims', disc, concrete, -sx, 0.19, sz, 1.35, 0.33, 1.35, 0xc2ac90);
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        parts.add('Flowers and ornamental plants', shrub, blades, bed.x + Math.cos(angle) * 0.36, 0.36,
          bed.z + Math.sin(angle) * 0.36, 0.31, 0.20 + i * 0.026, 0.31, angle, i % 2 ? 0xac6e68 : 0x718e53);
      }
    }

    if (plot.usage === 'football' || plot.usage === 'court') {
      for (const side of [-1, 1]) {
        at('Sport boundary markings', plane, line, side * (w - 1.5), 0.052, 0, 0.09, 1, length - 3);
        at('Sport boundary markings', plane, line, 0, 0.052, side * (l - 1.5), width - 3, 1, 0.09);
        if (plot.usage === 'football') {
          for (const postSide of [-1, 1]) {
            at('Football goals', pole, line, postSide * 1.8, 1.05, side * (l - 1.72), 0.095, 2.1, 0.095);
          }
          at('Football crossbars', pole, line, 0, 2.12, side * (l - 1.72), 0.09, 3.68, 0.09, undefined, 0, 0, Math.PI / 2);
        } else {
          at('Court markings', plane, line, 0, 0.053, side * (l * 0.49), width - 3, 1, 0.08);
          at('Court net uprights', pole, metal, side * (w - 1.42), 0.55, 0, 0.09, 1.11, 0.09, 0xe0d5bf);
        }
      }
      at('Center lines', plane, line, 0, 0.052, 0, width - 3, 1, 0.09);
      if (plot.usage === 'court') at('Court net', square, metal, 0, 0.74, 0, width - 2.8, 0.47, 0.034, 0x6f786d);
    } else if (plot.usage === 'cricket') {
      at('Cricket strip', plane, surface, 0, 0.045, 0, 2.65, 1, Math.min(length - 3, 20.12), 0xc2a17b);
      for (const side of [-1, 1]) {
        const crease = side * Math.min(length / 2 - 2.0, 9.85);
        at('Cricket creases', plane, line, 0, 0.053, crease + side * 0.4, 3.42, 1, 0.055);
        for (const x of [-0.11, 0, 0.11]) {
          at('Cricket wickets', pole, wood, x, 0.35, crease, 0.035, 0.70, 0.035);
        }
      }
    } else if (plot.usage === 'play') {
      at('Play area safety surface', plane, surface, 0, 0.046, 0, width * 0.55, 1, length * 0.55, 0xbd8b63);
      for (const x of [-1.62, 1.62]) for (const z of [-0.64, 0.64]) {
        at('Swing frame', pole, metal, x, 1.27, z, 0.08, 2.7, 0.08, 0x426b69, 0, z * 0.4, x * 0.045);
      }
      at('Swing crossbar', pole, metal, 0, 2.64, 0, 0.08, 3.46, 0.08, 0x87ab71, 0, 0, Math.PI / 2);
      for (const x of [-0.78, 0.78]) {
        for (const edge of [-0.28, 0.28]) at('Swing chains', pole, metal, x + edge, 1.66, 0, 0.032, 1.91, 0.032, 0xc4b18e);
        at('Swing seats', square, wood, x, 0.71, 0, 0.63, 0.075, 0.29);
      }
    } else {
      at('Garden paths', plane, surface, 0, 0.047, 0, 1.28, 1, length - 1.8, 0xcfb799);
      if (width >= 16 || plot.usage === 'plaza') {
        at('Fountain basin', disc, concrete, 0, 0.27, 0, 3.18, 0.5, 3.18, 0xbfa989);
        at('Reflective fountain water', disc, water, 0, 0.529, 0, 2.78, 0.018, 2.78);
        at('Fountain pedestal', disc, concrete, 0, 0.64, 0, 0.56, 0.46, 0.56, 0xad9e85);
        at('Fountain jet', pole, fountainSpray, 0, 1.04, 0, 0.095, 0.83, 0.095);
      }
    }
  }

  const models = parts.build('Instanced public-space surfaces and equipment');
  const illumination = lights.build('Garden lighting');
  illumination.visible = false;
  group.add(models, illumination);
  let lastX = Infinity;
  let lastZ = Infinity;
  let lastQuality: GraphicsQuality | undefined;
  return {
    group, plots, standing: models,
    setNightMode(night: boolean): void {
      illumination.visible = night;
      lamp.emissiveIntensity = night ? 1.68 : 0.06;
    },
    update(x: number, z: number, quality: GraphicsQuality, time: number): void {
      fountainSpray.emissiveIntensity = 0.16 + Math.sin(time * 3.4) * 0.08;
      if (lastQuality === quality && Math.hypot(x - lastX, z - lastZ) < 24) return;
      lastX = x;
      lastZ = z;
      lastQuality = quality;
      const radius = quality === 'high' ? 650 : quality === 'medium' ? 500 : 280;
      restrictInstances(models, x, z, radius);
      restrictInstances(illumination, x, z, radius * 0.7);
    },
  };
}