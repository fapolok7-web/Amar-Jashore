import * as THREE from 'three';
import { TrafficManager } from '../src/game/traffic';
import type { TrafficRoad } from '../src/world/roads';
import assert from 'node:assert/strict';
import { RoadSpatialGrid } from '../src/world/roads';
import { BuildingSpatialGrid } from '../src/world/buildings';
import { ObstacleIndex } from '../src/world/obstacles';
import { NearbyModels, StreetInstances } from '../src/world/instances';
import { Shape } from '../src/world/hawkers';
import { Breakage } from '../src/game/breakage';
import type { TreePoint, WorldPropsManager } from '../src/game/worldProps';
import { PhysicsWorld, FIXED_STEP } from '../src/game/physics';
import { getVehicleSpec, steeringBoost, PlayerVehicle, VEHICLES, type VehicleSpec } from '../src/game/vehicle';

// Vehicle dynamics on a flat test track: no city data, so this finishes in seconds. Run: npm run check-physics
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

const ELEVATION = 0.12;
const roads = new RoadSpatialGrid();
roads.addPolyline([{ x: 0, z: 200 }, { x: 0, z: -6000 }], 60, 0, true, 1, ELEVATION); // 60 m wide asphalt strip
const buildings = new BuildingSpatialGrid();
const outline = [{ x: 480, z: -100 }, { x: 520, z: -100 }, { x: 520, z: -60 }, { x: 480, z: -60 }];
buildings.insert({ id: 'wall', cx: 500, cz: -80, halfW: 20, halfD: 20, height: 8, outline, roof: [[0, 1, 2], [0, 2, 3]] });
const obstacles = new ObstacleIndex(roads);
obstacles.addPost(300, -60, 0.3, 8);

const makeCar = async (spec: VehicleSpec) => {
  const world = await PhysicsWorld.create(buildings, { center: { x: 0, z: -2500 }, width: 3000, depth: 8000 }, obstacles);
  return { world, car: new PlayerVehicle(world, roads, spec, '#c12344', 0, 0) };
};
const input = (throttle = 0, steer = 0, brake = false) => ({ throttle, steer, brake });

const table: Record<string, string | number>[] = [];
for (const spec of [...VEHICLES.filter(({ kind }) => kind !== 'jet'), getVehicleSpec('cng')]) {
  const { world, car } = await makeCar(spec);
  let worstJolt = 0;
  const run = (seconds: number, control: ReturnType<typeof input>, until?: () => boolean): number => {
    let t = 0;
    while (t < seconds && !until?.()) {
      car.updateControl(control, FIXED_STEP, 1);
      world.step(FIXED_STEP);
      worstJolt = Math.max(worstJolt, car.resolveStep());
      t += FIXED_STEP;
    }
    return t;
  };

  car.resetAt(0, 0, 0);
  const to50 = run(60, input(1), () => car.getSpeedKmh() >= 50);
  run(75, input(1));
  const top = car.getSpeedKmh();
  assert(top <= spec.maxSpeedKmh * 1.02 && top > spec.maxSpeedKmh * 0.86, `${spec.id} top speed ${top.toFixed(0)} of ${spec.maxSpeedKmh}`);
  assert(Math.abs(car.getPosition().x) < 0.05, `${spec.id} tracks straight`);

  car.resetAt(0, 0, 0);
  run(60, input(1), () => car.getSpeedKmh() >= 50);
  const from = car.getPosition().z;
  run(20, input(-1), () => car.speedMps <= 0.4);
  const stopping = Math.abs(car.getPosition().z - from);
  assert(stopping > 6 && stopping < 30, `${spec.id} stops from 50 km/h in ${stopping.toFixed(1)} m`);
  run(4, input(-1));
  assert(car.speedMps < -2 && car.speedMps > -9, `${spec.id} reverses at a sane speed`);

  // Steady corner: sideways acceleration must stay within tyre grip, and steering left turns left
  car.resetAt(0, 0, 0);
  run(60, input(1), () => car.getSpeedKmh() >= 45);
  const before = car.heading;
  run(1, input(0.4, 1));
  assert(car.heading > before, `${spec.id} steers left`);
  const lateral = Math.abs(car.speedMps * car.yawRate);
  assert(lateral < spec.grip * 9.81 * 1.05 * steeringBoost(car.speedMps), `${spec.id} corners at ${lateral.toFixed(1)} m/s2`);

  // Fast lane change: moves over within a second, and runs straight again as soon as the wheel is let go
  car.resetAt(0, 0, 0);
  run(60, input(1), () => car.getSpeedKmh() >= Math.min(90, spec.maxSpeedKmh * 0.85));
  const lane = car.getPosition().x;
  run(1, input(0.4, 1));
  const moved = Math.abs(car.getPosition().x - lane);
  assert(moved > 2.6, `${spec.id} changes lanes at speed (${moved.toFixed(1)} m in 1 s)`);
  run(0.4, input(0.4));
  assert(Math.abs(car.yawRate) < 0.02, `${spec.id} settles after steering at speed`);

  // Lift-off: rolls to rest and stays there
  car.resetAt(0, 0, 0);
  run(2, input(1));
  run(60, input());
  assert(car.getSpeedKmh() < 0.1, `${spec.id} coasts to a stop`);
  car.syncMesh(1);
  assert(Math.abs(car.mesh.position.y - ELEVATION) < 0.01, `${spec.id} rides on the road surface (${car.mesh.position.y.toFixed(3)})`);
  assert(worstJolt < 0.05, `${spec.id} has no phantom impacts on open road (${worstJolt.toFixed(3)})`);

  // Solid world: a wall and a tree at speed, then drive away again
  for (const [name, x, face] of [['wall', 500, -60], ['tree', 300, -59.7]] as const) {
    car.resetAt(x, 0, 0);
    let hit = 0;
    for (let i = 0; i < 60 * 9; i++) {
      car.updateControl(input(1), FIXED_STEP, 1);
      world.step(FIXED_STEP);
      hit = Math.max(hit, car.resolveStep());
      if (hit > 1) break;
    }
    assert(hit > 3, `${spec.id} feels the ${name} (${hit.toFixed(1)} m/s)`);
    const nose = car.getPosition().z - spec.halfLength;
    assert(nose > face - 0.35, `${spec.id} does not pass through the ${name} (${nose.toFixed(2)})`);
    run(3, input(-1));
    assert(car.getPosition().z - spec.halfLength > face + 1, `${spec.id} can reverse away from the ${name}`);
  }
  table.push({ vehicle: spec.id, '0-50 s': +to50.toFixed(1), 'top km/h': Math.round(top), '50-0 m': +stopping.toFixed(1), 'lateral g': +(lateral / 9.81).toFixed(2), 'lane change m/s': +moved.toFixed(1) });
}

// The jet: takes off, climbs, turns, lands softly, and breaks when it should
{
  const { world, car: jet } = await makeCar(getVehicleSpec('mig_29'));
  jet.setAppearance(getVehicleSpec('mig_29'), '#ffffff', 'plain', 'gloss', 'factory', 'medium');
  jet.runway = { a: { x: 0, z: 100 }, b: { x: 0, z: -5900 }, width: 60 };
  const flight = jet.flight!;
  assert(flight, 'the MiG-29 has a flight model');
  const fly = (seconds: number, control: { throttle?: number; steer?: number; pitch?: number; brake?: boolean }, until?: () => boolean) => {
    let time = 0;
    for (; time < seconds && !until?.(); time += FIXED_STEP) {
      jet.updateControl({ throttle: 0, steer: 0, brake: false, ...control }, FIXED_STEP, 1);
      world.step(FIXED_STEP);
      jet.resolveStep();
    }
    return time;
  };
  jet.resetAt(0, 0, 0);
  fly(5, { throttle: 1, pitch: 1 });
  assert(flight.onGround, 'the jet cannot leave the ground at low speed');
  const roll = fly(30, { throttle: 1, pitch: 1 }, () => !flight.onGround);
  const run = -jet.getPosition().z;
  assert(run > 100 && run < 700, `take-off run ${run.toFixed(0)} m`);
  assert(Math.abs(jet.getPosition().x) < 1, 'the jet tracks straight on the runway');
  fly(6, { pitch: 1 });
  assert(flight.altitude > 120 && !flight.gearDown, `climbs away with its gear up (${flight.altitude.toFixed(0)} m)`);
  assert(flight.takeEvents().join() === 'airborne', 'take-off is reported once');
  fly(3, {});
  const cruise = flight.altitude;
  fly(6, {});
  assert(Math.abs(flight.altitude - cruise) < 12, 'holds its height hands off');
  const from = jet.heading;
  fly(2, { steer: 1 });
  assert(flight.bank > 0.6 && Math.sin(jet.heading - from) > 0, 'banks and turns left');
  fly(30, { pitch: 1 });
  assert(flight.altitude < 630, `stays below the ceiling (${flight.altitude.toFixed(0)} m)`);
  fly(60, { throttle: 1 });
  assert(jet.getSpeedKmh() > 760 && jet.getSpeedKmh() < 810, `top speed ${jet.getSpeedKmh().toFixed(0)}`);

  const approach = (height: number, speed: number) => {
    jet.resetAt(0, 0, 0);
    flight.onGround = false;
    flight.altitude = height;
    jet.speedMps = speed;
    flight.takeEvents();
  };
  approach(30, 75);
  const settled = fly(40, {}, () => flight.onGround);
  assert.deepEqual(flight.takeEvents(), ['landed'], `power off it settles onto the runway by itself (after ${settled.toFixed(0)} s)`);
  fly(20, { brake: true });
  assert(jet.getSpeedKmh() < 2 && !flight.wrecked, 'and brakes to a stop');
  approach(150, 150);
  fly(12, { throttle: 1, pitch: -1 }, () => flight.wrecked);
  assert(flight.wrecked, 'diving into the ground destroys it');
  fly(20, {});
  assert(flight.onGround && jet.getSpeedKmh() < 1, 'the wreck comes to rest');
  jet.resetAt(0, 0, 0);
  assert(!flight.wrecked && flight.onGround && flight.gearDown, 'and a new one stands ready');
  // Coming down on that building: a dive into its roof breaks the jet, and a wreck above it ends up lying on the roof
  const above = (z: number, height: number, speed: number) => {
    jet.resetAt(500, z, 0);
    flight.onGround = false;
    flight.altitude = height;
    jet.speedMps = speed;
  };
  above(-35, 20, 135);
  flight.pitch = -0.6;
  fly(3, { throttle: 1, pitch: -1 });
  assert(flight.wrecked && jet.getSpeedKmh() < 1 && jet.getPosition().z > -130, `a dive onto the roof ends there (${jet.getPosition().z.toFixed(0)}, ${flight.altitude.toFixed(1)} m)`);
  above(-70, 25, 5);
  flight.crash();
  fly(6, {});
  assert(flight.onGround && Math.abs(flight.altitude - 8) < 0.5, `the wreck lies on the roof (${jet.getPosition().z.toFixed(0)}, ${flight.altitude.toFixed(1)} m)`);
  // The wall is 8 m high: solid below that, and no obstacle above
  for (const [height, clear] of [[1, false], [40, true]] as const) {
    approach(height, 110);
    jet.resetAt(500, 120, 0);
    flight.onGround = false;
    flight.altitude = height;
    jet.speedMps = 110;
    let hit = 0;
    for (let i = 0; i < 180; i++) {
      jet.updateControl({ throttle: 1, steer: 0, brake: false }, FIXED_STEP, 1);
      world.step(FIXED_STEP);
      hit = Math.max(hit, jet.resolveStep());
    }
    assert(clear ? hit < 0.1 : hit > 20, `at ${height} m the wall costs ${hit.toFixed(1)} m/s`);
    assert(flight.wrecked !== clear, 'only the low pass ends in the wall');
    if (!clear) assert(jet.getSpeedKmh() < 1 && Math.abs(jet.getPosition().z + 60) < 30, `the wreck stays at the wall (${jet.getPosition().z.toFixed(0)})`);
  }
  console.log(`MiG-29: off the ground after ${(roll + 5).toFixed(1)} s and ${run.toFixed(0)} m, top ${jet.spec.maxSpeedKmh} km/h`);
}

// Crashing into the traffic: light vehicles fly, cars are thrown, a bus hardly moves, and nobody drives through a wreck
{
  const straight = [0, 40, 80, 120, 160, 200, 240, 280, 320].map((d) => ({ x: 0, z: 40 - d }));
  const { world, car } = await makeCar(getVehicleSpec('byd_atto_2'));
  const traffic = new TrafficManager([{
    points: straight, nodeIds: straight.map((_, i) => i + 1), width: 9, oneWay: 0, tier: 'main', elevation: ELEVATION,
  } as unknown as TrafficRoad]);
  traffic.attachPhysics(world);
  const agents = () => (traffic as unknown as { agents: { mesh: THREE.Group; mass: number; halfW: number; halfL: number; wreck?: { roll: number }; shapes?: unknown }[] }).agents;
  const thrown: Record<string, number> = {};
  for (const [name, fits] of [['cng', (m: number) => m < 0.8 && m > 0.3], ['car', (m: number) => m > 1 && m < 3], ['bus', (m: number) => m > 7]] as const) {
    let target: ReturnType<typeof agents>[number] | undefined;
    for (let round = 0; round < 12 && !target; round++) {
      traffic.reset();
      traffic.update(0, 0, 0, 0);
      target = agents().find(({ mass }) => fits(mass));
    }
    assert(target, `a ${name} in the traffic`);
    const { mesh } = target;
    const yaw = mesh.rotation.y;
    const from = mesh.position.clone();
    const away = target.halfL + car.spec.halfLength + 1.5;
    car.resetAt(from.x + Math.sin(yaw) * away, from.z + Math.cos(yaw) * away, yaw);
    car.body.setLinvel({ x: -Math.sin(yaw) * 17, y: 0, z: -Math.cos(yaw) * 17 }, true);
    for (let i = 0; i < 240; i++) {
      let [worst, blow]: [number, ReturnType<typeof car.worldBlow> | null] = [0, null];
      car.updateControl(input(0), FIXED_STEP, 1);
      world.step(FIXED_STEP);
      worst = car.resolveStep();
      if (worst > 1.6) blow = car.worldBlow(car.impactSpot());
      const at = car.getPosition();
      if (worst > 0.35) {
        const struck = traffic.reportPlayerHit(at.x, at.z, car.heading, car.spec.halfWidth, car.spec.halfLength, car.getVelocity(), worst, blow, car.mass);
        if (struck && blow) car.carryOn(blow.dirX, blow.dirZ, worst * 0.8 * car.mass / (car.mass + struck.mass));
      }
      traffic.update(FIXED_STEP, at.x, at.z, car.heading);
      assert(Math.hypot(car.body.linvel().x, car.body.linvel().z) < 20, `the car keeps to a sane speed after hitting the ${name}`);
    }
    thrown[name] = Math.hypot(mesh.position.x - from.x, mesh.position.z - from.z);
    assert(target.shapes, `the ${name} is dented`);
    assert(Boolean(target.wreck) === (name !== 'bus'), `only the ${name} that was thrown stays broken down`);
    if (name !== 'car') continue;
    // The rest of the traffic for a while
    car.resetAt(120, -100, 0);
    let through = 0;
    for (let i = 0; i < 60 * 40; i++) {
      traffic.update(1 / 60, 0, -100, 0);
      for (const other of agents()) {
        if (other === target || other.wreck) continue;
        const [dx, dz] = [mesh.position.x - other.mesh.position.x, mesh.position.z - other.mesh.position.z];
        if (Math.hypot(dx, dz) < Math.min(target.halfW, target.halfL) + other.halfW - 0.2) through++;
      }
    }
    assert(through < 5, `traffic goes around a wreck (${through} frames inside it)`);
  }
  assert(thrown.cng > thrown.car && thrown.car > 5 && thrown.bus < 4 && thrown.cng < 28 && thrown.car < 17, JSON.stringify(thrown));
  console.log(`Struck at 61 km/h: CNG ${thrown.cng.toFixed(1)} m, car ${thrown.car.toFixed(1)} m, bus ${thrown.bus.toFixed(1)} m`);
}

// The same three seconds must cover the same ground on a 30, 60 and 144 Hz display
const distances: number[] = [];
for (const hz of [30, 60, 144]) {
  const { world, car } = await makeCar(getVehicleSpec('byd_atto_2'));
  car.resetAt(0, 0, 0);
  for (let i = 0; i < hz * 3; i++) world.advance(1 / hz, (dt) => car.updateControl(input(1, 0.1), dt, 1), () => car.resolveStep());
  distances.push(Math.abs(car.getPosition().z));
}
assert(Math.max(...distances) - Math.min(...distances) < 0.5, `Frame rate changes the physics: ${distances.map((d) => d.toFixed(2)).join(' / ')}`);
// Lamp posts, trees and stalls give way to a fast car, hold a slow one, and stand again for the next drive
{
  const { world, car } = await makeCar(getVehicleSpec('byd_atto_2'));
  const material = new THREE.MeshLambertMaterial();
  const stalls = new NearbyModels('stalls', material);
  const shape = new Shape().box(1.6, 0.8, 0.8, 0, 0.4, 0, 0xffffff).ball(0.1, 0, 0.9, 0, 0xffffff).build();
  stalls.define('stall', shape, shape);
  const whole = [stalls.add('stall', 60, 0, -60, 0)];
  const posts = new StreetInstances(obstacles, /post/, /post/);
  posts.add('post', new THREE.CylinderGeometry(0.5, 0.5, 1), material, 80, 2.5, -60, 0.15, 5, 0.15);
  const tree = (x: number, kind: TreePoint['kind'], radius: number): TreePoint => {
    const item: TreePoint = { x, z: -60, kind, size: 1, yaw: 1, tint: 0xffffff };
    obstacles.addPost(x, -60, radius, 3, 'tree', item);
    return item;
  };
  const [thin, thick] = [tree(100, 'debdaru', 0.16), tree(120, 'rain', 0.36)];
  obstacles.addBox(60, -60, 1.6, 0.8, 0, 1.2, 'stall', whole);
  const smashed: string[] = [];
  const breakage = new Breakage({
    player: car, physics: world, obstacles, standing: [posts.build('posts')], pools: new THREE.Group(), stalls, goods: new NearbyModels('goods', material),
    props: { moveTree: noop, startle: noop, onLanding: noop } as unknown as WorldPropsManager, ground: () => 0, onSmash: (what) => smashed.push(what),
  });
  /** How far past the thing the car is after driving at it. */
  const ram = (x: number, speed: number): number => {
    car.resetAt(x, -40, 0);
    car.body.setLinvel({ x: 0, y: 0, z: -speed }, true);
    for (let i = 0; i < 200; i++) {
      car.updateControl(input(speed > 5 ? 0.4 : 0.15), FIXED_STEP, 1);
      if (speed <= 5) car.body.setLinvel({ x: 0, y: 0, z: -Math.min(3, Math.hypot(car.body.linvel().z)) }, true);
      breakage.meet(FIXED_STEP);
      world.step(FIXED_STEP);
      car.resolveStep();
      breakage.update(FIXED_STEP, x, -60);
    }
    return -60 - car.getPosition().z;
  };
  for (const [x, what] of [[60, 'stall'], [80, 'post'], [100, 'tree']] as const) {
    assert(ram(x, 3) < 0, `a slow car stops at a ${what}`);
    smashed.length = 0;
    assert(ram(x, 16) > 3 && smashed.includes(what), `a fast car breaks a ${what}`);
  }
  assert(thin.lean?.fallen && whole[0].gone);
  assert(ram(120, 11) < 0 && thick.lean && !thick.lean.fallen && thick.lean.angle > 0.05, 'a thick tree holds and bends');
  assert(ram(120, 28) > 0 && thick.lean.fallen !== false, 'a thick tree breaks under a hard blow');
  breakage.mendAll();
  assert(!thin.lean && !thick.lean && !whole[0].gone);
  assert(ram(100, 3) < 0, 'what was broken stands again');
}
console.table(table);
console.log('Distance after 3 s at 30/60/144 Hz:', distances.map((d) => `${d.toFixed(2)} m`).join(', '));
