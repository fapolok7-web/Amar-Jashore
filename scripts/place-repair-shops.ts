import fs from 'node:fs';
import { GeoProjection, type Point2D } from '../src/world/projection';
import { buildRoadMeshes } from '../src/world/roads';
import { buildBuildingMesh } from '../src/world/buildings';
import { buildStreetScene } from '../src/world/streets';
import { buildInfrastructure } from '../src/world/infrastructure';
import { buildPublicSpaces } from '../src/world/publicSpaces';
import { buildCollectorateAndCulverts } from '../src/world/collectorateAndCulverts';
import { ObstacleIndex } from '../src/world/obstacles';
import { WaterIndex } from '../src/world/waterIndex';
import { polygonsOverlap, rectangle, segmentDistanceSquared } from '../src/world/geometry';
import { projectPlaces } from '../src/world/places';
import { RoadNavigation } from '../src/game/navigation';
import { inCantonment } from '../src/game/cantonment';
import { SHOP_DEPTH, SHOP_WIDTH } from '../src/world/repairShops';

// Finds open roadside plots for the repair shops, spread by where the buildings are, and writes them to
// src/world/repairShopSites.json. Only needed again after the map data changes. Run: npx tsx scripts/place-repair-shops.ts
const noop = () => {};
const ramp = () => ({ addColorStop: noop });
globalThis.document ??= {
  createElement: () => ({
    getContext: () => new Proxy({}, {
      get: (_, key) => key === 'createLinearGradient' || key === 'createRadialGradient' ? ramp
        : key === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : noop,
      set: () => true,
    }),
  }),
} as unknown as Document;
const read = (id: string) => JSON.parse(fs.readFileSync(new URL(`../public/data/${id}.json`, import.meta.url), 'utf8'));
const base = read('jashore');
const regional = read('jashore-regional');
const mapped = read('jashore-public-spaces');
const merge = (primary: { id: string | number }[], extra: { id: string | number }[]) =>
  [...new Map([...extra, ...primary].map((item) => [item.id, item])).values()];
const projection = new GeoProjection(base.meta.bbox);
const allRoads = merge(base.roads, regional.roads) as typeof base.roads;
const parks = merge(base.parks, regional.parks) as typeof base.parks;
const waterways = merge(base.waterways, regional.waterways ?? []) as typeof base.waterways;
const places = projectPlaces(merge(base.places, regional.places) as typeof base.places, projection);
const outline = (coords: [number, number][]) => coords.map(([lat, lon]) => projection.project(lat, lon));

const { roadGrid, trafficRoads } = buildRoadMeshes(allRoads, projection);
const { colliderGrid } = buildBuildingMesh(merge(regional.buildings, base.buildings) as typeof base.buildings, projection, roadGrid, places);
const obstacles = new ObstacleIndex(roadGrid);
const water = new WaterIndex(waterways, projection);
buildInfrastructure(regional.infrastructure, projection, roadGrid, colliderGrid, places);
buildStreetScene(trafficRoads, roadGrid, colliderGrid, places, obstacles, water);
const spaces = buildPublicSpaces(parks, mapped.sites, waterways, regional.infrastructure, trafficRoads, projection, roadGrid, colliderGrid, obstacles);
buildCollectorateAndCulverts(parks, waterways, trafficRoads, roadGrid, projection, obstacles);
const nav = new RoadNavigation(allRoads, projection);

const taken: Point2D[][] = [...spaces.plots.map((plot) => plot.outline), ...parks.map((park: { coords: [number, number][] }) => outline(park.coords)),
  ...waterways.filter((way: { isArea?: boolean }) => way.isArea).map((way: { coords: [number, number][] }) => outline(way.coords))];
const lines = regional.infrastructure.map((item: { coords: [number, number][]; kind: string }) => ({ points: outline(item.coords), gap: item.kind === 'runway' ? 60 : 16 }));

const candidates: { x: number; z: number; yaw: number }[] = [];
for (const road of trafficRoads) {
  if (road.width < 5.5) continue;
  let next = 15;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1];
    const b = road.points[i];
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    for (; next < span; next += 14) {
      for (const side of [-1, 1]) {
        const nx = (-(b.z - a.z) / span) * side;
        const nz = ((b.x - a.x) / span) * side;
        const yaw = Math.atan2(nx, nz);
        for (const setback of [2.2, 3.2]) {
          const out = road.width / 2 + setback + SHOP_DEPTH / 2;
          const site = { x: a.x + ((b.x - a.x) * next) / span + nx * out, z: a.z + ((b.z - a.z) * next) / span + nz * out, yaw };
          if (inCantonment(site.x, site.z) || Math.hypot(site.x, site.z) > 6500) continue; // the map has a few stray roads far out
          const plot = rectangle(site, SHOP_WIDTH, SHOP_DEPTH, yaw);
          if (roadGrid.footprintConflicts(plot, 0.1) || colliderGrid.footprintConflicts(plot, 1) || taken.some((area) => area.length > 2 && polygonsOverlap(plot, area, 0.5))) continue;
          const points = Array.from({ length: 30 }, (_, k) => {
            const u = ((k % 6) / 5 - 0.5) * SHOP_WIDTH;
            const v = (Math.floor(k / 6) / 4 - 0.5) * SHOP_DEPTH - (k < 6 ? 2 : 0);
            return { x: site.x + Math.cos(yaw) * u + Math.sin(yaw) * v, z: site.z - Math.sin(yaw) * u + Math.cos(yaw) * v };
          });
          if (points.some((p) => water.contains(p.x, p.z, 2) || obstacles.query(p, 4).some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1.8 + Math.max(o.radius, o.halfW, o.halfD)))) continue;
          if (lines.some(({ points: line, gap }: { points: Point2D[]; gap: number }) => line.some((p, k) => k > 0 && segmentDistanceSquared(site, { a: line[k - 1], b: p }) < (gap + SHOP_DEPTH / 2) ** 2))) continue;
          const access = nav.findNearestRoadPoint(site.x, site.z);
          if (Math.hypot(access.x - site.x, access.z - site.z) > SHOP_DEPTH / 2 + 12) continue;
          candidates.push(site);
          break;
        }
      }
    }
    next = Math.max(8, next - span);
  }
}
console.log(candidates.length, 'open plots');

// Each new shop goes where it shortens the way to one for the most buildings
const homes = colliderGrid.footprints.filter((_, i) => i % 40 === 0);
const nearest = homes.map(() => 3000);
const chosen: typeof candidates = [];
// Few people live by the road to the airport, but it is a favourite drive: both its ends get one first
const wanted = [{ x: -5250, z: -520 }, { x: -2900, z: -230 }];
while (chosen.length < 20) {
  let best = -1;
  let pick = candidates[0];
  const wish = wanted[chosen.length];
  if (wish) pick = candidates.reduce((a, b) => (Math.hypot(b.x - wish.x, b.z - wish.z) < Math.hypot(a.x - wish.x, a.z - wish.z) ? b : a));
  else for (const site of candidates) {
    if (chosen.some((other) => Math.hypot(other.x - site.x, other.z - site.z) < 420)) continue;
    let gain = 0;
    for (let i = 0; i < homes.length; i++) gain += Math.max(0, nearest[i] - Math.hypot(homes[i].cx - site.x, homes[i].cz - site.z));
    if (gain > best) [best, pick] = [gain, site];
  }
  chosen.push(pick);
  homes.forEach((home, i) => { nearest[i] = Math.min(nearest[i], Math.hypot(home.cx - pick.x, home.cz - pick.z)); });
}
const sorted = [...nearest].sort((a, b) => a - b);
console.log('metres to a shop, typical and worst tenth:', Math.round(sorted[sorted.length >> 1]), Math.round(sorted[Math.floor(sorted.length * 0.9)]));
const text = chosen.map((s) => `  { "x": ${s.x.toFixed(2)}, "z": ${s.z.toFixed(2)}, "yaw": ${s.yaw.toFixed(4)} }`).join(',\n');
fs.writeFileSync(new URL('../src/world/repairShopSites.json', import.meta.url), `[\n${text}\n]\n`);
console.log(text);
