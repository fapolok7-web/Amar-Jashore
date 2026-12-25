import * as THREE from 'three';
import type { OsmInfrastructure } from './osmLoader';
import type { GeoProjection, Point2D } from './projection';
import type { RoadSpatialGrid } from './roads';
import type { BuildingSpatialGrid } from './buildings';
import type { WorldPlace } from './places';
import { segmentDistanceSquared, segmentFraction } from './geometry';
import { restrictInstances, restrictTiles, StreetInstances, tileMesh } from './instances';

type Surface = { positions: number[]; indices: number[]; uv: number[] };
const newSurface = (): Surface => ({ positions: [], indices: [], uv: [] });

function strip(surface: Surface, a: Point2D, b: Point2D, y: number, width: number): void {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  if (length < 0.02) return;
  const nx = (a.z - b.z) * width / (2 * length);
  const nz = (b.x - a.x) * width / (2 * length);
  const i = surface.positions.length / 3;
  surface.positions.push(a.x + nx, y, a.z + nz, a.x - nx, y, a.z - nz,
    b.x + nx, y, b.z + nz, b.x - nx, y, b.z - nz);
  surface.uv.push(0, 0, width / 5, 0, 0, length / 5, width / 5, length / 5);
  surface.indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
}

function polygon(surface: Surface, points: Point2D[], y: number): void {
  const start = surface.positions.length / 3;
  for (const p of points) {
    surface.positions.push(p.x, y, p.z);
    surface.uv.push(p.x / 6, p.z / 6);
  }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(points.map((p) => new THREE.Vector2(p.x, p.z)), [])) {
    const p = points[a], q = points[b], r = points[c];
    const up = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z);
    surface.indices.push(start + a, start + (up > 0 ? b : c), start + (up > 0 ? c : b));
  }
}

function texture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#87827d';
  ctx.fillRect(0, 0, 128, 128);
  let bit = 84;
  for (let i = 0; i < 1900; i++) {
    bit = (Math.imul(bit, 1103515245) + 12345) >>> 0;
    ctx.fillStyle = i % 2 ? '#18171530' : '#e9ded134';
    ctx.fillRect(bit >>> 25, (bit >>> 11) & 127, i % 3 + 1, i % 4 + 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 6;
  return t;
}

export function buildInfrastructure(
  inputs: OsmInfrastructure[], projection: GeoProjection, road: RoadSpatialGrid,
  buildings: BuildingSpatialGrid, places: WorldPlace[],
): { group: THREE.Group; update: (x: number, z: number) => void } {
  const group = new THREE.Group();
  group.name = 'Railway and airport surfaces';
  const tiled: THREE.Group[] = [];
  const pavement = newSurface();
  const taxiway = newSurface();
  const apron = newSurface();
  const gravel = newSurface();
  const rails = newSurface();
  const stripeWhite = newSurface();
  const stripeYellow = newSurface();
  const sleepers = new StreetInstances();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x77665a, roughness: 0.88 });
  const platformMat = new THREE.MeshStandardMaterial({ color: 0xc6baa4, roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x6e5143, roughness: 0.62, metalness: 0.17 });
  const railSegments: { a: Point2D; b: Point2D }[] = [];
  for (const input of inputs) {
    const points = input.coords.map(([lat, lon]) => projection.project(lat, lon));
    if (input.kind === 'apron' || input.kind === 'platform') {
      const clean = points.slice();
      if (clean.length > 3 && Math.hypot(clean[0].x - clean.at(-1)!.x, clean[0].z - clean.at(-1)!.z) < 0.12) clean.pop();
      if (clean.length >= 3 && (input.kind === 'apron' || !road.footprintConflicts(clean, 0))) {
        polygon(input.kind === 'apron' ? apron : gravel, clean, input.kind === 'apron' ? 0.026 : 0.11);
      }
      continue;
    }

    let spacing = 0.38;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.06) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const along = (d: number, t = 0) => ({ x: a.x + dx * d - dz * t, z: a.z + dz * d + dx * t });
      if (input.kind === 'rail') {
        railSegments.push({ a, b });
        strip(gravel, a, b, 0.029, 2.57);
        for (const lateral of [-0.84, 0.84]) {
          for (let j = 0; j < len; j += 2.2) {
            const end = Math.min(len, j + 2.2);
            const p = along(j, lateral);
            const q = along(end, lateral);
            const overRoad = road.blocksPlacement(along((j + end) / 2, lateral), 1.1, false);
            strip(rails, p, q, overRoad ? 0.052 : 0.11, 0.087);
          }
        }
        for (let j = spacing; j < len; j += 1.22) {
          const p = along(j);
          if (!road.blocksPlacement(p, 0.78, false)) sleepers.add('rail sleepers', geometry, tieMat, p.x, 0.066, p.z, 2.24, 0.075, 0.18, Math.atan2(dx, dz));
        }
        spacing = ((spacing - len) % 1.22 + 1.22) % 1.22;
      } else if (input.kind === 'runway') {
        const width = input.width ?? 45;
        strip(pavement, a, b, 0.035, width);
        for (const side of [-1, 1]) {
          strip(stripeWhite, along(0, side * (width * 0.5 - 1.3)), along(len, side * (width * 0.5 - 1.3)), 0.041, 0.23);
        }
        for (let offset = spacing; offset < len; offset += 34) {
          strip(stripeWhite, along(offset), along(Math.min(len, offset + 17)), 0.042, 0.35);
        }
        spacing = ((spacing - len) % 34 + 34) % 34;
        if (i === 1 || i === points.length - 1) {
          const end = i === 1 ? 0 : len;
          const direction = i === 1 ? 1 : -1;
          for (let j = -11; j <= 11; j += 3.6) {
            strip(stripeWhite, along(end + direction * 7, j), along(end + direction * Math.min(25, len - 1), j), 0.045, 1.05);
          }
        }
      } else {
        strip(taxiway, a, b, 0.031, input.width ?? 12);
        strip(stripeYellow, a, b, 0.037, 0.19);
      }
    }
  }
  const station = places.find(({ amenity }) => amenity === 'train_station');
  if (station) {
    const segments = railSegments.filter(({ a, b }) => Math.hypot(a.x - b.x, a.z - b.z) >= 38);
    const near = segments.reduce<{ a: Point2D; b: Point2D } | undefined>((best, test) =>
      !best || segmentDistanceSquared(station, test) < segmentDistanceSquared(station, best) ? test : best, undefined);
    if (near && segmentDistanceSquared(station, near) < 120 ** 2) {
      const len = Math.hypot(near.b.x - near.a.x, near.b.z - near.a.z);
      const dx = (near.b.x - near.a.x) / len;
      const dz = (near.b.z - near.a.z) / len;
      const t = THREE.MathUtils.clamp(segmentFraction(station, near), 17 / len, 1 - 17 / len);
      const yaw = Math.atan2(dx, dz);
      for (const side of [-1, 1]) {
        const center = { x: near.a.x + dx * len * t + dz * 3.0 * side, z: near.a.z + dz * len * t - dx * 3.0 * side };
        const cleared = [-14, -7, 0, 7, 14].every((distance) => {
          const p = { x: center.x + dx * distance, z: center.z + dz * distance };
          return !road.blocksPlacement(p, 2, false) && !buildings.blocksPlacement(p, 2.25) &&
            railSegments.every((rail) => segmentDistanceSquared(p, rail) > 2.55 ** 2);
        });
        if (!cleared) continue;
        sleepers.add('station platform', geometry, platformMat, center.x, 0.22, center.z, 2.4, 0.44, 29, yaw);
        sleepers.add('station canopy', geometry, canopyMat, center.x, 3.22, center.z, 2.56, 0.13, 19, yaw, undefined, 0, 0.12);
        for (const pole of [-8, -4, 0, 4, 8]) {
          sleepers.add('platform canopy columns', geometry, canopyMat, center.x + dx * pole, 1.81, center.z + dz * pole, 0.15, 2.85, 0.15, yaw);
        }
      }
    }
  }
  const map = texture();
  const surfaces = [
    [pavement, 0x5a5a58, true], [taxiway, 0x66645d, true], [apron, 0xbbb5aa, true],
    [gravel, 0x846e5c, true], [rails, 0xb0a79f, false], [stripeWhite, 0xf2eee0, false], [stripeYellow, 0xe8b952, false],
  ] as const;
  for (const [surface, color, textured] of surfaces) {
    if (!surface.indices.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uv, 2));
    geo.setIndex(surface.indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color, map: textured ? map : null, roughness: color === 0xb0a79f ? 0.39 : 0.88,
      metalness: color === 0xb0a79f ? 0.38 : 0,
    }));
    mesh.receiveShadow = true;
    if (surface === rails || surface === gravel) {
      const tiles = tileMesh(mesh);
      tiled.push(tiles);
      group.add(tiles);
    } else group.add(mesh);
  }
  const ties = sleepers.build('Sleepers and station platforms');
  group.add(ties);
  return {
    group,
    update(x, z) {
      for (const tiles of tiled) restrictTiles(tiles, x, z, 420);
      restrictInstances(ties, x, z, 210);
    },
  };
}