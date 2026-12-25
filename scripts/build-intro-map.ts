/** Writes the small slice of the map that the loading flight shows. Run again after `npm run fetch-osm`. */
import fs from 'node:fs';
import { GeoProjection, type Point2D } from '../src/world/projection';
import { RoadNavigation } from '../src/game/navigation';
import type { JashoreData } from '../src/world/osmLoader';

type Coords = [number, number][];
const read = (id: string) => JSON.parse(fs.readFileSync(new URL(`../public/data/${id}.json`, import.meta.url), 'utf8'));
const base = read('jashore') as JashoreData;
const regional = read('jashore-regional') as JashoreData;
const custom = read('custom-places') as { id: string; name: string; lat: number; lon: number }[];
const merge = <T extends { id: string | number }>(a: T[], b: T[]) => [...new Map([...b, ...a].map((item) => [item.id, item])).values()];
const projection = new GeoProjection(base.meta.bbox);
const project = (coords: Coords) => coords.map(([lat, lon]) => projection.project(lat, lon));
const roads = merge(base.roads, regional.roads);
const nav = new RoadNavigation(roads, projection);

const spot = (id: string) => {
  const place = custom.find((item) => item.id === id)!;
  return projection.project(place.lat, place.lon);
};
const centre = spot('custom/doratana-mor');
const legs: Point2D[] = [{ x: -5552, z: -782 }, { x: -4991, z: -210 }, { x: -3498, z: 48 }, centre];
const route: Point2D[] = [];
for (let i = 1; i < legs.length; i++) {
  const { points } = nav.findShortestRoute(legs[i - 1].x, legs[i - 1].z, legs[i].x, legs[i].z);
  route.push(...points.slice(route.length ? 1 : 0));
}

const nearest = (p: Point2D) => Math.min(...route.slice(1).map((b, i) => {
  const a = route[i];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z);
}));
/** Drops points closer than `step` metres to the previous one, keeping the last. */
const thin = (points: Point2D[], step: number) => points.filter((p, i) => i === 0 || i === points.length - 1 ||
  Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) >= step);
const flat = (points: Point2D[]) => points.flatMap((p) => [Math.round(p.x), Math.round(p.z)]);

const MAJOR = /^(trunk|primary|secondary|tertiary)/;
const major: number[][] = [];
const minor: number[][] = [];
for (const road of roads) {
  const points = project(road.coords);
  if (points.length < 2 || !/^(trunk|primary|secondary|tertiary|residential|unclassified|living_street)/.test(road.highway)) continue;
  const big = MAJOR.test(road.highway);
  if (Math.min(...points.map(nearest)) > (big ? 1100 : 380)) continue;
  (big ? major : minor).push(flat(thin(points, big ? 14 : 18)));
}
const waterways = merge(base.waterways, regional.waterways ?? []);
const water = waterways.filter((way) => way.isArea).map((way) => project(way.coords))
  .filter((points) => points.length > 3 && Math.min(...points.map(nearest)) < 420).map((points) => flat(thin(points, 9)));

const blocks = merge(base.buildings, regional.buildings).map((building) => {
  const points = thin(project(building.coords), 3).slice(0, -1);
  const mid = { x: points.reduce((s, p) => s + p.x, 0) / points.length, z: points.reduce((s, p) => s + p.z, 0) / points.length };
  const size = points.length > 2 ? Math.hypot(points[0].x - points[2].x, points[0].z - points[2].z) : 0;
  return { points, size, range: points.length > 2 ? nearest(mid) : Infinity };
}).filter((b) => b.range > 12 && b.range < 150 && b.points.length <= 8 && b.size > 9)
  .sort((a, b) => a.range - b.range).slice(0, 1300)
  // Mapped heights are rare here, so taller blocks follow from larger footprints
  .map((b, i) => [Math.round(Math.min(26, 5 + b.size * 0.42 + (i * 7) % 6)), ...flat(b.points)]);

fs.writeFileSync(new URL('../src/ui/introMap.json', import.meta.url), JSON.stringify({ route: flat(thin(route, 6)), major, minor, water, blocks }));
let length = 0;
for (let i = 1; i < route.length; i++) length += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
const at = (p: Point2D) => {
  let walked = 0; let best = [Infinity, 0];
  for (let i = 1; i < route.length; i++) {
    walked += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
    const d = Math.hypot(route[i].x - p.x, route[i].z - p.z);
    if (d < best[0]) best = [d, walked / length];
  }
  return best;
};
console.log({ length, route: route.length, major: major.length, minor: minor.length, water: water.length, blocks: blocks.length });
for (const place of [...custom, ...merge(base.places, regional.places)]) {
  const [distance, share] = at(projection.project(place.lat, place.lon));
  if (distance < 90) console.log(share.toFixed(3), Math.round(distance), place.name);
}
