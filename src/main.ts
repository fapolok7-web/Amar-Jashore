import * as THREE from 'three';
import { loadJashoreData } from './world/osmLoader';
import { GeoProjection, type Point2D } from './world/projection';
import { buildEnvironmentGroup } from './world/environment';
import { buildRoadMeshes, findBoulevardSpawn } from './world/roads';
import { buildBuildingMesh } from './world/buildings';
import { buildInfrastructure } from './world/infrastructure';
import { buildPowerPoles, buildStreetScene } from './world/streets';
import { buildPublicSpaces } from './world/publicSpaces';
import { buildFarms } from './world/farms';
import { daratanaPaving, daratanaTrees } from './world/daratana';
import { jailRoadPaving, jailRoadTrees } from './world/jailRoad';
import { jailRoadEastPaving, jailRoadEastTrees } from './world/jailRoadEast';
import { palbariRoadPaving, palbariRoadTrees } from './world/palbariRoad';
import { MUSEUM_GROUND } from './world/airportRoad';
import { bypassRoadPaving, bypassRoadTrees } from './world/bypassRoad';
import { buildChanchraDivider, chanchraRoadPaving, chanchraRoadTrees } from './world/chanchraRoad';
import { rnRoadPaving, rnRoadTrees } from './world/rnRoad';
import { moniharPaving, moniharTrees } from './world/monihar';
import { newMarketRoadPaving, newMarketRoadTrees } from './world/newMarketRoad';
import { railRoadPaving, railRoadTrees } from './world/railRoad';
import { arabpurRoadPaving, arabpurRoadTrees } from './world/arabpurRoad';
import { mujibRoadTrees } from './world/mujibRoad';
import { ArmyDrill, towardsAirport } from './game/armyDrill';
import { CarDamage } from './game/carDamage';
import { RepairShopLayer, nearestShop, onPlot, repairShops } from './world/repairShops';
import { buildCollectorateAndCulverts } from './world/collectorateAndCulverts';
import { PlaceMarkersManager, projectPlaces, type WorldPlace } from './world/places';
import { PhysicsWorld } from './game/physics';
import { pointInPolygon } from './world/geometry';
import { ObstacleIndex } from './world/obstacles';
import { Breakage } from './game/breakage';
import { SportsGrounds } from './game/sports';
import { buildHawkers, placeHawkers } from './world/hawkers';
import { shopCustomers, ShopLayer, shopSteps } from './world/shops';
import { WaterIndex } from './world/waterIndex';
import { PlayerVehicle, VEHICLES, getVehicleSpec, type ImpactSpot } from './game/vehicle';
import { glbVehicles } from './game/glbVehicleLoader';
import { FollowCamera } from './game/camera';
import { RoadNavigation, RouteLine3D } from './game/navigation';
import {
  calculateMissionStars,
  loadMissions,
  type ResolvedMission,
} from './game/missions';
import { TrafficManager } from './game/traffic';
import { setTrafficNight } from './game/trafficPaint';
import { AmbulanceService } from './game/ambulance';
import { WorldPropsManager } from './game/worldProps';
import { clothMask, loadPeople } from './game/peoplePack';
import { LivingWorldManager } from './game/livingWorld';
import { CantonmentGarrison } from './game/cantonment';
import { onRunway, runwaySpot, type Runway } from './game/aircraft';
import { setCrowdView } from './game/people';
import { CityLighting } from './world/lighting';
import { freeze } from './world/instances';
import { PostProcessingPipeline } from './world/postProcessing';
import { AudioEngine } from './game/audio';
import {
  loadSave,
  resetProgress,
  writeSave,
  type GameSettings,
} from './store/save';
import { t } from './i18n/translations';
import { intro } from './ui/intro';
import { GameScreens, type ScreenName } from './ui/screens';
import { GameHud } from './ui/hud';
import { askPhoneView, fillPhoneScreen, isPhone, isTouchDevice, usesTouch, type PhoneView } from './ui/phoneView';
import { FullMapModal } from './ui/fullMap';
import { MapPainter } from './ui/mapStyle';
import { Showroom } from './game/showroom';

/** Polygon around an airfield feature: a closed area as mapped, or a centre line widened to `width` metres. */
function corridorOutline(points: Point2D[], width: number): Point2D[] {
  if (!width || points.length < 2) return points;
  const a = points[0];
  const b = points[points.length - 1];
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const nx = (-(b.z - a.z) / length) * width / 2;
  const nz = ((b.x - a.x) / length) * width / 2;
  return [{ x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz }, { x: b.x - nx, z: b.z - nz }, { x: a.x - nx, z: a.z - nz }];
}

/** Lets the browser draw the latest loading stage before the next long step blocks this thread. */
function painted(): Promise<void> {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, 120); // hidden tabs never get an animation frame
    requestAnimationFrame(() => setTimeout(() => {
      clearTimeout(fallback);
      resolve();
    }, 0));
  });
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

async function bootstrap() {
  const app = document.getElementById('app');
  if (!app) return;

  let save = loadSave();

  /** Timed missions run on the roads, so there a car stands in for the jet. */
  let needsCar = false;

  function syncPlayerAppearance(): void {
    const chosen = getVehicleSpec(save.selectedVehicle);
    player.setAppearance(
      needsCar && chosen.kind === 'jet' ? VEHICLES[0] : chosen,
      save.selectedColor,
      save.selectedLivery,
      save.selectedFinish,
      save.selectedWheelFinish,
      save.settings.graphics,
    );
    player.setNightMode(save.settings.timeOfDay === 'night' || save.settings.timeOfDay === 'rain');
    player.syncMesh();
  }

  const screens = new GameScreens(save, {
    onOpenWorld: () => {
      audio.unlock();
      void leaveMenu(missions.find((m) => m.config.type === 'freeride') ?? missions[0], true);
    },
    onStartFreeOrFirst: () => {
      audio.unlock();
      void leaveMenu(missions[0]);
    },
    onContinue: () => {
      audio.unlock();
      const idx = missions.findIndex((m) => !save.missionProgress[m.config.id]?.completed);
      void leaveMenu(missions[idx >= 0 ? idx : 0]);
    },
    onNavigate: (screen) => {
      audio.unlock();
      if (screen === 'home') {
        hud.hide();
        fullMap.close();
        activeMission = null;
        routeLine.setRoute(null);
        markers.setTargetBeacon(null, null);
        if (needsCar) {
          needsCar = false;
          syncPlayerAppearance();
        }
      }
      screens.showScreen(screen);
    },
    onExit: () => {
      try {
        if (window.opener) {
          window.close();
        }
      } catch {
        // Browser tabs opened manually cannot be closed by script
      }
      screens.showExitFallback();
    },
    onPlayMission: (missionId) => {
      audio.unlock();
      const found = missions.find((m) => m.config.id === missionId);
      if (found) void leaveMenu(found);
    },
    onSelectVehicle: (vehicleId) => {
      save.selectedVehicle = vehicleId;
      writeSave(save);
      screens.setSave(save);
      syncPlayerAppearance();
    },
    onUnlockVehicle: (vehicleId) => {
      const spec = VEHICLES.find((v) => v.id === vehicleId);
      if (!spec || save.coins < spec.price) return false;
      save.coins -= spec.price;
      if (!save.unlockedVehicles.includes(vehicleId)) {
        save.unlockedVehicles.push(vehicleId);
      }
      save.selectedVehicle = vehicleId;
      writeSave(save);
      screens.setSave(save);
      syncPlayerAppearance();
      return true;
    },
    onSelectColor: (color) => {
      save.selectedColor = color;
      writeSave(save);
      screens.setSave(save);
      syncPlayerAppearance();
    },
    onSelectLivery: (livery) => {
      save.selectedLivery = livery;
      writeSave(save);
      screens.setSave(save);
      syncPlayerAppearance();
    },
    onSelectFinish: (finish) => {
      save.selectedFinish = finish;
      writeSave(save);
      screens.setSave(save);
      syncPlayerAppearance();
    },
    onSelectWheelFinish: (wheel) => {
      save.selectedWheelFinish = wheel;
      writeSave(save);
      screens.setSave(save);
      syncPlayerAppearance();
    },
    onImportGlb: async (vehicleId, file) => {
      const ok = await glbVehicles.importLocalFile(vehicleId, file);
      if (ok) syncPlayerAppearance();
      return ok;
    },
    onClearGlb: (vehicleId) => {
      glbVehicles.clearCustomFile(vehicleId);
      syncPlayerAppearance();
    },
    onUpdateSettings: (patch: Partial<GameSettings>) => {
      save.settings = { ...save.settings, ...patch };
      writeSave(save);
      screens.setSave(save);
      applySettings();
    },
    onResetProgress: () => {
      save = resetProgress(true);
      screens.setSave(save);
      syncPlayerAppearance();
      applySettings();
    },
    onResume: () => {
      audio.unlock();
      screens.showScreen('playing');
      hud.show();
    },
    onRestart: () => {
      audio.unlock();
      if (activeMission) startMission(activeMission);
    },
    onNextMission: () => {
      audio.unlock();
      if (!activeMission) return;
      const idx = missions.findIndex((m) => m.config.id === activeMission!.config.id);
      const next = missions[idx + 1] ?? missions[0];
      startMission(next);
    },
  });
  app.appendChild(screens.root);

  // Every vehicle comes in alongside the map, so choosing one in the garage never waits
  const cars = glbVehicles.loadManifest().then(() => Promise.all(VEHICLES.map((spec) => glbVehicles.load(spec))));

  const mapOnItsWay = loadJashoreData((_label, frac) => intro.progress(frac * 0.5));
  const people = loadPeople();
  mapOnItsWay.catch(() => {}); // awaited below, where a failure is shown

  // 1. Three.js scene, renderer & lighting, while the map is still on its way
  const scene = new THREE.Scene();
  const followCam = new FollowCamera(window.innerWidth / window.innerHeight);

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {
    antialias: false, // 'high' multisamples its own buffer in postProcessing.ts
    alpha: false,
    stencil: true,
    powerPreference: 'high-performance',
  });
  if (!context) throw new Error('This browser could not initialize WebGL 2.');
  const rendererInfo = context.getExtension('WEBGL_debug_renderer_info');
  const softwareRenderer = rendererInfo
    ? /swiftshader|llvmpipe|software|basic render/i.test(String(context.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)))
    : false;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setSize(window.innerWidth, window.innerHeight);
  app.insertBefore(renderer.domElement, screens.root);

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.debug.checkShaderErrors = location.search.includes('check-shaders'); // reading the logs back stalls loading
  const lighting = new CityLighting(scene, renderer);
  const postFx = new PostProcessingPipeline(renderer);
  const { graphics, timeOfDay } = save.settings;
  lighting.configure(timeOfDay, graphics, softwareRenderer);
  postFx.configure(timeOfDay, graphics, softwareRenderer);

  // 2. Load OSM data & projection
  const data = await mapOnItsWay;
  const projection = new GeoProjection(data.meta.bbox);
  const worldBounds = data.worldBounds ?? data.meta.bbox;
  const ground = {
    ...projection.getBoundsMeters(worldBounds),
    center: projection.project((worldBounds.south + worldBounds.north) / 2, (worldBounds.west + worldBounds.east) / 2),
  };
  const places = projectPlaces(data.places, projection);

  // Every car in every paint finish (colours share them). The graphics card gets them ready while the city is built here.
  const showroom = new Showroom();
  showroom.setMood(timeOfDay, scene.environment, renderer.shadowMap.enabled);
  const everyCar = new THREE.Group();
  const lineUpCars = () => {
    for (const spec of VEHICLES) {
      if (!glbVehicles.isReady(spec.id)) continue;
      for (const [finish, wheels] of [['gloss', 'factory'], ['satin', 'silver'], ['pearl', 'factory']] as const) {
        everyCar.add(glbVehicles.buildInstance(spec, save.selectedColor, finish, wheels, graphics).group);
      }
    }
    showroom.scene.add(everyCar);
    return postFx.compile(showroom.scene, showroom.camera);
  };
  // On a slow connection the city goes first and the cars follow once they are here
  const carsEarly = await Promise.race([cars.then(() => true), new Promise<false>((resolve) => setTimeout(resolve, 1500, false))]);
  const carShaders = carsEarly ? lineUpCars() : null;

  // 3. Build 3D city layers
  intro.progress(0.55);
  await painted();
  intro.progress(0.62);
  await painted();
  const { group: roadsGroup, roadGrid, trafficRoads, setRoadAtmosphere, updateVisibility: updateRoadLod } = buildRoadMeshes(data.roads, projection);
  scene.add(roadsGroup);
  const terrain = buildEnvironmentGroup(worldBounds, data.waterways, data.parks, projection, roadGrid, trafficRoads);
  scene.add(terrain.group);
  const nav = new RoadNavigation(data.roads, projection);
  const obstacles = new ObstacleIndex(roadGrid);
  const water = new WaterIndex(data.waterways, projection);

  intro.progress(0.72);
  await painted();
  if (carShaders) {
    await carShaders.built;
    await postFx.warm(showroom.scene, showroom.camera, carShaders.shaders, everyCar);
  }
  // The landmarks' name boards are painted once, so their lettering has to be there first
  await Promise.race([
    Promise.all([document.fonts.load('800 40px Anek', 'Jashore'), document.fonts.load('800 40px Anek', 'যশোর')]).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  const { group: buildingsGroup, colliderGrid, commercial, shops: openings, poles, setNightMode: setBuildingsNightMode, updateVisibility: updateBuildingLod } = buildBuildingMesh(
    data.buildings,
    projection,
    roadGrid,
    places,
  );
  scene.add(buildingsGroup);
  data.buildings = []; // sixty thousand outlines nobody reads again
  followCam.setObstructionTest((x, y, z) => colliderGrid.blocksAtHeight({ x, z }, 0.48, y));
  const railways = buildInfrastructure(data.infrastructure ?? [], projection, roadGrid, colliderGrid, places);
  scene.add(railways.group);
  const streets = buildStreetScene(trafficRoads, roadGrid, colliderGrid, places, obstacles, water);
  scene.add(streets.group);
  const powerPoles = buildPowerPoles(poles, obstacles);
  scene.add(powerPoles.group);
  const publicSpaces = buildPublicSpaces(data.parks, data.publicSpaces ?? [], data.waterways, data.infrastructure ?? [],
    trafficRoads, projection, roadGrid, colliderGrid, obstacles);
  scene.add(publicSpaces.group);
  const civicParks = buildCollectorateAndCulverts(data.parks, data.waterways, trafficRoads, roadGrid, projection, obstacles);
  scene.add(civicParks.group);
  const shops = repairShops(places, projection);
  const workshops = new RepairShopLayer(shops, obstacles);
  scene.add(workshops.group);
  // On the way to the airport the land on the left is farmed; on the right lies the cantonment, where the army trains
  const AIRPORT_ROADS = [238470299, 1069125564, 1069125565, 238469866];
  const airportRoads = AIRPORT_ROADS.flatMap((id) => trafficRoads.filter((road) => road.id === id));
  const airportLand = [
    MUSEUM_GROUND,
    ...shops.map((shop) => shop.outline),
    ...publicSpaces.plots.map((plot) => plot.outline),
    ...(data.infrastructure ?? []).filter((item) => item.kind === 'apron' || item.kind === 'runway')
      .map((item) => corridorOutline(item.coords.map(([lat, lon]) => projection.project(lat, lon)), item.kind === 'runway' ? 90 : 0)),
  ];
  const drill = new ArmyDrill(airportRoads, roadGrid, colliderGrid, water, airportLand, obstacles);
  scene.add(drill.group);
  const farms = buildFarms(airportRoads, roadGrid, colliderGrid, water, [...airportLand, ...drill.outlines],
    (road) => (towardsAirport(road) ? -1 : 1));
  scene.add(farms.group);
  const livingWorld = new LivingWorldManager(data.infrastructure ?? [], data.roads, projection, obstacles);
  scene.add(livingWorld.group);

  const markers = new PlaceMarkersManager(places, roadGrid, colliderGrid);
  scene.add(markers.group);
  const routeLine = new RouteLine3D();
  scene.add(routeLine.line);

  const shopLayer = new ShopLayer(openings, renderer, roadGrid);
  scene.add(shopLayer.group);
  shopLayer.update(0, 0, 0, graphics);

  // The driver starts on the city's shaders now and builds them beside the work below
  updateBuildingLod(0, 0, graphics);
  void postFx.compile(scene, followCam.camera).built;

  // 4. Rapier physics, vehicle, traffic & props
  intro.progress(0.84);
  await Promise.all([cars, people]);
  if (clothMask.image) renderer.initTexture(clothMask);
  const fillShops = shopLayer.invite(renderer);
  if (!carShaders) lineUpCars();
  const physics = await PhysicsWorld.create(colliderGrid, ground, obstacles);
  const daratana = projection.project(23.1667, 89.2095);
  const spawnOrigin = nav.findNearestRoadPoint(daratana.x, daratana.z);
  const player = new PlayerVehicle(
    physics,
    roadGrid,
    getVehicleSpec(save.selectedVehicle),
    save.selectedColor,
    spawnOrigin.x,
    spawnOrigin.z,
    0,
    save.selectedLivery,
    save.selectedFinish,
    save.selectedWheelFinish,
    save.settings.graphics,
    water,
  );
  player.syncMesh();
  scene.add(player.mesh);
  const strip = (data.infrastructure ?? []).find((item) => item.kind === 'runway');
  const [runwayA, runwayB] = strip
    ? [strip.coords[0], strip.coords[strip.coords.length - 1]].map(([lat, lon]) => projection.project(lat, lon))
    : [{ x: -6005, z: -2643 }, { x: -5084, z: -421 }];
  const runway: Runway = { a: runwayA, b: runwayB, width: strip?.width ?? 45 };
  player.runway = runway;
  const aprons = (data.infrastructure ?? []).filter((item) => item.kind === 'apron')
    .map((item) => item.coords.map(([lat, lon]) => projection.project(lat, lon)));
  syncPlayerAppearance();
  physics.syncNearbyBuildings(spawnOrigin.x, spawnOrigin.z, true);

  const traffic = new TrafficManager(trafficRoads, streets.signals);
  traffic.attachPhysics(physics);
  traffic.onBreak = (x, y, z, vx, vz, force, tint) => damage.scatter(x, y, z, vx, vz, Math.min(16, Math.round(force * 1.4)), tint);
  traffic.onSmoke = (x, y, z) => damage.smokeAt(x, y, z);
  traffic.onCrash = (force, mass) => audio.playCrash(Math.min(1.4, force / 8), mass);
  scene.add(traffic.group);

  const bare = daratanaPaving(projection);
  const atShops = shopSteps(openings);
  const pitches = publicSpaces.plots.filter(({ usage }) => usage === 'football' || usage === 'cricket' || usage === 'court');
  const jailRoadBare = jailRoadPaving(projection);
  const jailRoadEastBare = jailRoadEastPaving(projection);
  const palbariRoadBare = palbariRoadPaving(projection);
  const arabpurRoadBare = arabpurRoadPaving(projection);
  const bypassRoadBare = bypassRoadPaving(projection);
  const chanchraRoadBare = chanchraRoadPaving(projection);
  const rnRoadBare = rnRoadPaving(projection);
  const moniharBare = moniharPaving(projection);
  const railRoadBare = railRoadPaving(projection);
  const newMarketBare = newMarketRoadPaving(projection);
  const worldProps = new WorldPropsManager(
    data.parks,
    trafficRoads,
    projection,
    colliderGrid,
    roadGrid,
    [...publicSpaces.plots.map((plot) => plot.outline), ...commercial.retailTrees],
    obstacles,
    water,
    data.waterways.filter((way) => way.isArea).map((way) => way.coords.map(([lat, lon]) => projection.project(lat, lon))),
    (x, z) => onRunway(runway, x, z, 1) || aprons.some((apron) => pointInPolygon({ x, z }, apron)) || farms.contains(x, z) || pitches.some((plot) => pointInPolygon({ x, z }, plot.outline)) || bare(x, z) || atShops(x, z) || jailRoadBare(x, z) || jailRoadEastBare(x, z) || palbariRoadBare(x, z) || arabpurRoadBare(x, z) || bypassRoadBare(x, z) || chanchraRoadBare(x, z) || rnRoadBare(x, z) || moniharBare(x, z) || railRoadBare(x, z) || newMarketBare(x, z) || drill.contains(x, z) || shops.some((shop) => onPlot(shop, x, z, 1.5)),
    [...mujibRoadTrees(projection), ...daratanaTrees(projection), ...jailRoadTrees(projection), ...jailRoadEastTrees(projection), ...palbariRoadTrees(projection), ...arabpurRoadTrees(projection), ...bypassRoadTrees(projection), ...chanchraRoadTrees(projection), ...rnRoadTrees(projection), ...moniharTrees(projection), ...railRoadTrees(projection), ...newMarketRoadTrees(projection)],
  );
  worldProps.bake(renderer);
  scene.add(worldProps.group);
  worldProps.onLanding = (force) => audio.playLanding(force);
  const ambulance = new AmbulanceService(worldProps, (from, to) => nav.findShortestRoute(from.x, from.z, to.x, to.z).points.slice(1, -1),
    (x, z) => traffic.nearestRoad(x, z), (x, z) => roadGrid.isOnRoad(x, z), physics);
  scene.add(ambulance.group);

  // After the trees, lamps and poles, so every stall finds a clear piece of pavement
  const stalls = placeHawkers(trafficRoads.filter((road) => !AIRPORT_ROADS.includes(road.id)), {
    roads: roadGrid, buildings: colliderGrid, obstacles, places, daratana,
    closed: (x, z) => water.contains(x, z, 1.5) || shops.some((shop) => onPlot(shop, x, z, 3)) || drill.contains(x, z) || onRunway(runway, x, z, 1),
  });
  const hawkers = buildHawkers(stalls, obstacles);
  scene.add(hawkers.group);
  worldProps.openStalls([...stalls, ...shopCustomers(openings, roadGrid, colliderGrid, obstacles)]);

  const divider = buildChanchraDivider(projection, obstacles, worldProps.treeModels.coconut, worldProps.foliage);
  scene.add(divider.group);

  const sports = new SportsGrounds(publicSpaces.plots, (x, z) => roadGrid.surfaceHeight(x, z));
  scene.add(sports.group);
  const breakage = new Breakage({
    player, physics, obstacles, props: worldProps, standing: [...streets.standing, publicSpaces.standing, powerPoles.group], pools: streets.pools,
    stalls: hawkers.layer, goods: shopLayer.goods, ground: (x, z) => roadGrid.surfaceHeight(x, z),
    onSmash: (what, force) => audio.playSmash(what, force),
  });
  scene.add(breakage.group);

  const missions = await loadMissions(places);
  const roadAccess = new Map(places.map((place) => {
    const access = nav.findNearestRoadPoint(place.x, place.z);
    return [place.id, Math.hypot(access.x - place.x, access.z - place.z) <= 18 ? place : access];
  }));
  screens.setContextData(missions, places);

  const audio = new AudioEngine();

  // 5. HUD & Full Map
  const outline = (coords: [number, number][]) => coords.map(([lat, lon]) => projection.project(lat, lon));
  const mapPainter = new MapPainter({
    roads: nav.drivableRoads,
    water: data.waterways.filter((way) => way.isArea).map((way) => outline(way.coords)),
    streams: data.waterways.filter((way) => !way.isArea).map((way) => outline(way.coords)),
    parks: data.parks.map((park) => outline(park.coords)),
    runway,
  });
  const hud = new GameHud(mapPainter, places, shops, {
    onRepair: () => towToRepairShop(),
    onPause: () => {
      if (screens.getScreen() === 'playing') {
        hud.hide();
        screens.showScreen('pause');
      }
    },
    onMap: () => toggleFullMap(),
    onCamera: () => hud.setCameraMode(followCam.toggleMode(), true),
    onHorn: () => audio.playHorn(),
  });
  app.appendChild(hud.root);

  const fullMap = new FullMapModal(
    mapPainter,
    [...shops.map((shop) => shop.place), ...places],
    (place: WorldPlace | null) => {
      customWaypoint = place;
      recomputeRoute();
    },
    () => fullMap.close(),
  );
  app.appendChild(fullMap.root);

  // Mission gameplay state
  let activeMission: ResolvedMission | null = null;
  let waypointIdx = 0;
  let customWaypoint: WorldPlace | null = null;
  let elapsedSec = 0;
  let integrity = 100;
  let currentRoute: Point2D[] | null = null;
  let routeRefreshAccum = 0;
  let impactCooldown = 0;
  let lastBlow = 0;
  let wreckTime = 0;
  let toldLiftOff = false;
  const jetSpot = new THREE.Vector3();
  const damage = new CarDamage(player);
  scene.add(damage.group);

  function getActiveTarget(): { name: string; x: number; z: number } | null {
    if (customWaypoint) {
      const access = roadAccess.get(customWaypoint.id) ?? customWaypoint;
      return { name: customWaypoint.name, x: access.x, z: access.z };
    }
    if (activeMission && waypointIdx < activeMission.waypoints.length) {
      const wp = activeMission.waypoints[waypointIdx];
      const access = roadAccess.get(wp.id) ?? wp;
      return { name: wp.name, x: access.x, z: access.z };
    }
    return null;
  }

  function recomputeRoute(): void {
    const target = getActiveTarget();
    if (!target) {
      currentRoute = null;
      routeLine.setRoute(null);
      markers.setTargetBeacon(null, null);
      fullMap.updateRoute(null);
      return;
    }
    const pos = player.getPosition();
    if (player.flight) {
      // Up there the way is a straight line
      currentRoute = null;
      routeLine.setRoute(null);
      markers.setTargetBeacon(target.x, target.z);
      fullMap.updateRoute(null);
      return;
    }
    const res = nav.findShortestRoute(pos.x, pos.z, target.x, target.z);
    currentRoute = res.points;
    routeLine.setRoute(currentRoute);
    markers.setTargetBeacon(target.x, target.z);
    fullMap.updateRoute(currentRoute);
  }

  /** How this phone is held; asked before the first drive, and again on every "Start driving". */
  let phoneView: PhoneView | null = null;

  async function leaveMenu(mission: ResolvedMission, ask = false): Promise<void> {
    if (isPhone() && (ask || !phoneView)) {
      const chosen = await askPhoneView(save.settings.language, phoneView ?? 'landscape');
      if (!chosen) return;
      phoneView = chosen;
    }
    startMission(mission);
  }

  /** Puts the jet at the start of the airport's runway, as new and with its engines idling. */
  function lineUpOnRunway(): void {
    const spot = runwaySpot(runway);
    player.resetAt(spot.x, spot.z, spot.heading);
    damage.repair();
    wreckTime = 0;
    toldLiftOff = false;
    impactCooldown = 0.6;
    traffic.reset();
    traffic.update(0, spot.x, spot.z, spot.heading);
    followCam.resetLook();
    followJet(0);
    hud.showToast(usesTouch() ? t(save.settings.language).flyStartTouch : t(save.settings.language).flyStart, 6500);
    if (getActiveTarget()) recomputeRoute();
  }

  function followJet(dt: number): void {
    const { flight } = player;
    if (!flight) return;
    const pose = player.getRenderPose();
    followCam.updateFlight(jetSpot.set(pose.x, pose.height, pose.z), { heading: pose.heading, pitch: flight.pitch, bank: flight.bank },
      save.settings.cameraDistance, dt, player.getSpeedKmh(), player.getHoodMount());
  }

  /** What only an aircraft needs each frame: take-off hints, landings, crashes and the edge of the map. */
  function watchFlight(dt: number): void {
    const { flight } = player;
    if (!flight) return;
    const strings = t(save.settings.language);
    if (damage.wrecked && !flight.wrecked) flight.crash();
    const fast = flight.onGround && player.speedMps > 67;
    if (fast && !toldLiftOff && !flight.wrecked) {
      toldLiftOff = true;
      hud.showToast(usesTouch() ? strings.flyLiftOffTouch : strings.flyLiftOff, 4000);
    }
    if (!flight.onGround) toldLiftOff = true;
    for (const event of flight.takeEvents()) {
      const { x, z } = player.getPosition();
      if (event === 'landed') hud.showToast(onRunway(runway, x, z, 5) ? strings.jetLanded : strings.jetHard);
      if (event === 'landed' || event === 'hard') audio.playLanding(event === 'hard' ? 9 : 4);
      if (event === 'hard') {
        hud.showToast(strings.jetHard);
        damage.hit(14, { x: 0, z: 0, inX: 0, inZ: 1 });
      }
      if (event === 'crash') {
        damage.destroy();
        audio.playCrash(2, 6);
        hud.showToast(strings.jetCrashed, 5000);
      }
    }
    wreckTime = flight.wrecked ? wreckTime + dt : 0;
    if (wreckTime > 5.5) {
      lineUpOnRunway();
      return;
    }
    const { x, z } = player.getPosition();
    const [half, deep] = [ground.width / 2, ground.depth / 2];
    const beyond = Math.max(Math.abs(x - ground.center.x) - half, Math.abs(z - ground.center.z) - deep);
    if (flight.home ? beyond < -500 : beyond > -120 && !flight.onGround) {
      flight.home = flight.home ? null : { x: ground.center.x, z: ground.center.z };
      if (flight.home) hud.showToast(strings.mapEdge, 3500);
    }
  }

  function startMission(mission: ResolvedMission): void {
    if (phoneView) void fillPhoneScreen(phoneView);
    const onRoads = mission.config.type !== 'freeride';
    if (onRoads !== needsCar) {
      needsCar = onRoads;
      if (getVehicleSpec(save.selectedVehicle).kind === 'jet') syncPlayerAppearance();
    }
    hud.setFlying(player.flight !== null);
    livingWorld.runwayTaken = player.flight !== null;
    activeMission = mission;
    waypointIdx = 0;
    customWaypoint = null;
    elapsedSec = 0;
    integrity = mission.config.maxDamage ?? 100;
    routeRefreshAccum = 0;

    save.hasStarted = true;
    writeSave(save);

    // Every drive sets out from Daratana
    const boulevard = findBoulevardSpawn(trafficRoads, daratana);
    const startPt = boulevard?.point ?? spawnOrigin;
    let spawnHeading = boulevard?.heading ?? roadGrid.launchHeading(startPt, -Math.PI * 0.75);
    if (mission.waypoints.length > 0) {
      const wp = mission.waypoints[0];
      const towardWaypoint = Math.atan2(-(wp.x - startPt.x), -(wp.z - startPt.z));
      spawnHeading = roadGrid.launchHeading(startPt, towardWaypoint);
    }

    player.resetAt(startPt.x, startPt.z, spawnHeading);
    breakage.mendAll();
    damage.repair();
    ambulance.reset();
    traffic.reset();
    traffic.update(0, startPt.x, startPt.z, spawnHeading);
    followCam.snapToVehicle(
      startPt.x,
      startPt.z,
      spawnHeading,
      save.settings.cameraDistance,
      player.getHoodMount(),
    );

    recomputeRoute();
    fullMap.close();
    hud.configure(save.settings.language, save.settings.controlType);
    hud.setCameraMode(followCam.mode, false);
    hud.show();
    screens.showScreen('playing');
    if (player.flight) lineUpOnRunway();
    else if (onRoads && getVehicleSpec(save.selectedVehicle).kind === 'jet') hud.showToast(t(save.settings.language).jetFreeOnly, 4500);
  }

  function finishMission(success: boolean, reason?: string): void {
    // A crash and an arrival can land in the same frame; only the first one counts
    if (!activeMission || screens.getScreen() !== 'playing') return;
    const cfg = activeMission.config;
    const lang = save.settings.language;
    const missionTitle = lang === 'bn' ? cfg.titleBn : cfg.titleEn;

    let stars = 0;
    let coinsEarned = 0;
    if (success) {
      stars = calculateMissionStars(
        cfg,
        elapsedSec,
        (cfg.maxDamage ?? 100) - integrity,
      );
      coinsEarned = cfg.rewardCoins + (stars === 3 ? 40 : stars === 2 ? 15 : 0);
      save.coins += coinsEarned;

      const prev = save.missionProgress[cfg.id];
      const bestTimeSec =
        prev?.bestTimeSec !== undefined
          ? Math.min(prev.bestTimeSec, elapsedSec)
          : elapsedSec;
      save.missionProgress[cfg.id] = {
        completed: true,
        bestTimeSec,
        stars: Math.max(prev?.stars ?? 0, stars),
      };
      writeSave(save);
      screens.setSave(save);
      audio.playSuccess();
    } else {
      audio.playFail();
    }

    const idx = missions.findIndex((m) => m.config.id === cfg.id);
    const hasNext = idx >= 0 && idx + 1 < missions.length;

    hud.hide();
    fullMap.close();
    audio.updateEngine(0, false, player.spec.kind);

    screens.showScreen('result', {
      success,
      missionTitle,
      elapsedSec,
      stars,
      coinsEarned,
      reason,
      hasNext,
    });
  }

  /** Puts a stuck or sunken car back on the nearest road, facing along it. */
  function recoverVehicle(message: string): void {
    const pos = player.getPosition();
    const road = nav.findNearestRoadPoint(pos.x, pos.z);
    player.resetAt(road.x, road.z, roadGrid.launchHeading(road, player.heading));
    followCam.snapToVehicle(road.x, road.z, player.heading, save.settings.cameraDistance, player.getHoodMount());
    impactCooldown = 0.6;
    hud.showToast(message);
    if (getActiveTarget()) recomputeRoute();
  }

  let nextPrepare = 0;

  function tellFire(): void {
    const strings = t(save.settings.language);
    hud.showToast(usesTouch() ? strings.carOnFireTouch : strings.carOnFire, 5000);
  }

  function repairCar(): void {
    damage.repair();
    audio.playRepair();
    hud.showToast(t(save.settings.language).carRepaired);
  }

  /** Has the car brought to the nearest repair shop, where it is made as new. */
  function towToRepairShop(): void {
    if (screens.getScreen() !== 'playing' || fullMap.isOpen()) return;
    if (player.flight) {
      lineUpOnRunway();
      return;
    }
    const pos = player.getPosition();
    const { spot } = nearestShop(shops, pos.x, pos.z);
    player.resetAt(spot.x, spot.z, spot.heading);
    traffic.reset();
    traffic.update(0, spot.x, spot.z, spot.heading);
    followCam.snapToVehicle(spot.x, spot.z, spot.heading, save.settings.cameraDistance, player.getHoodMount());
    impactCooldown = 0.6;
    repairCar();
    if (getActiveTarget()) recomputeRoute();
  }

  function toggleFullMap(): void {
    if (screens.getScreen() !== 'playing') return;
    if (fullMap.isOpen()) {
      fullMap.close();
    } else {
      const pos = player.getPosition();
      fullMap.open(
        save.settings.language,
        pos.x,
        pos.z,
        currentRoute,
        getActiveTarget(),
        player.heading,
      );
    }
  }

  let appliedQuality: GameSettings['graphics'] | null = null;
  /** Frames drawn since the city last changed; a paused city keeps its last picture. */
  let stillFrames = 0;
  let streamX = Infinity;
  let streamZ = Infinity;
  let streamQuality: GameSettings['graphics'] | null = null;
  let renderScale = 1;
  const MIN_SCALE = 0.7;
  // Adaptive resolution: drops the internal render size only while that actually raises the frame rate
  let perfTime = 0;
  const perfFrames: number[] = [];
  let perfTrial: { scale: number; ms: number } | null = null;
  let perfRise: number | null = null;
  let perfCeiling = 1;
  let perfCeilingLeft = 0;
  let perfHold = 3;
  function adaptResolution(frameMs: number): void {
    if (frameMs > 400) return; // tab switch or loading hitch
    perfTime += frameMs;
    perfFrames.push(frameMs);
    if (perfTime < 1500) return;
    // Without the slowest few: a single hitch says nothing about how many pixels this computer can draw
    const steady = perfFrames.sort((a, b) => a - b).slice(0, Math.ceil(perfFrames.length * 0.95));
    const typical = steady.reduce((sum, ms) => sum + ms, 0) / steady.length;
    perfTime = 0;
    perfFrames.length = 0;
    if (perfTrial) {
      if (typical > perfTrial.ms * 0.94) {
        // A screen shows whole refreshes only, so a small gain can stay invisible: try the full step before giving up
        if (renderScale > MIN_SCALE) {
          renderScale = MIN_SCALE;
          setRenderResolution();
          return;
        }
        renderScale = perfTrial.scale; // not limited by pixels, so keep the sharper image
        setRenderResolution();
        perfHold = 40;
      } else perfHold = 2;
      perfTrial = null;
      return;
    }
    if (perfRise !== null) {
      // The sharper picture cost smoothness: go back and stay there instead of flickering between the two
      if (typical > 20) {
        perfCeiling = renderScale = perfRise;
        perfCeilingLeft = 80; // about two minutes; the heavy moment may be over by then
        setRenderResolution();
        perfHold = 20;
      }
      perfRise = null;
      return;
    }
    if (perfCeiling < 1 && --perfCeilingLeft <= 0) perfCeiling = 1;
    if (perfHold-- > 0) return;
    if (typical > 22 && renderScale > MIN_SCALE) {
      perfTrial = { scale: renderScale, ms: typical };
      renderScale = Math.max(MIN_SCALE, renderScale - 0.12);
      setRenderResolution();
    } else if (typical < 17.5 && renderScale < perfCeiling) {
      perfRise = renderScale;
      renderScale = Math.min(perfCeiling, renderScale + 0.06);
      setRenderResolution();
      perfHold = 4;
    }
  }

  function setRenderResolution(): void {
    const quality = save.settings.graphics;
    // Phones pack three pixels where a laptop has one: spend about as many on their small screen, or it looks blurred
    const phoneDpr = Math.sqrt((quality === 'low' ? 0.5e6 : quality === 'medium' ? 0.85e6 : 1.25e6) / (window.innerWidth * window.innerHeight));
    const maxDpr = isTouchDevice() ? Math.max(1, Math.min(2, phoneDpr)) : quality === 'high' ? 1.25 : 1;
    const pixelRatio = Math.min(window.devicePixelRatio, maxDpr) * renderScale;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    postFx.setSize(window.innerWidth, window.innerHeight, pixelRatio);
  }

  function applySettings(): void {
    const cfg = save.settings;
    stillFrames = 0;
    audio.setSettings(cfg.music, cfg.sfx);

    const prevQuality = appliedQuality;
    if (appliedQuality !== cfg.graphics) {
      appliedQuality = cfg.graphics;
      renderScale = softwareRenderer ? 0.72 : 1;
      perfCeiling = 1;
      perfTrial = perfRise = null;
      traffic.rebuildForQuality(cfg.graphics);
      worldProps.rebuildForQuality(cfg.graphics);
      if (prevQuality !== null) {
        syncPlayerAppearance();
      }
    }

    const isNight = cfg.timeOfDay === 'night';
    const isNightOrRain = isNight || cfg.timeOfDay === 'rain';
    player.wetRoad = cfg.timeOfDay === 'rain';

    setRenderResolution();
    lighting.configure(cfg.timeOfDay, cfg.graphics, softwareRenderer);
    postFx.configure(cfg.timeOfDay, cfg.graphics, softwareRenderer);
    setRoadAtmosphere(cfg.timeOfDay);
    setBuildingsNightMode(isNight);
    streets.setNightMode(isNightOrRain);
    divider.setNightMode(isNightOrRain);
    hawkers.setNightMode(isNightOrRain);
    shopLayer.setNightMode(isNightOrRain);
    farms.setNightMode(isNight);
    workshops.setNightMode(isNightOrRain);
    damage.setNightMode(isNight);
    setTrafficNight(isNight);
    publicSpaces.setNightMode(isNightOrRain);
    player.setNightMode(isNightOrRain);
    audio.setRainActive(cfg.timeOfDay === 'rain');
    hud.configure(cfg.language, cfg.controlType);
    showroom.setMood(cfg.timeOfDay, scene.environment, renderer.shadowMap.enabled);
  }

  // Built once and never moved
  for (const layer of [roadsGroup, terrain.group, buildingsGroup, railways.group, streets.group, publicSpaces.group,
    civicParks.group, divider.group, workshops.group, farms.group, drill.group, worldProps.group]) freeze(layer);

  // Placed after the trees so posts and parked vehicles find clear ground
  const garrison = new CantonmentGarrison(trafficRoads, roadGrid, colliderGrid, water, obstacles);
  for (const v of garrison.parked) obstacles.addBox(v.x, v.z, v.width, v.length, v.yaw, 2);
  scene.add(garrison.group);
  freeze(garrison.group);

  showroom.plantTrees(worldProps.treeModels, worldProps.foliage);
  applySettings();

  /**
   * Builds the shaders of the menu and the city with every vehicle in every paint finish (colours share them), and puts
   * their textures on the graphics card. No car, paint or first drive has to wait afterwards.
   */
  async function warmUp(): Promise<void> {
    const view = followCam.camera.clone();
    view.position.set(-9, 5, -13);
    view.lookAt(0, 1, 0);
    const { spec } = player;
    showroom.update(0, spec.halfLength, spec.height, { x: 0, y: 0, fixed: true });
    const rounds = [[showroom.scene, showroom.camera, 0.88], [scene, view, 0.94]] as const;
    player.poseForShow(0, 0);
    // Both scenes at once: the driver works on many shaders side by side
    intro.progress(0.88);
    await painted();
    const compiled = rounds.map(([place, camera]) => {
      place.add(player.mesh, everyCar);
      return postFx.compile(place, camera);
    });
    fillShops();
    // Trees, grass, shadows and landmark walls only join the scene close by: visit the station, the Collectorate, the start
    const stops = [{ x: -648, z: 1700 }, { x: -720, z: 330 }, spawnOrigin];
    const visit = (x: number, z: number) => {
      const { graphics: quality } = save.settings;
      worldProps.update(0, 0, x, z);
      updateBuildingLod(x, z, quality);
      publicSpaces.update(x, z, quality, 0);
      shopLayer.update(x, z, 0, quality);
      hawkers.update(x, z, quality);
      powerPoles.update(x, z);
      view.position.set(x - 9, 5, z - 13);
      view.lookAt(x, 1, z);
      lighting.follow(x, z, view.position, 0);
      return postFx.compile(scene, view);
    };
    // Their shaders are ordered along with the rest, so nobody waits for each stop in turn
    const ordered = stops.map(({ x, z }) => visit(x, z).built);
    view.position.set(-9, 5, -13);
    view.lookAt(0, 1, 0);
    await Promise.all([...compiled.map(({ built }) => built), ...ordered]);
    for (const [i, [place, camera, progress]] of rounds.entries()) {
      intro.progress(progress);
      place.add(player.mesh, everyCar);
      await postFx.warm(place, camera, compiled[i].shaders, everyCar, (share) => {
        intro.progress(progress + 0.05 * Math.min(1, share));
        return painted();
      });
      renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
      postFx.render(place, camera);
    }
    everyCar.removeFromParent();
    player.syncMesh();
    for (const { x, z } of stops) {
      const { shaders, built } = visit(x, z);
      await built;
      await postFx.warm(scene, view, shaders, everyCar, painted);
      postFx.render(scene, view);
      await painted();
    }
  }

  // Keyboard input
  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    audio.unlock();
    keys.add(e.code);
    if (screens.getScreen() === 'playing') {
      // Otherwise Space re-clicks the last HUD button and the arrows scroll the page
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyR') towToRepairShop();
      else if (e.code === 'KeyC') hud.setCameraMode(followCam.toggleMode(), true);
      else if (e.code === 'KeyM') toggleFullMap();
      else if (e.code === 'KeyH') audio.playHorn();
      else if (e.code === 'Escape') {
        if (fullMap.isOpen()) {
          fullMap.close();
        } else {
          hud.hide();
          screens.showScreen('pause');
        }
      }
    } else if (screens.getScreen() === 'pause' && e.code === 'Escape') {
      screens.showScreen('playing');
      hud.show();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  // Leaving the tab pauses the drive and its sound; the page draws nothing while it is out of sight
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden);
    if (!document.hidden || screens.getScreen() !== 'playing') return;
    keys.clear();
    if (fullMap.isOpen()) return;
    hud.hide();
    screens.showScreen('pause');
  });

  // A browser sends many of these while a window edge is dragged or a phone's address bar slides away
  let resizing = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => {
      followCam.camera.aspect = window.innerWidth / window.innerHeight;
      followCam.camera.updateProjectionMatrix();
      applySettings();
    });
  });
  // After sleep or a graphics driver reset the reflections and glow buffers come back empty; progress is already saved
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  // Mouse / touch free look: drag to turn the view all the way around, wheel to zoom, double-click to reset
  const fingers = new Map<number, { x: number; y: number }>();
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 2) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    followCam.looking = true;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('looking');
  });
  canvas.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const [dx, dy, before] = [e.clientX - finger.x, e.clientY - finger.y, spread()];
    finger.x = e.clientX;
    finger.y = e.clientY;
    if (screens.getScreen() !== 'playing') showroom.dragYaw += dx * 0.006;
    else if (fingers.size > 1) followCam.zoomBy((before - spread()) * 3.5);
    else followCam.look(dx, dy);
  });
  const endLook = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (fingers.size) return;
    followCam.looking = false;
    canvas.classList.remove('looking');
  };
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('dblclick', () => followCam.resetLook());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (screens.getScreen() === 'playing') followCam.zoomBy(e.deltaY);
  }, { passive: false });

  await warmUp();
  performance.mark('game ready');

  // The title screen starts running underneath while the loading flight reaches its destination
  screens.showScreen('home');
  void intro.finish();

  // Dev-only handle for automated checks (stripped from production builds)
  if (import.meta.env.DEV) {
    Object.assign(window, { __game: {
      player, physics, followCam, renderer, scene, traffic, ambulance, worldProps, openings, breakage, sports, obstacles, roadGrid, colliderGrid, nav, data, projection,
      missions, places, farms, garrison, drill, damage, shops, startMission, applySettings, postFx, lighting, glbVehicles, getVehicleSpec, getSave: () => save,
    } });
  }

  // Main animation & physics loop
  let lastTime = performance.now();
  let totalTime = 0;

  /** Menus show the player's car on an endless road instead of rendering the whole city behind a panel. */
  const isMenu = (screen: ScreenName) => screen === 'home' || screen === 'missions' || screen === 'garage' ||
    screen === 'settings' || screen === 'details';

  function renderShowroom(screen: ScreenName, dt: number): void {
    if (player.mesh.parent !== showroom.scene) {
      showroom.scene.add(player.mesh);
      player.setCockpitView(false, 0);
      damage.repair();
    }
    const wide = window.innerWidth > 650;
    const view = screen === 'home'
      ? { x: wide ? 0.13 : 0, y: wide ? 0.05 : -0.01, fixed: false }
      : { x: wide && screen === 'garage' ? 0.17 : 0, y: wide ? 0 : 0.2, fixed: screen === 'garage' };
    const rolled = showroom.update(dt, player.spec.halfLength, player.spec.height, view);
    player.poseForShow(rolled, totalTime);
    postFx.render(showroom.scene, showroom.camera);
  }

  /** The brake pedal: slows the car, holds it still, and backs up if it is pressed again (or kept down) once stopped. */
  const pedal = { down: false, backing: false, still: 0 };
  function brakePedal(pressed: boolean, foot: boolean, dt: number): { throttle: number; brake: boolean } {
    const forward = player.getForwardSpeed();
    if (!pressed) pedal.backing = false;
    else if (!pedal.down) pedal.backing = forward < 0.6;
    pedal.still = pressed && forward < 0.5 ? pedal.still + dt : 0;
    if (foot && pedal.still > 0.45) pedal.backing = true;
    pedal.down = pressed;
    if (!pressed) return { throttle: 0, brake: false };
    if (pedal.backing) return { throttle: -1, brake: false };
    // The on-screen pedal is the foot brake; the space bar locks the rear wheels as a handbrake
    return foot && forward > 0.6 ? { throttle: -1, brake: false } : { throttle: 0, brake: true };
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    const frameTime = now - lastTime;
    // Real elapsed time (physics itself runs at a fixed 60 Hz), capped so a long hitch cannot teleport the car
    const dt = Math.min(Math.max(frameTime / 1000, 0), 0.12);
    lastTime = now;
    totalTime += dt;

    const screen = screens.getScreen();
    const isPlaying = screen === 'playing' && !fullMap.isOpen();

    if (isPlaying && activeMission) {
      elapsedSec += dt;
      impactCooldown = Math.max(0, impactCooldown - dt);

      // Gather keyboard + mobile touch controls
      let throttle = hud.touchInput.throttle;
      let steer = hud.touchInput.steer;
      let brake = false;

      const flying = player.flight !== null;
      let pitch = hud.touchInput.pitch;
      if (flying && keys.has('ArrowUp')) pitch = 1;
      else if (flying && keys.has('ArrowDown')) pitch = -1;

      if (keys.has('KeyW') || (!flying && keys.has('ArrowUp'))) throttle = 1;
      else if (keys.has('KeyS') || (!flying && keys.has('ArrowDown'))) throttle = -1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) steer = 1;
      else if (keys.has('KeyD') || keys.has('ArrowRight')) steer = -1;
      if (flying) {
        if (hud.touchInput.brake) throttle = -1;
        brake = keys.has('Space');
      } else {
        const stop = brakePedal(hud.touchInput.brake || keys.has('Space'), hud.touchInput.brake, dt);
        if (stop.throttle || stop.brake) ({ throttle, brake } = stop);
      }

      let maxImpact = 0;
      let struck: { mass: number } | null = null;
      let blow: ImpactSpot | null = null;
      let strike: ReturnType<typeof player.worldBlow> | null = null;
      const input = { throttle, steer, brake, pitch };
      const alpha = physics.advance(
        dt,
        (step) => {
          player.updateControl(input, step, save.settings.sensitivity);
          breakage.meet(step);
        },
        () => {
          const impact = player.resolveStep();
          if (impact <= maxImpact) return;
          maxImpact = impact;
          if (impact > 1.6) {
            blow = player.impactSpot();
            strike = player.worldBlow(blow);
          }
        },
      );
      player.syncMesh(alpha);
      const altitude = player.flight?.altitude ?? 0;
      const low = altitude < 4;
      watchFlight(dt);
      const pos = player.getRenderPose();

      const intact = damage.health > 0;
      damage.update(dt);
      if (intact && damage.wrecked && !flying) tellFire();
      audio.setFire(damage.health <= 0 ? 1 : damage.health <= 15 ? 0.4 : 0);
      if (damage.health < 100 && !flying && onPlot(nearestShop(shops, pos.x, pos.z), pos.x, pos.z)) repairCar();

      const handleCrash = (intensity: number) => {
        audio.playCrash(intensity, struck?.mass);
        if (activeMission?.config.maxDamage !== undefined) {
          integrity = Math.max(0, integrity - Math.round(10 + intensity * 12));
          // Broken parcels cannot be mended; a broken car can
          if (integrity <= 0 && activeMission.config.type === 'delivery') {
            finishMission(false, `${t(save.settings.language).parcelIntegrity}: 0%`);
          }
        }
      };

      // Impact is the speed lost within one physics step: 1.5 m/s is a scrape, 12 m/s a serious crash
      if (maxImpact > 0.35 && low) {
        struck = traffic.reportPlayerHit(pos.x, pos.z, player.heading, player.spec.halfWidth, player.spec.halfLength,
          player.getVelocity(), maxImpact, strike, player.mass);
        if (struck && strike && !flying) {
          const { dirX, dirZ } = strike as ReturnType<typeof player.worldBlow>;
          player.carryOn(dirX, dirZ, maxImpact * 0.8 * player.mass / (player.mass + struck.mass));
        }
      }
      // One crash rings on for a few steps: only a much harder blow counts again at once
      if (blow && (impactCooldown <= 0 || maxImpact > lastBlow * 1.6)) {
        impactCooldown = 0.55;
        lastBlow = maxImpact;
        const before = damage.health;
        damage.hit(maxImpact, blow);
        if (before > 0 && damage.wrecked && !flying) tellFire();
        handleCrash(Math.min(2, maxImpact / 7));
      }
      if (player.waterTime > 1.7) {
        if (impactCooldown <= 0) handleCrash(0.6);
        recoverVehicle(t(save.settings.language).waterRescue);
      }

      setCrowdView(followCam.camera);
      streets.update(pos.x, pos.z, totalTime, save.settings.graphics);
      traffic.update(dt, pos.x, pos.z, player.heading);
      const body = [pos.x, pos.z, pos.heading, player.spec.halfWidth, player.spec.halfLength, player.getVelocity()] as const;
      const knocked = low && Math.max(worldProps.strike(...body), sports.strike(...body));
      if (knocked) audio.playPersonHit(knocked);
      const burning = damage.health <= 15 && !flying;
      worldProps.setAlarm(burning ? pos : null);
      traffic.danger = burning;
      ambulance.update(dt, totalTime, pos.x, pos.z, player.heading, ambulance.active ? [
        ...traffic.obstacles(), { x: pos.x, z: pos.z, halfL: player.spec.halfLength, halfW: player.spec.halfWidth + 0.4 },
      ] : []);
      traffic.emergency = ambulance.presence;
      audio.setSiren(altitude < 60 ? ambulance.siren(pos.x, pos.z) : 0);
      shopLayer.update(pos.x, pos.z, totalTime, save.settings.graphics);
      hawkers.update(pos.x, pos.z, save.settings.graphics);
      powerPoles.update(pos.x, pos.z);
      breakage.update(dt, pos.x, pos.z);
      sports.update(dt, pos.x, pos.z, save.settings.graphics);
      worldProps.update(dt, totalTime, pos.x, pos.z, player.getSpeedKmh() / 3.6, altitude);
      livingWorld.update(totalTime, pos.x, pos.z);
      garrison.update(totalTime, pos.x, pos.z);
      workshops.update(totalTime, pos.x, pos.z);
      drill.update(totalTime, pos.x, pos.z);
      farms.update(pos.x, pos.z, totalTime, save.settings.graphics);
      markers.update(pos.x, pos.z, totalTime);
      const mount = player.getHoodMount();
      const seated = followCam.mode === 3 && Boolean(mount.cockpit);
      player.setCockpitView(seated, now);
      markers.setCockpitView(seated);
      if (flying) followJet(dt);
      else followCam.updateChase(
        pos.x,
        pos.z,
        pos.heading,
        save.settings.cameraDistance,
        dt,
        player.getSpeedKmh(),
        mount,
      );
      if (!flying) traffic.clearView(followCam.camera.position, pos.x, pos.z);
      audio.updateEngine(player.getSpeedKmh(), !flying, player.spec.kind);
      audio.updateJet(player.flight?.lever ?? 0, player.getSpeedKmh(), player.flight !== null && !player.flight.wrecked);

      // Mission progress & route updates
      routeRefreshAccum += dt;
      if (routeRefreshAccum >= 2.2) {
        routeRefreshAccum = 0;
        if (getActiveTarget()) recomputeRoute();
      }

      // Discover landmarks in Free Ride (and everywhere as a nice bonus)
      if (activeMission.config.type === 'freeride' && altitude < 60) {
        for (const pl of places) {
          const access = roadAccess.get(pl.id) ?? pl;
          if (Math.min(Math.hypot(pl.x - pos.x, pl.z - pos.z), Math.hypot(access.x - pos.x, access.z - pos.z)) < 28 &&
              !save.discoveredPlaces.includes(pl.id)) {
            save.discoveredPlaces.push(pl.id);
            save.coins += activeMission.config.rewardCoins;
            writeSave(save);
            screens.setSave(save);
            audio.playCoin();
          }
        }
      }

      // Check waypoint / destination arrival
      const target = getActiveTarget();
      if (target && Math.hypot(target.x - pos.x, target.z - pos.z) < (flying ? 150 : 24)) {
        if (customWaypoint && customWaypoint.name === target.name) {
          customWaypoint = null;
          audio.playCoin();
          recomputeRoute();
        } else if (activeMission) {
          if (waypointIdx + 1 < activeMission.waypoints.length) {
            waypointIdx++;
            audio.playCoin();
            recomputeRoute();
          } else if (activeMission.config.type !== 'freeride') {
            finishMission(true);
          }
        }
      }

      // Check time limit
      const limit = activeMission.config.timeLimitSec;
      if (limit > 0 && elapsedSec >= limit) {
        finishMission(false, t(save.settings.language).timeExpired);
      }

      // Update HUD
      const lang = save.settings.language;
      const strings = t(lang);
      const missionLabel =
        lang === 'bn' ? activeMission.config.titleBn : activeMission.config.titleEn;
      const timeRemaining = limit > 0 ? Math.max(0, limit - elapsedSec) : elapsedSec;
      const maxDmg = activeMission.config.maxDamage;

      // Nearest Jashore landmark / area within 110m for live HUD badge
      let nearbyPlaceName: string | null = null;
      let nearestPlaceDistSq = 110 * 110;
      for (const pl of places) {
        const dx = pl.x - pos.x;
        const dz = pl.z - pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < nearestPlaceDistSq) {
          nearestPlaceDistSq = dSq;
          nearbyPlaceName = pl.name;
        }
      }

      hud.update({
        speedKmh: player.speedMps * 3.6,
        maxSpeedKmh: player.spec.maxSpeedKmh,
        isOffRoad: player.isOffRoad,
        coins: save.coins,
        timeText: formatTimer(timeRemaining),
        timeUrgent: limit > 0 && timeRemaining <= 15,
        missionLabel,
        targetName: target ? target.name : null,
        targetX: target ? target.x : null,
        targetZ: target ? target.z : null,
        playerX: pos.x,
        playerZ: pos.z,
        playerHeading: player.heading,
        routePoints: currentRoute,
        healthPct: damage.health,
        parcelsPct: maxDmg !== undefined && activeMission.config.type === 'delivery' ? (integrity / maxDmg) * 100 : null,
        discoveredText:
          activeMission.config.type === 'freeride'
            ? `${strings.discovered}: ${save.discoveredPlaces.length}/${places.length}`
            : null,
        nearbyPlaceName,
        flight: player.flight && {
          altitude,
          lever: player.flight.lever,
          climb: player.flight.climb,
          warning: player.flight.stalled && altitude > 25 && !player.flight.wrecked ? strings.stall : null,
        },
      });
    } else {
      audio.updateEngine(0, false, player.spec.kind);
      audio.updateJet(0, 0, false);
      audio.setFire(0);
      audio.setSiren(0);
    }

    if (isMenu(screen)) {
      stillFrames = 0;
      if (now > nextPrepare && traffic.prepare()) nextPrepare = now + 250; // spread out, so the showroom keeps turning smoothly
      if (!renderer.getContext().isContextLost()) renderShowroom(screen, dt);
      return;
    }
    if (player.mesh.parent !== scene) {
      scene.add(player.mesh);
      player.syncMesh();
    }
    // Behind the pause menu and the map nothing moves, so the last picture simply stays up
    if (isPlaying) stillFrames = 0;
    else if (++stillFrames > 3) return;
    lighting.updateRain(dt, followCam.camera.position, save.settings.graphics);

    if (!renderer.getContext().isContextLost()) {
      const pos = player.getPosition();
      const { x, z } = followCam.camera.position;
      const quality = save.settings.graphics;
      const altitude = player.flight?.altitude ?? 0;
      const reach = lighting.setAltitude(altitude);
      updateBuildingLod(x, z, quality, reach);
      if (Math.hypot(x - streamX, z - streamZ) > (altitude > 60 ? 45 : 12) || quality !== streamQuality) {
        streamX = x;
        streamZ = z;
        streamQuality = quality;
        updateRoadLod(x, z, quality, reach);
        civicParks.update(x, z);
        divider.update(x, z);
        railways.update(x, z);
        terrain.update(x, z);
      }
      publicSpaces.update(x, z, save.settings.graphics, totalTime);
      terrain.updateWater(totalTime);
      lighting.follow(pos.x, pos.z, followCam.camera.position, totalTime, altitude);
      if (isPlaying) adaptResolution(frameTime); // before drawing: a change of size empties the picture
      postFx.render(scene, followCam.camera);
    }
  }

  requestAnimationFrame(frame);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  intro.fail(err);
});
