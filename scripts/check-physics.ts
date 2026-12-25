import assert from 'node:assert/strict';
import { RoadSpatialGrid } from '../src/world/roads';
import { BuildingSpatialGrid } from '../src/world/buildings';
import { ObstacleIndex } from '../src/world/obstacles';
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
for (const spec of [...VEHICLES, getVehicleSpec('cng')]) {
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

// The same three seconds must cover the same ground on a 30, 60 and 144 Hz display
const distances: number[] = [];
for (const hz of [30, 60, 144]) {
  const { world, car } = await makeCar(getVehicleSpec('byd_atto_2'));
  car.resetAt(0, 0, 0);
  for (let i = 0; i < hz * 3; i++) world.advance(1 / hz, (dt) => car.updateControl(input(1, 0.1), dt, 1), () => car.resolveStep());
  distances.push(Math.abs(car.getPosition().z));
}
assert(Math.max(...distances) - Math.min(...distances) < 0.5, `Frame rate changes the physics: ${distances.map((d) => d.toFixed(2)).join(' / ')}`);
console.table(table);
console.log('Distance after 3 s at 30/60/144 Hz:', distances.map((d) => `${d.toFixed(2)} m`).join(', '));
