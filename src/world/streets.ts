import * as THREE from 'three';
import type { GraphicsQuality } from '../store/save';
import type { BuildingSpatialGrid } from './buildings';
import type { Point2D } from './projection';
import { computeControlledJunctions, type RoadSpatialGrid, type TrafficRoad } from './roads';
import type { WorldPlace } from './places';
import { restrictInstances, StreetInstances } from './instances';
import type { ObstacleIndex } from './obstacles';
import type { WaterIndex } from './waterIndex';

interface Approach {
  road: TrafficRoad;
  dx: number;
  dz: number;
  length: number;
}

interface Junction {
  point: Point2D;
  axis: Approach;
  offset: number;
}

function signalPhase(time: number, offset: number): number {
  const clock = (time + offset) % 32;
  if (clock < 13) return 0;
  if (clock < 16) return 1;
  if (clock < 29) return 2;
  return 3;
}

export class StreetSignals {
  private readonly junctions = new Map<number, Junction>();
  time = 0;

  add(id: number, junction: Junction): void {
    this.junctions.set(id, junction);
  }

  has(id: number): boolean {
    return this.junctions.has(id);
  }

  mustStop(id: number, dx: number, dz: number): boolean {
    const junction = this.junctions.get(id);
    if (!junction) return false;
    const main = Math.abs(junction.axis.dx * dx + junction.axis.dz * dz) >= 0.67;
    return signalPhase(this.time, junction.offset) !== (main ? 0 : 2);
  }
}

interface SignalLens {
  position: THREE.Vector3;
  yaw: number;
  lens: number;
  phase: number;
  main: boolean;
  offset: number;
}

function makeLampGlow(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const halo = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  halo.addColorStop(0, '#ffd88cb0');
  halo.addColorStop(0.48, '#ffcb7254');
  halo.addColorStop(1, '#ffc37800');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The concrete poles that carry the wires along the streets. */
export function buildPowerPoles(poles: readonly { x: number; z: number; yaw: number }[], obstacles: ObstacleIndex) {
  const parts = new StreetInstances(obstacles, /pole/, /pole/);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a59b, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3c4144, roughness: 0.6 });
  const [post, bar] = [new THREE.CylinderGeometry(0.3, 0.5, 1, 8, 1, true), new THREE.BoxGeometry(1, 1, 1)];
  for (const { x, z, yaw } of poles) {
    parts.add('power pole', post, concrete, x, 4.4, z, 0.34, 8.8, 0.34);
    for (const y of [7.14, 7.84, 8.54]) parts.add('wire arm', bar, steel, x + Math.sin(yaw) * 0.275, y, z + Math.cos(yaw) * 0.275, 0.12, 0.08, 0.55, yaw);
  }
  const group = parts.build('Power poles');
  let [lastX, lastZ] = [Infinity, Infinity];
  return {
    group,
    update(x: number, z: number): void {
      if (Math.hypot(lastX - x, lastZ - z) < 26) return;
      [lastX, lastZ] = [x, z];
      restrictInstances(group, x, z, 420);
    },
  };
}

export function buildStreetScene(
  corridors: TrafficRoad[], roads: RoadSpatialGrid, buildings: BuildingSpatialGrid, places: WorldPlace[],
  obstacles?: ObstacleIndex, water?: WaterIndex,
) {
  const group = new THREE.Group();
  group.name = 'Jashore streetscape';
  const signals = new StreetSignals();
  const staticParts = new StreetInstances(obstacles, /LED pole|signal pole|guardrail beam|shelter post|sign post/, /LED pole|signal pole|sign post/);
  const glows = new StreetInstances();
  const lensCells = new Map<string, SignalLens[]>();
  const lamps = new THREE.MeshStandardMaterial({ color: 0xe8ddbb, roughness: 0.36, emissive: 0xffbd69, emissiveIntensity: 0.14 });
  const glowMat = new THREE.MeshBasicMaterial({
    map: makeLampGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.58,
  });
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const groundPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const grey = new THREE.MeshStandardMaterial({ color: 0x57615d, roughness: 0.54, metalness: 0.22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x272d2d, roughness: 0.76 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xbfb9a6, roughness: 0.92 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xeae3cf, roughness: 0.84 });
  const shelterRoof = new THREE.MeshStandardMaterial({ color: 0x366969, metalness: 0.25, roughness: 0.59 });
  const seat = new THREE.MeshStandardMaterial({ color: 0x9b624a, roughness: 0.84 });
  const signalCase = new THREE.MeshStandardMaterial({ color: 0x202423, roughness: 0.69 });
  const guardrailMat = new THREE.MeshStandardMaterial({ color: 0xc6cdd1, metalness: 0.65, roughness: 0.34 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.45 });
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xffb340,
    emissive: 0xff8c1a,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  const lensGeom = new THREE.CircleGeometry(0.083, 12);
  const signs = document.createElement('canvas');
  signs.width = 512;
  signs.height = 256;
  const ctx = signs.getContext('2d')!;
  const paintSign = (y: number, bn: string, en: string, background: string) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, y, 512, 128);
    ctx.fillStyle = '#f8efd9';
    ctx.strokeStyle = '#f8efd9';
    ctx.lineWidth = 3;
    ctx.strokeRect(7, y + 7, 498, 114);
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px "Nirmala UI", "Noto Sans Bengali", sans-serif';
    ctx.fillText(bn, 256, y + 61);
    ctx.font = 'bold 21px system-ui';
    ctx.fillText(en, 256, y + 100);
  };
  paintSign(0, 'বাস স্টপ', 'BUS STOP', '#2f6367');
  paintSign(128, 'যশোর শহর', 'JASHORE CITY', '#245143');
  const signTexture = new THREE.CanvasTexture(signs);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture, side: THREE.DoubleSide, roughness: 0.76 });
  const signFace = (first: boolean) => {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.49 + (first ? 0.505 : 0.005));
    return geometry;
  };
  const busSign = signFace(true);
  const citySign = signFace(false);

  const { junctions: controlledJunctions } = computeControlledJunctions(corridors);
  const controlled: Point2D[] = [];
  for (const j of controlledJunctions) {
    const { id, point, axis, approaches, offset, canSignal } = j;
    controlled.push(point);
    if (canSignal) signals.add(id, { point, axis, offset });
    for (const approach of approaches) {
      const { dx, dz, road, length } = approach;
      if (length < 8 || road.width < 4.5) continue;
      const crossingDist = Math.min(length - 1.3, Math.max(6, axis.road.width * 0.54 + 3));
      const cx = point.x + dx * crossingDist;
      const cz = point.z + dz * crossingDist;
      const yaw = Math.atan2(dx, dz);
      for (let stripe = -road.width / 2 + 0.85; stripe <= road.width / 2 - 0.85; stripe += 0.86) {
        staticParts.add('zebra', groundPlane, paint, cx + dz * stripe, road.elevation + 0.016, cz - dx * stripe,
          0.43, 1, 2.15, yaw);
      }
      staticParts.add('stop line', groundPlane, paint, cx + dx * 1.66, road.elevation + 0.017, cz + dz * 1.66,
        Math.max(1, road.width - 1.4), 1, 0.21, yaw);
      if (!canSignal) continue;
      const distance = road.width / 2 + 0.65;
      const x = cx + dx * 1.3 + dz * distance;
      const z = cz + dz * 1.3 - dx * distance;
      if (roads.blocksPlacement({ x, z }, 0.25, false) || buildings.blocksPlacement({ x, z }, 0.38)) continue;
      staticParts.add('signal pole', tube, grey, x, 1.66, z, 0.13, 3.32, 0.13);
      staticParts.add('signal case', cube, signalCase, x, 3.06, z, 0.31, 0.82, 0.23, yaw);
      const cell = `${Math.floor(x / 160)},${Math.floor(z / 160)}`;
      const lenses = lensCells.get(cell) ?? [];
      const main = Math.abs(axis.dx * dx + axis.dz * dz) >= 0.67;
      for (let lens = 0; lens < 3; lens++) {
        lenses.push({ position: new THREE.Vector3(x + dx * 0.123, 3.29 - lens * 0.23, z + dz * 0.123),
          yaw, lens, main, offset, phase: -1 });
      }
      lensCells.set(cell, lenses);
    }
  }

  const polePositions: Point2D[] = [];
  const stops: Point2D[] = [];
  const busAreas = places.filter((p) => p.amenity === 'bus_station' || p.amenity === 'marketplace');
  const placedBusAreas = new Set<string>();
  for (const road of corridors) {
    if (road.tier === 'local' || road.tier === 'path') continue;
    let toLamp = 13 + road.id % 12;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.3) continue;
      const dx = (b.x - a.x) / length;
      const dz = (b.z - a.z) / length;
      const yaw = Math.atan2(dx, dz);
      for (let offset = toLamp; offset < length; offset += 28) {
        const side = road.id % 2 ? 1 : -1;
        const distance = road.width / 2 + 1.18;
        const x = a.x + dx * offset - dz * distance * side;
        const z = a.z + dz * offset + dx * distance * side;
        const point = { x, z };
        if (polePositions.some((p) => Math.hypot(p.x - x, p.z - z) < 14) ||
            water?.contains(x, z, 0.4) ||
            roads.blocksPlacement(point, 0.25, false) || buildings.blocksPlacement(point, 0.42)) continue;
        polePositions.push(point);
        const lampYaw = yaw + (side > 0 ? Math.PI : 0);
        staticParts.add('LED pole', tube, grey, x, 2.82, z, 0.155, 5.42, 0.155);
        staticParts.add('pole collar', tube, concrete, x, 0.23, z, 0.28, 0.27, 0.28);
        staticParts.add('lamp bracket', cube, grey, x + dz * side * 0.47, 5.45, z - dx * side * 0.47, 0.98, 0.075, 0.07, lampYaw);
        staticParts.add('lamp lens', cube, lamps, x + dz * side * 0.94, 5.45, z - dx * side * 0.94, 0.36, 0.085, 0.24, lampYaw);
        glows.add('night light pool', groundPlane, glowMat, x + dz * side * 2.7, road.elevation + 0.016,
          z - dx * side * 2.7, 7.8, 1, 8.5, yaw);

        if ((i + road.id) % 3 === 0) {
          const px = x + dx * 3;
          const pz = z + dz * 3;
          if (!roads.blocksPlacement({ x: px, z: pz }, 0.42, false) && !buildings.blocksPlacement({ x: px, z: pz }, 0.44)) {
            staticParts.add('drain grate', cube, dark, px + dz * side * 0.95, road.elevation + 0.15, pz - dx * side * 0.95, 0.23, 0.017, 0.55, yaw);
          }
        }
        const busArea = busAreas.find((place) => !placedBusAreas.has(place.id) && Math.hypot(x - place.x, z - place.z) < 105);
        const sx = x - dz * side * 1.62;
        const sz = z + dx * side * 1.62;
        const shelterClear = !roads.blocksPlacement({ x: sx, z: sz }, 2.55, false) && !buildings.blocksPlacement({ x: sx, z: sz }, 2.5);
        if (busArea && shelterClear && stops.every((p) => Math.hypot(sx - p.x, sz - p.z) > 95)) {
          placedBusAreas.add(busArea.id);
          stops.push({ x: sx, z: sz });
          const roofYaw = yaw + Math.PI / 2;
          staticParts.add('shelter platform', cube, concrete, sx, 0.10, sz, 4.25, 0.20, 1.56, roofYaw);
          staticParts.add('shelter roof', cube, shelterRoof, sx, 2.65, sz, 4.38, 0.12, 1.72, roofYaw, undefined, 0.08);
          for (const end of [-1, 1]) {
            staticParts.add('shelter post', tube, grey, sx + dx * end * 1.72, 1.35, sz + dz * end * 1.72, 0.11, 2.5, 0.11);
          }
          staticParts.add('shelter bench', cube, seat, sx, 0.62, sz, 2.8, 0.12, 0.39, roofYaw);
          staticParts.add('bus stop sign', busSign, signMat, sx + dz * side * 0.40, 2.25, sz - dx * side * 0.40,
            1.45, 0.35, 1, roofYaw);
        } else if (road.tier === 'major' && (road.id + i) % 17 === 0) {
          const p = { x: x + dx * 5, z: z + dz * 5 };
          if (!roads.blocksPlacement(p, 0.77, false) && !buildings.blocksPlacement(p, 0.78)) {
            staticParts.add('road sign post', tube, grey, p.x, 1.18, p.z, 0.085, 2.36, 0.085);
            staticParts.add('city direction sign', citySign, signMat, p.x, 2.11, p.z, 1.48, 0.37, 1, lampYaw);
          }
        }
      }
      toLamp = ((toLamp - length) % 28 + 28) % 28;

      // Roadside highway guardrails & reflective delineator bollards along clear major/secondary segments
      if (length >= 18 && (road.tier === 'major' || road.tier === 'secondary')) {
        const edgeDist = road.width / 2 + 0.72;
        const railYaw = yaw + Math.PI / 2;
        const usableLen = length - 11;
        if (road.tier === 'major' && usableLen >= 8) {
          for (const side of [-1, 1] as const) {
            const midX = a.x + dx * (length * 0.5) - dz * edgeDist * side;
            const midZ = a.z + dz * (length * 0.5) + dx * edgeDist * side;
            if (
              roads.blocksPlacement({ x: midX, z: midZ }, 1.25, false) ||
              buildings.blocksPlacement({ x: midX, z: midZ }, 1.35)
            ) continue;
            const startOff = 5.5;
            const endOff = length - 5.5;
            const segLen = endOff - startOff;
            const rx = a.x + dx * (startOff + segLen * 0.5) - dz * edgeDist * side;
            const rz = a.z + dz * (startOff + segLen * 0.5) + dx * edgeDist * side;
            staticParts.add('guardrail beam', cube, guardrailMat, rx, road.elevation + 0.56, rz, segLen, 0.22, 0.08, railYaw);
            for (let pOff = startOff; pOff <= endOff + 0.1; pOff += 4.2) {
              const px = a.x + dx * pOff - dz * edgeDist * side;
              const pz = a.z + dz * pOff + dx * edgeDist * side;
              if (roads.blocksPlacement({ x: px, z: pz }, 0.35, false)) continue;
              staticParts.add('guardrail post', cube, grey, px, road.elevation + 0.34, pz, 0.11, 0.68, 0.11, railYaw);
            }
          }
        } else {
          for (let bOff = 7; bOff <= length - 7; bOff += 18) {
            const side = ((road.id + i + Math.floor(bOff)) % 2 === 0) ? 1 : -1;
            const bx = a.x + dx * bOff - dz * edgeDist * side;
            const bz = a.z + dz * bOff + dx * edgeDist * side;
            if (
              roads.blocksPlacement({ x: bx, z: bz }, 0.45, false) ||
              buildings.blocksPlacement({ x: bx, z: bz }, 0.55)
            ) continue;
            staticParts.add('delineator bollard', tube, bollardMat, bx, road.elevation + 0.38, bz, 0.11, 0.76, 0.11);
            staticParts.add('bollard reflector', tube, reflectorMat, bx, road.elevation + 0.62, bz, 0.125, 0.11, 0.125);
          }
        }
      }
    }
  }
  const furniture = staticParts.build('Crossings, lamps, drains and shelters');
  const nightGlow = glows.build('Street illumination');
  const signalLights = new THREE.Group();
  const signalMeshes: { mesh: THREE.InstancedMesh; lenses: SignalLens[] }[] = [];
  const lensMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const dummy = new THREE.Object3D();
  const lit = [0xff302a, 0xffb739, 0x32f788].map((color) => new THREE.Color(color));
  const dim = [0x482524, 0x584128, 0x254b3b].map((color) => new THREE.Color(color));
  for (const lenses of lensCells.values()) {
    const mesh = new THREE.InstancedMesh(lensGeom, lensMaterial, lenses.length);
    lenses.forEach(({ position, yaw, lens }, i) => {
      dummy.position.copy(position);
      dummy.rotation.y = yaw;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, dim[lens]);
    });
    mesh.computeBoundingSphere();
    signalLights.add(mesh);
    signalMeshes.push({ mesh, lenses });
  }
  group.add(furniture, nightGlow, signalLights);
  nightGlow.visible = false;
  let tick = -1;
  let lastX = Infinity;
  let lastZ = Infinity;
  let lastQuality: GraphicsQuality | undefined;
  return {
    group, signals, standing: [furniture, signalLights], pools: nightGlow, count: { junctions: controlled.length, busStops: stops.length, lamps: polePositions.length },
    setNightMode(night: boolean): void {
      nightGlow.visible = night;
      lamps.emissiveIntensity = night ? 1.18 : 0.08;
    },
    update(x: number, z: number, time: number, quality: GraphicsQuality): void {
      signals.time = time;
      const second = Math.floor(time);
      if (tick !== second) {
        tick = second;
        for (const { mesh, lenses } of signalMeshes) {
          let changed = false;
          lenses.forEach((lens, i) => {
            const phase = signalPhase(time, lens.offset);
            if (lens.phase === phase) return;
            lens.phase = phase;
            const light = phase === (lens.main ? 0 : 2) ? 2 : phase === (lens.main ? 1 : 3) ? 1 : 0;
            mesh.setColorAt(i, light === lens.lens ? lit[lens.lens] : dim[lens.lens]);
            changed = true;
          });
          if (changed && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
      }
      if (lastQuality === quality && Math.hypot(lastX - x, lastZ - z) < 26) return;
      lastQuality = quality;
      lastX = x;
      lastZ = z;
      restrictInstances(furniture, x, z, quality === 'low' ? 280 : 560);
      restrictInstances(nightGlow, x, z, quality === 'low' ? 90 : 200);
      restrictInstances(signalLights, x, z, quality === 'low' ? 145 : 280);
    },
  };
}
