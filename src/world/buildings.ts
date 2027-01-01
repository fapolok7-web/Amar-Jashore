import * as THREE from 'three';
import type { OsmBuilding } from './osmLoader';
import type { GeoProjection, Point2D } from './projection';
import type { RoadSpatialGrid } from './roads';
import type { WorldPlace } from './places';
import type { GraphicsQuality } from '../store/save';
import { Pad } from './landmarkKit';
import { cellKey, pointInPolygon, polygonArea, polygonsOverlap, segmentDistanceSquared } from './geometry';
import { buildingProfile, Facade, facadeMaterial, makeFacadeAtlas, stableHash, type FacadeId } from './facades';
import { keepNear, restrictInstances, StreetInstances } from './instances';
import { LandmarkLayer, LANDMARKS, NEW_TERMINAL } from './landmarks';
import { DARATANA_HEIGHTS, daratanaExtras } from './daratana';
import { JAIL_ROAD_HEIGHTS, jailRoadExtras } from './jailRoad';
import { jailRoadEastExtras } from './jailRoadEast';
import { palbariRoadExtras } from './palbariRoad';
import { arabpurRoadExtras } from './arabpurRoad';
import { airportRoadExtras } from './airportRoad';
import { bypassRoadExtras } from './bypassRoad';
import { chanchraRoadExtras } from './chanchraRoad';
import { rnRoadExtras } from './rnRoad';
import { moniharExtras } from './monihar';
import { newMarketRoadExtras } from './newMarketRoad';
import { railRoadExtras } from './railRoad';
import { MUJIB_ROAD_HEIGHTS, mujibRoadWalls } from './mujibRoad';
import { buildCitySigns, buildCommercialFrontages, restrictMeshes, type CitySign, type CommercialSite } from './commercial';

const DISTRICT_CHUNK = 176;
const CIVIC_TYPES: Record<string, string> = {
  hospital: 'hospital', school: 'school', college: 'college', university: 'university',
  marketplace: 'mall', train_station: 'train_station', airport: 'terminal',
  place_of_worship: 'mosque', bank: 'office', townhall: 'government', bus_station: 'commercial',
  restaurant: 'retail', café: 'retail', cafe: 'retail', pharmacy: 'retail', hotel: 'hotel',
};

interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function boundsOf(points: readonly Point2D[]): Bounds {
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const { x, z } of points) {
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, z);
    bounds.bottom = Math.max(bounds.bottom, z);
  }
  return bounds;
}

function cleanFootprint(points: Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const p of points) {
    const previous = out.at(-1);
    if (!previous || Math.hypot(previous.x - p.x, previous.z - p.z) > 0.12) out.push(p);
  }
  if (out.length > 1 && Math.hypot(out[0].x - out.at(-1)!.x, out[0].z - out.at(-1)!.z) <= 0.12) out.pop();
  return out;
}

interface ChunkBuffers {
  positions: Pad<Float32Array>;
  normals: Pad<Float32Array>;
  colors: Pad<Float32Array>;
  uv: Pad<Float32Array>;
  facades: Pad<Float32Array>;
  indices: Pad<Uint32Array>;
}

function buffers(): ChunkBuffers {
  const room = () => new Pad(new Float32Array(4096));
  return { positions: room(), normals: room(), colors: room(), uv: room(), facades: room(), indices: new Pad(new Uint32Array(4096)) };
}

interface PreparedBuilding {
  source: OsmBuilding;
  outline: Point2D[];
  center: Point2D;
  bounds: Bounds;
  area: number;
  landmark?: WorldPlace;
}

export interface BuildingFootprint {
  id: string;
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  height: number;
  outline: Point2D[];
  roof: number[][];
}

export class BuildingSpatialGrid {
  private readonly cellSize = 72;
  private readonly cells = new Map<number, BuildingFootprint[]>();
  readonly footprints: BuildingFootprint[] = [];

  insert(footprint: BuildingFootprint): void {
    const { cx, cz, halfW, halfD } = footprint;
    for (let x = Math.floor((cx - halfW) / this.cellSize); x <= Math.floor((cx + halfW) / this.cellSize); x++) {
      for (let z = Math.floor((cz - halfD) / this.cellSize); z <= Math.floor((cz + halfD) / this.cellSize); z++) {
        const key = cellKey(x, z);
        let cell = this.cells.get(key);
        if (!cell) {
          cell = [];
          this.cells.set(key, cell);
        }
        cell.push(footprint);
      }
    }
    this.footprints.push(footprint);
  }

  queryRadius(x: number, z: number, radius: number): BuildingFootprint[] {
    const nearby = new Set<BuildingFootprint>();
    const maxDistance = radius ** 2;
    for (let cx = Math.floor((x - radius) / this.cellSize); cx <= Math.floor((x + radius) / this.cellSize); cx++) {
      for (let cz = Math.floor((z - radius) / this.cellSize); cz <= Math.floor((z + radius) / this.cellSize); cz++) {
        for (const building of this.cells.get(cellKey(cx, cz)) ?? []) {
          const dx = Math.max(0, Math.abs(building.cx - x) - building.halfW);
          const dz = Math.max(0, Math.abs(building.cz - z) - building.halfD);
          if (dx * dx + dz * dz <= maxDistance) nearby.add(building);
        }
      }
    }
    return [...nearby];
  }

  blocksPlacement(point: Point2D, radius: number): boolean {
    return this.blocksAtHeight(point, radius, 0);
  }

  heightAt(point: Point2D): number {
    let height = 0;
    for (const building of this.queryRadius(point.x, point.z, 0)) {
      if (pointInPolygon(point, building.outline)) height = Math.max(height, building.height);
    }
    return height;
  }

  footprintConflicts(outline: readonly Point2D[], margin = 0.2, exceptId?: string): boolean {
    const { left, right, top, bottom } = boundsOf(outline);
    const x = (left + right) * 0.5;
    const z = (top + bottom) * 0.5;
    return this.queryRadius(x, z, Math.hypot(right - x, bottom - z) + margin).some((building) =>
      building.id !== exceptId && polygonsOverlap(outline, building.outline, margin));
  }

  blocksAtHeight(point: Point2D, radius: number, y: number): boolean {
    for (const { outline, height } of this.queryRadius(point.x, point.z, radius)) {
      if (y > height + radius) continue;
      if (pointInPolygon(point, outline)) return true;
      for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        if (segmentDistanceSquared(point, { a: outline[j], b: outline[i] }) <= radius ** 2) return true;
      }
    }
    return false;
  }
}

function chooseLandmarks(buildings: PreparedBuilding[], places: WorldPlace[]): void {
  const byId = new Map(buildings.map((building) => [building.source.id, building]));
  const anchors = places.filter((place) => CIVIC_TYPES[place.amenity] && !place.name.startsWith('(unnamed'));
  // Named landmark metadata overrides a generic POI pointing to the same parcel.
  anchors.sort((a, b) => Number(b.id.startsWith('custom/')) - Number(a.id.startsWith('custom/')));
  for (const anchor of anchors) {
    const type = CIVIC_TYPES[anchor.amenity];
    const direct = byId.get(anchor.id);
    if (direct && !direct.landmark) {
      direct.landmark = anchor;
      continue;
    }
    let match: PreparedBuilding | undefined;
    let best = 83;
    for (const building of buildings) {
      if (Math.abs(building.center.x - anchor.x) > 94 || Math.abs(building.center.z - anchor.z) > 94) continue;
      if (building.landmark || building.area < (type === 'mall' ? 55 : 27)) continue;
      const distance = Math.hypot(building.center.x - anchor.x, building.center.z - anchor.z);
      if (distance > 94) continue;
      const contains = pointInPolygon(anchor, building.outline);
      const tagged = building.source.building === type;
      const score = distance - (contains ? 46 : 0) - (tagged ? 19 : 0) - Math.min(17, building.area / 42);
      if (score >= best) continue;
      best = score;
      match = building;
    }
    if (match) match.landmark = anchor;
  }
}

function appendQuad(
  buf: ChunkBuffers, vertices: number[], normal: [number, number, number], tint: THREE.Color,
  facade: FacadeId, u: number, v: number, shift = 0,
): void {
  const base = buf.positions.length / 3;
  buf.positions.push(...vertices);
  buf.uv.push(shift, 0, u + shift, 0, u + shift, v, shift, v);
  for (let i = 0; i < 4; i++) {
    buf.normals.push(...normal);
    buf.colors.push(tint.r, tint.g, tint.b);
    buf.facades.push(facade);
  }
  buf.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

function wall(
  buf: ChunkBuffers, a: Point2D, b: Point2D, bottom: number, top: number,
  normal: [number, number, number], tint: THREE.Color, facade: FacadeId, u: number, v: number, shift = 0,
): void {
  appendQuad(buf, [a.x, bottom, a.z, b.x, bottom, b.z, b.x, top, b.z, a.x, top, a.z], normal, tint, facade, u, v, shift);
}

interface WardChunk {
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
}

export function buildBuildingMesh(
  buildings: OsmBuilding[], projection: GeoProjection, roads: RoadSpatialGrid, places: WorldPlace[] = [],
) {
  const chunks = new Map<string, ChunkBuffers>();
  const colliderGrid = new BuildingSpatialGrid();
  const details = new StreetInstances();
  const signs: CitySign[] = [];
  const shops: CommercialSite[] = [];
  const prepared: PreparedBuilding[] = [];
  const landmarks = new LandmarkLayer();
  let adjusted = 0;
  let rejected = 0;
  for (const source of buildings) {
    const original = cleanFootprint(source.coords.map(([lat, lon]) => projection.project(lat, lon)));
    if (original.length < 3 || Math.abs(polygonArea(original)) < 1.25) continue;
    const cleared = roads.fitBuildingFootprint(original);
    const outline = cleared === original ? original : cleanFootprint(cleared);
    const signed = polygonArea(outline);
    if (outline.length < 3 || Math.abs(signed) < 1.25 || roads.footprintConflicts(outline, 0.4)) {
      rejected++;
      continue;
    }
    if (cleared !== original) adjusted++;
    if (signed < 0) outline.reverse();
    const bounds = boundsOf(outline);
    prepared.push({
      source, outline, bounds, area: Math.abs(signed),
      center: { x: (bounds.left + bounds.right) / 2, z: (bounds.top + bounds.bottom) / 2 },
    });
  }
  chooseLandmarks(prepared, places);

  const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.51, metalness: 0.21 });
  const awning = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const tank = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const dome = new THREE.SphereGeometry(0.5, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  const roofTint = new THREE.Color(0xd8d3c9);
  const plinthTint = new THREE.Color(0xb8afa0);
  const centre = projection.project(23.167, 89.209);
  const campus = places.find((place) => place.amenity === 'university' && place.name.includes('(JUST)'));
  for (const entry of prepared) {
    const { source, outline, center, bounds, area, landmark } = entry;
    const seed = stableHash(source.id);
    let frontage: { x: number; z: number; nx: number; nz: number; width: number; score: number; avenue: boolean } | undefined;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      const width = Math.hypot(b.x - a.x, b.z - a.z);
      if (width < 2.3) continue;
      const x = (a.x + b.x) * 0.5;
      const z = (a.z + b.z) * 0.5;
      const nx = (b.z - a.z) / width;
      const nz = (a.x - b.x) / width;
      const sample = { x: x + nx * 3.2, z: z + nz * 3.2 };
      const near = roads.isOnRoad(sample.x, sample.z, 2.0);
      const avenue = roads.nearMainRoad(sample, 4.3);
      const score = Math.min(width, 10) + (near ? 20 : 0) + (avenue ? 5 : 0);
      if (!frontage || score > frontage.score) frontage = { x, z, nx, nz, width, score, avenue };
    }
    const facingStreet = (frontage?.score ?? 0) >= 20;
    const centreDistrict = Math.hypot(center.x - centre.x, center.z - centre.z) < 1350;
    const onCampus = campus && Math.hypot(campus.x - center.x, campus.z - center.z) < 170 && area > 90;
    const b = landmark ? { ...source, building: CIVIC_TYPES[landmark.amenity] }
      : onCampus && source.building === 'yes' ? { ...source, building: 'university' } : source;
    const { tint, facade, ...profile } = buildingProfile(b, area, facingStreet, centreDistrict);
    const known = LANDMARKS[source.id];
    const height = known?.height ?? MUJIB_ROAD_HEIGHTS[source.id] ?? DARATANA_HEIGHTS[source.id] ?? JAIL_ROAD_HEIGHTS[source.id] ?? profile.height;
    const roof = THREE.ShapeUtils.triangulateShape(outline.map(({ x, z }) => new THREE.Vector2(x, z)), []);
    if (roof.length === 0) continue;
    colliderGrid.insert({
      id: source.id, cx: center.x, cz: center.z,
      halfW: (bounds.right - bounds.left) / 2, halfD: (bounds.bottom - bounds.top) / 2,
      height, outline, roof,
    });
    if (known) {
      landmarks.add(known, outline);
      continue;
    }

    const key = `${Math.floor(center.x / DISTRICT_CHUNK)},${Math.floor(center.z / DISTRICT_CHUNK)}`;
    let buf = chunks.get(key);
    if (!buf) {
      buf = buffers();
      chunks.set(key, buf);
    }
    const base = buf.positions.length / 3;
    for (const p of outline) {
      buf.positions.push(p.x, height, p.z);
      buf.normals.push(0, 1, 0);
      buf.colors.push(roofTint.r, roofTint.g, roofTint.b);
      buf.facades.push(Facade.Roof);
      buf.uv.push(p.x / 4, p.z / 4);
    }
    for (const [a, b, c] of roof) {
      const p = outline[a], q = outline[b], r = outline[c];
      const up = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z);
      buf.indices.push(base + a, base + (up > 0 ? b : c), base + (up > 0 ? c : b));
    }

    const activeFront = facade === Facade.Shop || facade === Facade.Mall || facade === Facade.Hospital ||
      facade === Facade.Station || facade === Facade.Terminal || facade === Facade.Office;
    const articulated = area > 95 && (facingStreet || landmark);
    const floor = Math.min(height * 0.72, activeFront ? 3.08 : 0.32);
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.05) continue;
      const normal: [number, number, number] = [(b.z - a.z) / length, 0, (a.x - b.x) / length];
      const u = Math.max(0.45, length / (facade === Facade.Office ? 6.9 : 5.2));
      if (articulated) wall(buf, a, b, 0, floor, normal, plinthTint, activeFront ? Facade.Storefront : Facade.Plinth, u, 1);
      wall(buf, a, b, articulated ? floor : 0, height, normal, tint, facade, u,
        Math.max(1, Math.round((height - (articulated ? floor : 0)) / 3.25)), ((seed >>> 3) % 4) * 0.09);
      if (articulated && length >= 3) {
        const yaw = Math.atan2(b.x - a.x, b.z - a.z) - Math.PI / 2;
        details.add('parapet', box, concrete, (a.x + b.x) / 2 - normal[0] * 0.09, height + 0.22,
          (a.z + b.z) / 2 - normal[2] * 0.09, length - 0.04, 0.44, 0.14, yaw, 0xa9a095);
      }
    }
    if (articulated && facade !== Facade.Terminal && facade !== Facade.Station) {
      const radius = facade === Facade.Mosque ? 2.15 : 0.9;
      const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => ({ x: center.x + x * radius, z: center.z + z * radius })));
      if (corners.every((p) => pointInPolygon(p, outline))) {
        if (facade === Facade.Mosque) details.add('mosque dome', dome, metal, center.x, height, center.z, 4.2, 4.3, 4.2, 0, 0x508b74);
        else if (seed % 3 === 0) details.add('roof tank', tank, metal, center.x, height + 0.58, center.z, 1.54, 1.16, 1.54, seed, 0x384040);
        else if (seed % 3 === 1) details.add('roof service room', box, concrete, center.x, height + 0.7, center.z, 1.8, 1.4, 1.65, 0, 0xc1ad97);
      }
    }

    if (frontage && facingStreet && frontage.width > 6.5) {
      const { x, z, nx, nz, width } = frontage;
      const yaw = Math.atan2(nx, nz);
      const outside = { x: x + nx * 0.40, z: z + nz * 0.40 };
      if (facade === Facade.Apartment && seed % 2 === 0 && !roads.blocksPlacement(outside, 0.47)) {
        const balconyWidth = Math.min(3.8, width * 0.54);
        for (let elevation = 3.25; elevation < height - 1; elevation += 3.2) {
          details.add('balcony slab', box, concrete, outside.x, elevation, outside.z,
            balconyWidth, 0.14, 0.84, yaw, 0xb1aa98);
          details.add('balcony rail', box, metal, x + nx * 0.77, elevation + 0.73, z + nz * 0.77,
            balconyWidth, 0.035, 0.055, yaw, 0x686754);
          for (const end of [-1, -0.33, 0.33, 1]) {
            details.add('balcony stanchion', box, metal, x + nx * 0.77 + nz * end * balconyWidth * 0.48,
              elevation + 0.38, z + nz * 0.77 - nx * end * balconyWidth * 0.48,
              0.044, 0.68, 0.044, yaw, 0x686754);
          }
        }
      }
      if (landmark && (facade === Facade.School || facade === Facade.College || facade === Facade.Mosque)) {
        for (const side of [-1, 1]) {
          const fx = x + nx * 1.7 + nz * side * Math.min(width * 0.38, 6.5);
          const fz = z + nz * 1.7 - nx * side * Math.min(width * 0.38, 6.5);
          const panel = [1, -1].every((end) => {
            const point = { x: fx + nz * end * 1.4, z: fz - nx * end * 1.4 };
            return !roads.blocksPlacement(point, 0.44) && !colliderGrid.blocksPlacement(point, 0.35);
          });
          if (!panel) continue;
          details.add('campus boundary base', box, concrete, fx, 0.33, fz, 2.8, 0.66, 0.31, yaw, 0xbaa38a);
          for (let i = -2; i <= 2; i++) {
            details.add('campus railing', box, metal, fx + nz * i * 0.54, 0.93, fz - nx * i * 0.54,
              0.06, 0.60, 0.07, yaw, 0x43534c);
          }
          details.add('campus cap rail', box, metal, fx, 1.23, fz, 2.79, 0.055, 0.085, yaw, 0x43534c);
        }
      }
    }
    if (frontage) {
      const { x, z, nx, nz, width } = frontage;
      const languages = landmark?.tags ?? {};
      const yaw = Math.atan2(nx, nz);
      const use = landmark?.amenity;
      const mappedTrade = use === 'cafe' ? 'cafe' : use;
      const namedShop = use && ['restaurant', 'cafe', 'pharmacy', 'bank', 'hotel', 'marketplace'].includes(use);
      const retail = facade === Facade.Shop || facade === Facade.Mall;
      const inferred = !landmark && !onCampus && source.building === 'yes' && frontage.avenue &&
        centreDistrict && area >= 24 && seed % 10 < 6;
      if (width >= 2.75 && (namedShop || (retail && facingStreet && !landmark) || inferred)) {
        shops.push({ id: source.id, x, z, yaw, width, height, seed,
          trade: mappedTrade, title: landmark ? languages['name:bn'] || landmark.name : source.name,
          subtitle: landmark ? languages['name:en'] || (languages['name:bn'] ? landmark.name : '') : undefined });
      } else if (landmark) {
        const signWidth = Math.max(1.9, Math.min(10, width - 0.36));
        const y = Math.min(height - 0.5, activeFront ? 3.62 : 2.8);
        signs.push({ x: x + nx * 0.043, z: z + nz * 0.043, y, yaw, width: signWidth, height: 0.91,
          title: languages['name:bn'] || landmark.name, subtitle: languages['name:en'] || (languages['name:bn'] ? landmark.name : ''),
          color: facade === Facade.Hospital ? '#176772' : '#285548' });
        if (activeFront && !roads.blocksPlacement({ x: x + nx * 0.44, z: z + nz * 0.44 }, 0.42)) {
          details.add('Facility canopy', box, awning, x + nx * 0.41, y - 0.57, z + nz * 0.41,
            signWidth, 0.095, 0.76, yaw, facade === Facade.Hospital ? 0x59a0aa : 0x39746a, 0.15);
        }
      }
    }
  }

  const oldAirport = colliderGrid.footprints.find(({ id }) => id === NEW_TERMINAL.beside);
  if (oldAirport) {
    const outline = NEW_TERMINAL.outline(oldAirport.outline);
    const { left, right, top, bottom } = boundsOf(outline);
    if (!roads.footprintConflicts(outline, 0.4) && !colliderGrid.footprintConflicts(outline)) {
      const { height } = NEW_TERMINAL.landmark;
      colliderGrid.insert({
        id: NEW_TERMINAL.id, cx: (left + right) / 2, cz: (top + bottom) / 2, halfW: (right - left) / 2, halfD: (bottom - top) / 2,
        height, outline, roof: [[0, 1, 2], [0, 2, 3]],
      });
      landmarks.add(NEW_TERMINAL.landmark, outline);
    }
  }

  for (const { id, landmark, outline } of [...mujibRoadWalls(projection), ...daratanaExtras(projection), ...jailRoadExtras(projection), ...jailRoadEastExtras(projection), ...palbariRoadExtras(projection), ...arabpurRoadExtras(projection), ...airportRoadExtras(projection), ...bypassRoadExtras(projection), ...chanchraRoadExtras(projection), ...rnRoadExtras(projection), ...moniharExtras(projection), ...railRoadExtras(projection), ...newMarketRoadExtras(projection)]) {
    if (roads.footprintConflicts(outline) || colliderGrid.footprintConflicts(outline, 0.02)) continue;
    const { left, right, top, bottom } = boundsOf(outline);
    colliderGrid.insert({
      id, cx: (left + right) / 2, cz: (top + bottom) / 2, halfW: (right - left) / 2, halfD: (bottom - top) / 2,
      height: landmark.height, outline, roof: [[0, 1, 2], [0, 2, 3]],
    });
    landmarks.add(landmark, outline);
  }

  const day = makeFacadeAtlas(false);
  const night = makeFacadeAtlas(true);
  const nightFactor = { value: 0 };
  const material = facadeMaterial(day, nightFactor);
  const farMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xd8ccc0 });
  const group = new THREE.Group();
  group.name = 'Jashore building footprints';
  const blocks = new THREE.Group();
  group.add(blocks);
  const wards: WardChunk[] = [];
  for (const [key, buf] of chunks) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(buf.positions.taken(), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(buf.normals.taken(), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(buf.uv.taken(), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(buf.colors.taken(), 3));
    geo.setAttribute('facade', new THREE.BufferAttribute(buf.facades.taken(), 1));
    geo.setIndex(new THREE.BufferAttribute(buf.indices.taken(), 1));
    chunks.delete(key);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `Building block ${key}`;
    mesh.receiveShadow = true;
    blocks.add(mesh);
    const bounds = geo.boundingSphere!;
    wards.push({ mesh, center: bounds.center, radius: bounds.radius });
  }
  const decoration = details.build('Building canopies, parapets and rooftop tanks');
  const signGroup = buildCitySigns(signs);
  const commercial = buildCommercialFrontages(shops, roads, colliderGrid);
  group.add(decoration, signGroup.group, commercial.group, landmarks.group);
  let priorX = Infinity;
  let priorZ = Infinity;
  let lastQuality: GraphicsQuality | undefined;
  function updateVisibility(x: number, z: number, quality: GraphicsQuality, reach = 1): void {
    // From the air small steps make no difference, and the jet takes big ones
    if (quality === lastQuality && Math.hypot(x - priorX, z - priorZ) < (reach > 1.05 ? 70 : 24)) return;
    priorX = x;
    priorZ = z;
    lastQuality = quality;
    const detail = quality === 'high' ? 350 : quality === 'medium' ? 245 : 135;
    const distance = (quality === 'low' ? 500 : 1000) * reach;
    const shown = new Set<THREE.Object3D>();
    for (const ward of wards) {
      const range = Math.hypot(ward.center.x - x, ward.center.z - z) - ward.radius;
      if (range < distance) shown.add(ward.mesh);
      ward.mesh.material = range < detail ? material : farMaterial;
      ward.mesh.castShadow = quality !== 'low' && range < (quality === 'high' ? 105 : 50);
    }
    keepNear(blocks, (block) => shown.has(block));
    restrictInstances(decoration, x, z, detail * 0.70);
    restrictMeshes(signGroup.group, x, z, Math.max(100, detail * 0.83));
    commercial.updateVisibility(x, z, quality);
    landmarks.updateVisibility(x, z, quality);
  }

  return { group, buildingCount: colliderGrid.footprints.length, adjusted, rejected, colliderGrid, commercial, shops: [...landmarks.shops, ...commercial.shops], poles: landmarks.poles, updateVisibility,
    setNightMode(isNight: boolean): void {
      material.map = isNight ? night : day;
      nightFactor.value = isNight ? 1 : 0;
      signGroup.setNightMode(isNight);
      landmarks.setNightMode(isNight);
      commercial.setNightMode(isNight);
    },
  };
}
