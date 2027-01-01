import assert from 'node:assert/strict';
import fs from 'node:fs';
import type * as THREE from 'three';
import { GeoProjection } from '../src/world/projection';
import { buildRoadMeshes, RoadSpatialGrid } from '../src/world/roads';
import { buildBuildingMesh, BuildingSpatialGrid } from '../src/world/buildings';
import { buildStreetScene } from '../src/world/streets';
import { buildInfrastructure } from '../src/world/infrastructure';
import { buildPublicSpaces } from '../src/world/publicSpaces';
import { RoadNavigation } from '../src/game/navigation';
import { PhysicsWorld } from '../src/game/physics';
import { FollowCamera } from '../src/game/camera';
import { TrafficManager } from '../src/game/traffic';
import { AmbulanceService } from '../src/game/ambulance';
import { PlayerVehicle, getVehicleSpec } from '../src/game/vehicle';
import { WorldPropsManager } from '../src/game/worldProps';
import { projectPlaces } from '../src/world/places';
import { onPlot, repairShops } from '../src/world/repairShops';
import { jailRoadExtras } from '../src/world/jailRoad';
import { jailRoadEastExtras } from '../src/world/jailRoadEast';
import { palbariRoadExtras } from '../src/world/palbariRoad';
import { arabpurRoadExtras } from '../src/world/arabpurRoad';
import { airportRoadExtras } from '../src/world/airportRoad';
import { bypassRoadExtras } from '../src/world/bypassRoad';
import { chanchraRoadExtras } from '../src/world/chanchraRoad';
import { rnRoadExtras } from '../src/world/rnRoad';
import { moniharExtras } from '../src/world/monihar';
import { newMarketRoadExtras } from '../src/world/newMarketRoad';
import { railRoadExtras } from '../src/world/railRoad';
import { daratanaExtras } from '../src/world/daratana';
import { pointInPolygon } from '../src/world/geometry';
import { placeHawkers } from '../src/world/hawkers';
import { shopCustomers } from '../src/world/shops';
import { ObstacleIndex } from '../src/world/obstacles';
import { mujibRoadWalls } from '../src/world/mujibRoad';
import { LandmarkLayer, LANDMARKS, NEW_TERMINAL } from '../src/world/landmarks';

const noop = () => {};
const ramp = () => ({ addColorStop: noop });
globalThis.document ??= {
  createElement: () => ({
    getContext: () => ({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      fillRect: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
      moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, ellipse: noop, roundRect: noop,
      stroke: noop, fill: noop, clip: noop, save: noop, restore: noop, translate: noop,
      rotate: noop, scale: noop, putImageData: noop, drawImage: noop, fillText: noop, strokeText: noop,
      createLinearGradient: ramp, createRadialGradient: ramp,
    }),
  }),
} as unknown as Document;
const read = (id: string) => JSON.parse(fs.readFileSync(new URL(`../public/data/${id}.json`, import.meta.url), 'utf8'));
const base = read('jashore');
const regional = read('jashore-regional');
const mappedPublicSpaces = read('jashore-public-spaces');
const merge = (primary: { id: string | number }[], extra: { id: string | number }[]) =>
  [...new Map([...extra, ...primary].map((item) => [item.id, item])).values()];
const projection = new GeoProjection(base.meta.bbox);
const allRoads = merge(base.roads, regional.roads) as typeof base.roads;
const allBuildings = merge(regional.buildings, base.buildings) as typeof base.buildings;
const places = projectPlaces(merge(base.places, regional.places) as typeof base.places, projection);

const testRoad = new RoadSpatialGrid();
testRoad.addPolyline([{ x: -10, z: 0 }, { x: 10, z: 0 }], 6, 1.4);
testRoad.addPolyline([{ x: 2, z: -12 }, { x: 2, z: 14 }], 3);
const angled = [{ x: -11, z: 1 }, { x: -6, z: 0 }, { x: -2, z: 9 }, { x: -10, z: 11 }];
const repaired = testRoad.fitBuildingFootprint(angled);
assert(repaired.length >= 3 && !testRoad.footprintConflicts(repaired));
assert(testRoad.footprintConflicts(angled));
assert(!testRoad.isOnRoad(-5, 3.01), 'A road ends at its asphalt edge');
assert(testRoad.blocksPlacement({ x: -5, z: 3.01 }, 0.25), 'The sidewalk is protected from obstructions');
assert.equal(testRoad.fitBuildingFootprint([{ x: -6, z: -1 }, { x: -4, z: -1 }, { x: -4, z: 1 }, { x: -6, z: 1 }]).length, 0);

const { roadGrid, trafficRoads, roadCount } = buildRoadMeshes(allRoads, projection);
const city = buildBuildingMesh(allBuildings, projection, roadGrid, places);
assert(city.buildingCount > 60_000);
assert(city.adjusted > 0);
for (const footprint of city.colliderGrid.footprints) {
  assert(!roadGrid.footprintConflicts(footprint.outline), `Road clearance for ${footprint.id}`);
}

// Every landmark still stands on its mapped plot, and nothing of it hangs low over a road
let landmarkTriangles = 0;
const walls = [...mujibRoadWalls(projection), ...daratanaExtras(projection), ...jailRoadExtras(projection), ...jailRoadEastExtras(projection), ...palbariRoadExtras(projection), ...arabpurRoadExtras(projection), ...airportRoadExtras(projection), ...bypassRoadExtras(projection), ...chanchraRoadExtras(projection), ...rnRoadExtras(projection), ...moniharExtras(projection), ...railRoadExtras(projection), ...newMarketRoadExtras(projection)].map(({ id, landmark }) => [id, landmark] as const);
for (const [id, landmark] of [...Object.entries(LANDMARKS), [NEW_TERMINAL.id, NEW_TERMINAL.landmark] as const, ...walls]) {
  const footprint = city.colliderGrid.footprints.find((item) => item.id === id);
  assert(footprint, `Landmark ${id} is on the map`);
  const layer = new LandmarkLayer();
  layer.add(landmark, footprint.outline);
  layer.updateVisibility(footprint.cx, footprint.cz, 'high');
  for (const mesh of layer.group.children as THREE.Mesh[]) {
    const { index, attributes: { position } } = mesh.geometry;
    landmarkTriangles += (index ?? position).count / 3;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      assert(Number.isFinite(x + y + z), `Sound geometry in ${id}`);
      assert(y > 4.5 || !roadGrid.isOnRoad(x, z), `${id} keeps clear of the road at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
}
assert(landmarkTriangles < 800_000, `Landmarks stay light: ${landmarkTriangles} triangles`);
console.log(`landmarks: ${Object.keys(LANDMARKS).length + 1}, ${Math.round(landmarkTriangles)} triangles`);

const streets = buildStreetScene(trafficRoads, roadGrid, city.colliderGrid, places);
assert(streets.count.junctions > 10 && streets.count.busStops >= 1 && streets.count.lamps > 100);
const tracks = buildInfrastructure(regional.infrastructure, projection, roadGrid, city.colliderGrid, places);
assert(tracks.group.children.length >= 5);
const parks = merge(base.parks, regional.parks) as typeof base.parks;
const publicSpaces = buildPublicSpaces(parks, mappedPublicSpaces.sites, base.waterways, regional.infrastructure, trafficRoads, projection, roadGrid, city.colliderGrid);
assert(publicSpaces.plots.length > 10 && publicSpaces.plots.some((plot) => plot.mapped && plot.usage === 'football'));
assert(publicSpaces.plots.some((plot) => !plot.mapped), 'Neighborhood infill includes at least one validated lot');
for (const plot of publicSpaces.plots) {
  assert(!roadGrid.footprintConflicts(plot.outline, 0.55), `Public space stays clear of streets: ${plot.id}`);
  assert(!city.colliderGrid.footprintConflicts(plot.outline, 0.65), `Public space stays clear of buildings: ${plot.id}`);
}
assert(city.commercial.frontageCount > 350 && city.commercial.tradeCount >= 10 && city.commercial.vendors > 10);
for (const projection of city.commercial.projectionFootprints) {
  assert(!roadGrid.footprintConflicts(projection, 0.06), 'Shopfront model clears the road and sidewalk');
}
const plants = new WorldPropsManager(parks, trafficRoads, projection, city.colliderGrid, roadGrid,
  [...publicSpaces.plots.map((p) => p.outline), ...city.commercial.retailTrees]);
assert(plants.treeCount > 1000);
// Street sellers and shoppers keep off the carriageway and out of the houses
{
  const began = performance.now();
  const daratana = projection.project(23.1667, 89.2095);
  const solid = new ObstacleIndex(roadGrid);
  const stalls = placeHawkers(trafficRoads, { roads: roadGrid, buildings: city.colliderGrid, obstacles: solid, places, daratana, closed: () => false });
  const inCore = stalls.filter((stall) => Math.hypot(stall.x - daratana.x, stall.z - daratana.z) < 150).length;
  assert(inCore > 100 && stalls.length > inCore * 3, 'most hawkers stand around Daratana, the others all over town');
  // None on the island between the two halves of the road from Daratana to the Collectorate
  const [one, two] = [1070506869, 1070506871].map((id) => trafficRoads.find((road) => road.id === id)!.points);
  const ring = [...one, ...two.slice(1, -1).map((p) => ({ ...p })).sort((a, b) => a.x - b.x === 0 ? 0 : one[0].x < one[one.length - 1].x ? b.x - a.x : a.x - b.x)];
  assert(!stalls.some((stall) => pointInPolygon(stall, ring)), 'no hawkers in the middle of the road to the Collectorate');
  const fronts = shopCustomers(city.shops, roadGrid, city.colliderGrid, solid);
  for (const spot of [...stalls, ...stalls.flatMap((stall) => stall.posts), ...fronts.flatMap((shop) => shop.posts)]) {
    assert(!roadGrid.isOnRoad(spot.x, spot.z, 0.15), 'nobody trades on the carriageway');
    assert(!city.colliderGrid.blocksPlacement(spot, 0.1), 'nobody trades inside a wall');
  }
  console.log(`trade: ${stalls.length} stalls, ${inCore} at Daratana, ${city.shops.length} shops, ${Math.round(performance.now() - began)} ms`);
}
const navigation = new RoadNavigation(allRoads, projection);
const downtown = projection.project(23.167, 89.209);
const locations = ['New Market', 'Airport Terminal', 'University of Science', 'Junction Railway', 'General Hospital', 'Jashore Zilla School', 'M M) College'];
const results: { destination: string; roadAccess: number; drive: number }[] = [];
for (const substring of locations) {
  const target = places.find((place) => place.name.includes(substring));
  assert(target, `Mapped landmark: ${substring}`);
  const access = navigation.findNearestRoadPoint(target.x, target.z);
  const distance = Math.hypot(target.x - access.x, target.z - access.z);
  assert(distance < 240, `${substring} is connected to a road (${Math.round(distance)} m)`);
  const route = navigation.findShortestRoute(downtown.x, downtown.z, access.x, access.z);
  assert(route.points.length >= 4, `${substring} has a connected route`);
  results.push({ destination: target.name, roadAccess: Math.round(distance), drive: Math.round(route.distanceM) });
}
// Twenty repair shops on open ground, each with a road at its door
const shops = repairShops(places, projection);
assert.equal(shops.length, 20);
for (const shop of shops) {
  const { name } = shop.place;
  assert(!roadGrid.footprintConflicts(shop.outline, 0.05), `${name} keeps clear of the road`);
  assert(!city.colliderGrid.footprintConflicts(shop.outline, 0.5), `${name} keeps clear of buildings`);
  const door = navigation.findNearestRoadPoint(shop.spot.x, shop.spot.z);
  assert(Math.hypot(door.x - shop.spot.x, door.z - shop.spot.z) < 25, `${name} lies by a road`);
  assert(onPlot(shop, shop.spot.x, shop.spot.z), `${name} puts the car down on its own yard`);
  assert(navigation.findShortestRoute(downtown.x, downtown.z, door.x, door.z).points.length >= 2, `${name} can be driven to`);
}
const centre = projection.project((regional.bounds.south + regional.bounds.north) / 2, (regional.bounds.west + regional.bounds.east) / 2);
const ground = { center: centre, ...projection.getBoundsMeters(regional.bounds) };
const world = await PhysicsWorld.create(city.colliderGrid, ground);
const traffic = new TrafficManager(trafficRoads, streets.signals);
const camera = new FollowCamera(1.75);
camera.setObstructionTest((x, y, z) => city.colliderGrid.blocksAtHeight({ x, z }, 0.48, y));
const player = new PlayerVehicle(world, roadGrid, getVehicleSpec('sedan'), '#c12344', downtown.x, downtown.z);
for (const [index, substring] of locations.entries()) {
  const place = places.find((p) => p.name.includes(substring))!;
  const spawn = navigation.findNearestRoadPoint(place.x, place.z);
  const heading = roadGrid.launchHeading(spawn, 0);
  player.resetAt(spawn.x, spawn.z, heading);
  traffic.reset();
  city.updateVisibility(spawn.x, spawn.z, index % 2 ? 'high' : 'medium');
  city.setNightMode(Boolean(index % 2));
  streets.setNightMode(Boolean(index % 2));
  for (let mode = 0; mode < 3; mode++) {
    camera.snapToVehicle(spawn.x, spawn.z, heading, 1);
    camera.updateChase(spawn.x, spawn.z, heading, 1.15, 1 / 60);
    assert(camera.camera.matrixWorld.elements.every(Number.isFinite));
    camera.toggleMode();
  }
  for (let i = 0; i < 120; i++) {
    player.updateControl({ throttle: 1, steer: 0, brake: false }, 1 / 60, 1);
    world.step(1 / 60);
    player.syncMesh();
    const p = player.getPosition();
    assert(p.y > 0 && Number.isFinite(p.z), `Physics ground at ${substring}`);
    streets.update(p.x, p.z, i / 60, 'medium');
    publicSpaces.update(p.x, p.z, 'medium', i / 60);
    traffic.update(1 / 60, p.x, p.z, player.heading);
    plants.update(1 / 60, i / 60, p.x, p.z);
  }
  assert(traffic.group.children.length > 0, `Traffic appears at ${substring}`);
}

// Someone run over is fetched by an ambulance that comes by road, and people run from a burning car
const rescue = new AmbulanceService(plants, (from, to) => navigation.findShortestRoute(from.x, from.z, to.x, to.z).points.slice(1, -1),
  (x, z) => traffic.nearestRoad(x, z), (x, z) => roadGrid.isOnRoad(x, z), world);
let [fetched, offRoad, driven] = [0, 0, 0];
const waits: number[] = [];
for (const substring of locations) {
  const place = places.find((p) => p.name.includes(substring))!;
  const spot = navigation.findNearestRoadPoint(place.x, place.z);
  let at = traffic.nearestRoad(spot.x, spot.z)!;
  const heading = Math.atan2(-(at.ends[1].x - at.ends[0].x), -(at.ends[1].z - at.ends[0].z));
  rescue.reset();
  traffic.reset();
  plants.rebuildForQuality('high');
  let time = 0;
  const step = (cars: boolean) => {
    time += 1 / 30;
    if (cars) traffic.update(1 / 30, at.x, at.z, heading);
    plants.update(1 / 30, time, at.x, at.z);
    rescue.update(1 / 30, time, at.x, at.z, heading, [...traffic.obstacles(), { x: at.x, z: at.z, halfL: 2.2, halfW: 1.3 }]);
    traffic.emergency = rescue.presence;
  };
  for (let i = 0; i < 90; i++) step(true);
  const people = (plants as unknown as { pedestrians: { x: number; z: number; path?: object; tumble?: object; flight?: object }[] }).pedestrians;
  const walkers = people.filter((p) => p.path && Math.hypot(p.x - at.x, p.z - at.z) < 140);
  if (!walkers.length) { console.log(`no walkers at ${substring}`); continue; }
  const victim = walkers[0];
  at = traffic.nearestRoad(victim.x, victim.z)!;
  assert(plants.strike(victim.x, victim.z, heading, 1, 2.2, { x: -Math.sin(heading) * 11, z: -Math.cos(heading) * 11 }) > 0, 'the car hits someone');
  const hurt = people.filter((p) => p.tumble).length;
  const from = time;
  while (people.some((p) => p.tumble) && time - from < 100) {
    step(true);
    const seen = rescue.presence;
    if (seen?.hurried) {
      driven++;
      if (!roadGrid.isOnRoad(seen.x, seen.z)) offRoad++;
    }
  }
  if (!people.some((p) => p.tumble)) { fetched++; waits.push(Math.round(time - from)); }
  else console.log(`nobody came to ${substring}`, hurt, rescue.active);
}
console.log(`ambulance: ${fetched} fetched after ${waits.join(', ')} s, ${driven ? Math.round(offRoad / driven * 100) : 0}% of the drive off the asphalt`);
assert(fetched >= 4 && offRoad < driven * 0.08, 'an ambulance gets to people by road');
rescue.reset();
{
  const people = (plants as unknown as { pedestrians: { x: number; z: number; path?: object; flight?: object }[] }).pedestrians;
  const market = places.find((p) => p.name.includes('New Market'))!;
  for (let i = 0; i < 90; i++) plants.update(1 / 30, i / 30, market.x, market.z);
  const fire = people.find((p) => p.path)!;
  const seat = { x: fire.x + 6, z: fire.z };
  for (let i = 0; i < 5; i++) plants.update(1 / 30, i / 30, seat.x, seat.z);
  plants.setAlarm(seat);
  for (let i = 0; i < 120; i++) plants.update(1 / 30, i / 30, seat.x, seat.z);
  assert(plants.panicked > 0 && Math.hypot(fire.x - seat.x, fire.z - seat.z) > 11, 'people run from a fire');
  plants.setAlarm(null);
  for (let i = 0; i < 2400 && people.some((p) => p.flight); i++) plants.update(1 / 30, i / 30, seat.x, seat.z);
  assert(!people.some((p) => p.flight), 'and walk back once it is out');
}

const exact = new BuildingSpatialGrid();
const footprint = [{ x: 3,z: -1 }, { x: 8,z: -1 }, { x: 8,z: 4 }, { x: 6,z: 4 }, { x: 6,z: 1 }, { x: 3,z: 1 }];
exact.insert({ id: 'concave-lot', cx: 5.5, cz: 1.5, halfW: 2.5, halfD: 2.5, height: 5, outline: footprint,
  roof: [[0, 1, 4], [0, 4, 5], [1, 2, 3], [1, 3, 4]] });
const exactWorld = await PhysicsWorld.create(exact, { center: { x: 0, z: 0 }, width: 400, depth: 400 });
exactWorld.syncNearbyBuildings(4, 3, true);
exactWorld.step(1 / 60);
const isBlocked = (x: number, z: number) => Boolean(exactWorld.world.castRay(new exactWorld.rapier.Ray({ x, y: 1, z }, { x: 1, y: 0, z: 0 }), 1, true));
assert(!isBlocked(4.1, 3.2), 'Concave building does not use a blocking bounding box');
assert(isBlocked(2.3, 0), 'Physical wall matches the footprint');

console.table(results);
console.log({ roads: roadCount, buildings: city.buildingCount, adjusted: city.adjusted, rejected: city.rejected,
  facadeClearanceFailures: 0, trees: plants.treeCount, ...streets.count, cameraModes: 3, drivingSamples: locations.length,
  shopfronts: city.commercial.frontageCount, shopTypes: city.commercial.tradeCount, vendorCounters: city.commercial.vendors,
  mappedPublicSpaces: publicSpaces.plots.filter((p) => p.mapped).length,
  neighborhoodPlots: publicSpaces.plots.filter((p) => !p.mapped).length });
