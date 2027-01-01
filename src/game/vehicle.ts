import * as THREE from 'three';
import { buildBrakeLights, type BrakeLampSpec, type BrakeLights } from './brakeLights';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from './physics';
import type { RoadSpatialGrid } from '../world/roads';
import type { WaterIndex } from '../world/waterIndex';
import {
  STRADA_COLORS,
  resolveColorHex,
  type GraphicsQuality,
  type LiveryId,
  type PaintFinish,
  type WheelFinish,
} from '../store/save';
import { glbVehicles, type CabinMaterial } from './glbVehicleLoader';
import { FlightModel, JetRig, onRunway, type Runway } from './aircraft';
import { CockpitGauge, type CockpitSpec } from './cockpit';
import type { CameraMount } from './camera';

export type VehicleCategory = 'jashore' | 'strada' | 'aircraft';

/** At speed a car answers the wheel more eagerly than its tyres strictly allow, so it can still change lanes quickly. */
export function steeringBoost(speed: number): number {
  return 1 + 0.6 * THREE.MathUtils.smoothstep(speed, 11, 26);
}

/** A place on the bodywork and the direction it was pushed in, in the car's own metres (the front is at -z). */
export interface ImpactSpot { x: number; z: number; inX: number; inZ: number }

export interface VehicleSpec {
  id: string;
  name: string;
  nameBn: string;
  category: VehicleCategory;
  price: number;
  maxSpeedKmh: number;
  /** Peak launch acceleration (m/s^2); falls off with speed as the engine becomes power limited. */
  accel: number;
  /** Full-pedal deceleration on dry asphalt (m/s^2); up to `BRAKE_BITE` times what the tyres hold sideways. */
  brake: number;
  /** Tyre grip coefficient on dry asphalt. */
  grip: number;
  /** Maximum road-wheel steering angle (radians). */
  maxSteer: number;
  halfWidth: number;
  halfLength: number;
  height: number;
  kind: 'sedan' | 'bike' | 'cng' | 'easybike' | 'ambulance' | 'suv' | 'supercar' | 'jet';
  defaultColor?: string;
  hoodMount?: { hoodHeight: number; hoodForward: number };
  /** Cabin layout of the bundled 3D model. */
  cockpit?: CockpitSpec;
  brakeLamps?: BrakeLampSpec;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'byd_yangwang_u9',
    name: 'BYD Yangwang U9',
    nameBn: 'বিওয়াইডি ইয়াংওয়াং ইউ৯',
    category: 'strada',
    price: 0,
    maxSpeedKmh: 225,
    accel: 12.5,
    brake: 15.5,
    grip: 1.22,
    maxSteer: 0.62,
    halfWidth: 1.02,
    halfLength: 2.38,
    height: 1.18,
    kind: 'supercar',
    defaultColor: '#e8b824',
    brakeLamps: { material: 'MAT_Lights', behind: 1.95, low: 0.6, high: 1.08 },
    hoodMount: { hoodHeight: 1.02, hoodForward: 1.38 },
    cockpit: {
      eye: [-0.345, 1.06, 0.2], tilt: 0.1,
      wheel: { center: [-0.345, 0.855, -0.3], radius: 0.215, lean: 0.4 },
      gauge: { center: [-0.345, 0.872, -0.497], width: 0.24, lean: 0.5 },
    },
  },
  {
    id: 'ford_f150_raptor_r',
    name: 'Ford F-150 Raptor R',
    nameBn: 'ফোর্ড এফ-১৫০ র‍্যাপ্টর আর',
    category: 'strada',
    price: 0,
    maxSpeedKmh: 185,
    accel: 8.6,
    brake: 13.5,
    grip: 0.95,
    maxSteer: 0.6,
    halfWidth: 1.08,
    halfLength: 2.88,
    height: 1.96,
    kind: 'suv',
    defaultColor: '#c8281e',
    brakeLamps: { material: 'Light', behind: 2.3, low: 0.8, high: 1.4, outside: 0.7 },
    hoodMount: { hoodHeight: 2.18, hoodForward: 1.35 },
    cockpit: {
      eye: [-0.445, 1.68, -0.3], tilt: 0.12,
      wheel: { center: [-0.445, 1.425, -0.9], radius: 0.215, lean: 0.34 },
      gauge: { center: [-0.445, 1.432, -1.15], width: 0.27, lean: 0.2 },
    },
  },
  {
    id: 'byd_atto_2',
    name: 'BYD Atto 2',
    nameBn: 'বিওয়াইডি অ্যাটো ২',
    category: 'strada',
    price: 0,
    maxSpeedKmh: 165,
    accel: 7.2,
    brake: 14,
    grip: 1.0,
    maxSteer: 0.64,
    halfWidth: 0.94,
    halfLength: 2.15,
    height: 1.62,
    kind: 'suv',
    defaultColor: '#2f6552',
    brakeLamps: { material: 'Atto2:mk_EmissiveSG1', behind: 1.6, low: 0.9, high: 1.32, lift: 0.05 },
    hoodMount: { hoodHeight: 1.42, hoodForward: 1.45 },
    cockpit: {
      eye: [0.4, 1.29, 0.02], tilt: 0.12,
      wheel: { center: [0.4, 1.015, -0.53], radius: 0.195, lean: 0.38 },
      gauge: { center: [0.4, 1.06, -0.684], width: 0.215, lean: 0.08 },
    },
  },
  {
    id: 'torino_byd',
    name: 'Torino BYD Bus',
    nameBn: 'তোরিনো বিওয়াইডি বাস',
    category: 'jashore',
    price: 0,
    maxSpeedKmh: 120,
    accel: 3.4,
    brake: 10.5,
    grip: 0.78,
    maxSteer: 0.74,
    halfWidth: 1.24,
    halfLength: 5.2,
    height: 3.05,
    kind: 'ambulance',
    defaultColor: '#eeeae0',
    brakeLamps: { material: 'Materiais.005', behind: 5, low: 0.7, high: 1.25 },
    hoodMount: { hoodHeight: 2.12, hoodForward: 4.35 },
    cockpit: {
      eye: [-0.485, 1.78, -3.6], tilt: 0.24, fov: 76,
      wheel: { center: [-0.485, 1.22, -4.2], radius: 0.23, lean: 0.8, build: true },
      gauge: { center: [-0.485, 1.15, -4.62], width: 0.42, lean: 0.62 },
      driverArea: true,
      openWindow: { material: 'Materiais.012', min: [-1.1, 1.15, -4.92], max: [-0.85, 2.15, -3.66] },
    },
  },
  {
    id: 'mig_29',
    name: 'MiG-29 Fighter Jet',
    nameBn: 'মিগ-২৯ যুদ্ধবিমান',
    category: 'aircraft',
    price: 0,
    maxSpeedKmh: 800,
    accel: 11,
    brake: 9,
    grip: 1,
    maxSteer: 0.6,
    halfWidth: 5.6,
    halfLength: 8.65,
    height: 4.7,
    kind: 'jet',
  },
];

/** Local vehicles driven by traffic only; they are not selectable in the garage. */
const TRAFFIC_VEHICLES: VehicleSpec[] = ([
  ['sedan', 'Sedan', 'সেডান', 'sedan', 0.86, 2.15, 1.45],
  ['cng', 'CNG Auto-rickshaw', 'সিএনজি', 'cng', 0.68, 1.32, 1.72],
  ['easybike', 'Easy Bike', 'ইজিবাইক', 'easybike', 0.62, 1.42, 1.78],
  ['bike', 'Motorbike', 'মোটরবাইক', 'bike', 0.34, 1.02, 1.2],
] as const).map(([id, name, nameBn, kind, halfWidth, halfLength, height]) => ({
  id, name, nameBn, kind, halfWidth, halfLength, height,
  category: 'jashore', price: 0, maxSpeedKmh: 60, accel: 4, brake: 7, grip: 0.8, maxSteer: 0.6,
}));

export const VEHICLE_COLORS: string[] = Object.values(STRADA_COLORS).map((c) => c.hex);

export function getVehicleSpec(id: string): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? TRAFFIC_VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
}

/** Brakes bite harder than real tyres would allow, so a car stops where the player expects it to. */
const BRAKE_BITE = 1.6;

export interface VehicleInput {
  throttle: number; // -1..1
  steer: number; // -1 (right) .. +1 (left)
  brake: boolean;
  /** Aircraft only: +1 raises the nose, -1 lowers it. */
  pitch?: number;
}

let contactTexture: THREE.CanvasTexture | undefined;

export function vehicleContactShadow(width: number, length: number): THREE.Mesh {
  if (!contactTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 12, 32, 32, 31);
    gradient.addColorStop(0, '#201811dc');
    gradient.addColorStop(0.55, '#211a14a0');
    gradient.addColorStop(1, '#211a1400');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    contactTexture = new THREE.CanvasTexture(canvas);
    contactTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.024;
  mesh.userData.contactShadow = true;
  return mesh;
}

function getColorLuminance(hex: string): number {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

export function paintLiveryTexture(colorOrId: string, livery: LiveryId): THREE.CanvasTexture {
  const baseHex = resolveColorHex(colorOrId);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const isLight = getColorLuminance(baseHex) > 0.42;
  const contrast = isLight ? '#1c2026' : '#f4f0e6';
  const accent = isLight ? '#c8281e' : '#e8b824';

  if (livery === 'twin_stripe') {
    ctx.fillStyle = contrast;
    ctx.fillRect(104, 0, 16, size);
    ctx.fillRect(136, 0, 16, size);
    ctx.fillStyle = accent;
    ctx.fillRect(99, 0, 2, size);
    ctx.fillRect(155, 0, 2, size);
  } else if (livery === 'targa') {
    // Nose band (y=0..42 maps to front -Z when v=1 at front with flipY=true)
    ctx.fillStyle = contrast;
    ctx.fillRect(0, 0, size, 40);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 40, size, 4);

    // Side rocker sill strips
    ctx.fillStyle = contrast;
    ctx.fillRect(0, 44, 18, size - 44);
    ctx.fillRect(size - 18, 44, 18, size - 44);

    // Heritage hood roundel
    ctx.fillStyle = '#f5f2ea';
    ctx.beginPath();
    ctx.arc(128, 78, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b1f25';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#1b1f25';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('82', 128, 79);
  } else if (livery === 'tricolore') {
    // Italian Verona Tricolore center band
    ctx.fillStyle = '#1a1d22';
    ctx.fillRect(104, 0, 48, size);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(107, 0, 14, size);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(121, 0, 14, size);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(135, 0, 14, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.perVehicle = true;
  return tex;
}

function createPaintMaterial(
  colorHex: string,
  livery: LiveryId,
  finish: PaintFinish,
  graphicsQuality: GraphicsQuality,
): THREE.Material {
  const useTexture = livery !== 'plain';
  const map = useTexture ? paintLiveryTexture(colorHex, livery) : null;
  const baseColor = useTexture ? new THREE.Color(0xffffff) : new THREE.Color(colorHex);

  const roughness = finish === 'satin' ? 0.48 : finish === 'pearl' ? 0.20 : 0.22;
  const metalness = finish === 'satin' ? 0.34 : finish === 'pearl' ? 0.44 : 0.28;

  if (graphicsQuality === 'low') {
    return new THREE.MeshStandardMaterial({
      color: baseColor,
      map,
      roughness,
      metalness,
    });
  }

  if (finish === 'satin') {
    return new THREE.MeshPhysicalMaterial({
      color: baseColor,
      map,
      roughness: 0.34,
      metalness: 0.45,
      clearcoat: 0.28,
      clearcoatRoughness: 0.38,
      envMapIntensity: 1.05,
    });
  }

  if (finish === 'pearl') {
    const pearlTint = new THREE.Color(colorHex).lerp(new THREE.Color(0xfff6e5), 0.72);
    return new THREE.MeshPhysicalMaterial({
      color: baseColor,
      map,
      roughness: 0.12,
      metalness: 0.56,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      sheen: 0.65,
      sheenRoughness: 0.28,
      sheenColor: pearlTint,
      iridescence: 0.72,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.45,
    });
  }

  return new THREE.MeshPhysicalMaterial({
    color: baseColor,
    map,
    roughness: 0.10,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.35,
  });
}

function getRimColorAndProps(
  wheelFinish: WheelFinish,
  isSupercar: boolean,
): { color: number; roughness: number; metalness: number } {
  switch (wheelFinish) {
    case 'silver':
      return { color: 0xe2e6ea, roughness: 0.18, metalness: 0.86 };
    case 'bronze':
      return { color: 0x9c7744, roughness: 0.30, metalness: 0.78 };
    case 'graphite':
      return { color: 0x3b4149, roughness: 0.28, metalness: 0.76 };
    case 'factory':
    default:
      return isSupercar
        ? { color: 0xc5cad0, roughness: 0.22, metalness: 0.78 }
        : { color: 0xabb0ad, roughness: 0.28, metalness: 0.65 };
  }
}

function loftBody(rings: [number, number, number, number][]): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const faces: number[] = [];
  const widths = [1, 0.94, -0.94, -1, -0.93, 0.93];
  const heights = [0.18, 0.9, 0.9, 0.18, 0, 0];

  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxHalfW = 0.01;
  for (const [z, width] of rings) {
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (width > maxHalfW) maxHalfW = width;
  }
  const spanZ = Math.max(0.01, maxZ - minZ);

  rings.forEach(([z, width, bottom, top], i) => {
    const v = THREE.MathUtils.clamp(1 - (z - minZ) / spanZ, 0, 1);
    for (let k = 0; k < 6; k++) {
      const x = width * widths[k];
      const y = bottom + (top - bottom) * heights[k];
      verts.push(x, y, z);
      const u = THREE.MathUtils.clamp(0.5 + x / (2 * maxHalfW), 0, 1);
      uvs.push(u, v);
    }
    if (i === 0) return;
    for (let k = 0; k < 6; k++) {
      const a = (i - 1) * 6 + k;
      const b = (i - 1) * 6 + ((k + 1) % 6);
      faces.push(a, b, a + 6, b, b + 6, a + 6);
    }
  });
  const end = (rings.length - 1) * 6;
  for (let i = 1; i < 5; i++) faces.push(0, i + 1, i, end, end + i, end + i + 1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(faces);
  const surface = geometry.toNonIndexed();
  geometry.dispose();
  surface.computeVertexNormals();
  return surface;
}

/**
 * Scales BoxGeometry UVs so roof/wing panels align seamlessly with body center liveries.
 */
function alignPanelBoxUVs(
  geo: THREE.BoxGeometry,
  widthRatio: number,
  vRear: number,
  vFront: number,
): THREE.BoxGeometry {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    const u = 0.5 + (uv.getX(i) - 0.5) * widthRatio;
    const v = THREE.MathUtils.lerp(vRear, vFront, uv.getY(i));
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

export interface VehicleMeshBuild {
  group: THREE.Group;
  headlights: THREE.SpotLight[];
  wheels: THREE.Object3D[];
  popupHeadlights: THREE.Object3D[];
}

export function createVehicleMesh(
  spec: VehicleSpec,
  colorOrId: string,
  isPlayer = true,
  livery: LiveryId = 'plain',
  finish: PaintFinish = 'gloss',
  wheelFinish: WheelFinish = 'factory',
  graphicsQuality: GraphicsQuality = 'medium',
): VehicleMeshBuild {
  const colorHex = resolveColorHex(colorOrId);
  const isSupercar = spec.kind === 'supercar';
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const popupHeadlights: THREE.Object3D[] = [];

  const paintMat = createPaintMaterial(colorHex, livery, finish, graphicsQuality);
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.42, metalness: 0.25 });
  const bumperMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: isSupercar ? 0x1c2b36 : 0x263943,
    roughness: isSupercar ? 0.14 : 0.24,
    metalness: isSupercar ? 0.48 : 0.35,
  });
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
  const rimCfg = getRimColorAndProps(wheelFinish, isSupercar);
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimCfg.color,
    roughness: rimCfg.roughness,
    metalness: rimCfg.metalness,
  });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x878f98, roughness: 0.38, metalness: 0.72 });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

  group.add(vehicleContactShadow(spec.halfWidth * 2.7, spec.halfLength * 2.45));

  const addWheel = (
    x: number,
    y: number,
    z: number,
    r = 0.34,
    w = 0.24,
    caliperColorHex?: number,
  ) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(x, y, z);

    const tireGeom = new THREE.CylinderGeometry(r, r, w, isSupercar ? 24 : 20);
    tireGeom.rotateZ(Math.PI / 2);
    wheelGroup.add(new THREE.Mesh(tireGeom, wheelMat));

    if (isSupercar && isPlayer) {
      // Recessed brake rotor + multi-spoke performance wheel
      const barrelGeom = new THREE.CylinderGeometry(r * 0.68, r * 0.68, w + 0.012, 18);
      barrelGeom.rotateZ(Math.PI / 2);
      wheelGroup.add(new THREE.Mesh(barrelGeom, carbonMat));

      const rotorGeom = new THREE.CylinderGeometry(r * 0.56, r * 0.56, w * 0.45, 16);
      rotorGeom.rotateZ(Math.PI / 2);
      wheelGroup.add(new THREE.Mesh(rotorGeom, rotorMat));

      const outerSide = Math.sign(x) || 1;
      for (let s = 0; s < 5; s++) {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(0.036, r * 1.24, 0.044),
          rimMat,
        );
        spoke.position.x = outerSide * (w * 0.5 + 0.004);
        spoke.rotation.x = (s * Math.PI) / 5;
        wheelGroup.add(spoke);
      }

      const centerLock = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.16, r * 0.16, w + 0.042, 10).rotateZ(Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: spec.id === 'verona_falco_r' ? 0xdc2626 : 0xd4af37,
          roughness: 0.25,
          metalness: 0.82,
        }),
      );
      wheelGroup.add(centerLock);

      // Non-spinning brake caliper mounted directly to chassis group (not wheelGroup)
      if (caliperColorHex !== undefined) {
        const caliperMat = new THREE.MeshStandardMaterial({
          color: caliperColorHex,
          roughness: 0.3,
          metalness: 0.35,
        });
        const caliper = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, r * 0.38, r * 0.26),
          caliperMat,
        );
        const zBias = z < 0 ? 0.13 : -0.13;
        caliper.position.set(x - outerSide * 0.035, y + r * 0.14, z + zBias);
        group.add(caliper);
      }
    } else {
      const rimGeom = new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.025, 16);
      rimGeom.rotateZ(Math.PI / 2);
      wheelGroup.add(new THREE.Mesh(rimGeom, rimMat));
      if (isPlayer) {
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.19, r * 0.19, w + 0.048, 10),
          bumperMat,
        );
        hub.rotation.z = Math.PI / 2;
        wheelGroup.add(hub);
      }
    }

    group.add(wheelGroup);
    wheels.push(wheelGroup);
  };

  if (spec.kind === 'bike') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 1.5), paintMat);
    frame.position.set(0, 0.58, 0);
    group.add(frame);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.7), darkMat);
    seat.position.set(0, 0.85, 0.18);
    group.add(seat);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.08), darkMat);
    handle.position.set(0, 1.0, -0.52);
    group.add(handle);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 0.28), darkMat);
    torso.position.set(0, 1.18, 0.12);
    torso.rotation.x = 0.28;
    group.add(torso);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), paintMat);
    helmet.position.set(0, 1.54, 0.0);
    group.add(helmet);

    addWheel(0, 0.34, -0.7, 0.34, 0.16);
    addWheel(0, 0.34, 0.7, 0.34, 0.16);
  } else if (spec.kind === 'easybike') {
    // Vibrant Bangladeshi Electric Auto-Rickshaw (Easy Bike) inspired by Baper Rasta
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
    const seatMat = new THREE.MeshLambertMaterial({ color: 0xdb2777 });
    const vestMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const lungiMat = new THREE.MeshLambertMaterial({ color: 0x16a34a });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.44, 2.5), paintMat);
    chassis.position.set(0, 0.46, 0.04);
    group.add(chassis);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.22, 0.85), seatMat);
    seat.position.set(0, 0.74, 0.45);
    group.add(seat);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 1.95), paintMat);
    roof.position.set(0, 1.66, 0.18);
    group.add(roof);

    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.98), goldMat);
    roofTrim.position.set(0, 1.58, 0.18);
    group.add(roofTrim);

    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-0.65, 1.05]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), goldMat);
        post.position.set(sx, 1.15, sz);
        group.add(post);
      }
    }

    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.7, 0.08), goldMat);
    backBoard.position.set(0, 1.02, 1.24);
    group.add(backBoard);

    const dotColors = [0xf43f5e, 0x22d3ee, 0xfacc15, 0x4ade80];
    for (let i = 0; i < 6; i++) {
      const dot = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.08, 0.05),
        new THREE.MeshBasicMaterial({ color: dotColors[i % dotColors.length] }),
      );
      dot.position.set(-0.5 + i * 0.2, 1.42, 1.28);
      group.add(dot);
    }

    const driverLungi = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.25, 0.36), lungiMat);
    driverLungi.position.set(0, 0.72, -0.45);
    group.add(driverLungi);
    const driverVest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.26), vestMat);
    driverVest.position.set(0, 1.02, -0.46);
    group.add(driverVest);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshLambertMaterial({ color: 0x8d5524 }),
    );
    head.position.set(0, 1.34, -0.46);
    group.add(head);

    addWheel(0, 0.26, -1.0, 0.26, 0.18);
    addWheel(-0.68, 0.26, 0.85, 0.26, 0.18);
    addWheel(0.68, 0.26, 0.85, 0.26, 0.18);
  } else if (spec.kind === 'cng') {
    const cngMat =
      colorHex.toLowerCase() === '#e11d48'
        ? new THREE.MeshLambertMaterial({ color: 0x16a34a })
        : paintMat;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.56, 2.35), cngMat);
    body.position.set(0, 0.54, 0.05);
    group.add(body);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.84, 1.78), darkMat);
    canopy.position.set(0, 1.24, 0.22);
    group.add(canopy);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.52, 0.08), glassMat);
    windshield.position.set(0, 1.15, -0.68);
    windshield.rotation.x = -0.22;
    group.add(windshield);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.14, 0.14), bumperMat);
    bumper.position.set(0, 0.34, -1.14);
    group.add(bumper);

    addWheel(0, 0.26, -0.92, 0.26, 0.2);
    addWheel(-0.68, 0.26, 0.78, 0.26, 0.2);
    addWheel(0.68, 0.26, 0.78, 0.26, 0.2);
  } else if (spec.kind === 'supercar') {
    const w = spec.halfWidth * 1.92;
    const l = spec.halfLength * 1.92;
    const baseWidth = w * 0.5;
    const h = spec.height;
    const isStrale = spec.id === 'verona_strale_82';
    const isFalco = spec.id === 'verona_falco_r';
    const beltY = isStrale ? 0.68 : isFalco ? 0.66 : 0.70;
    const caliperHex = isStrale ? 0xeab308 : 0xdc2626;

    // Sculpted mid-engine supercar body
    const chassisRings: [number, number, number, number][] = isStrale
      ? [
          [-l * 0.52, baseWidth * 0.86, 0.19, 0.44],
          [-l * 0.40, baseWidth * 0.96, 0.18, 0.56],
          [-l * 0.18, baseWidth * 1.00, 0.18, 0.69],
          [l * 0.24, baseWidth * 1.03, 0.18, 0.78],
          [l * 0.46, baseWidth * 0.98, 0.22, 0.80],
          [l * 0.51, baseWidth * 0.90, 0.28, 0.76],
        ]
      : isFalco
        ? [
            [-l * 0.53, baseWidth * 0.88, 0.17, 0.46],
            [-l * 0.39, baseWidth * 1.01, 0.16, 0.62],
            [-l * 0.16, baseWidth * 0.99, 0.16, 0.67],
            [l * 0.22, baseWidth * 1.05, 0.16, 0.78],
            [l * 0.46, baseWidth * 0.98, 0.21, 0.74],
            [l * 0.52, baseWidth * 0.89, 0.26, 0.68],
          ]
        : [
            [-l * 0.51, baseWidth * 0.86, 0.18, 0.48],
            [-l * 0.38, baseWidth * 0.99, 0.17, 0.64],
            [-l * 0.16, baseWidth * 0.98, 0.17, 0.70],
            [l * 0.24, baseWidth * 1.03, 0.17, 0.78],
            [l * 0.46, baseWidth * 0.97, 0.22, 0.75],
            [l * 0.51, baseWidth * 0.88, 0.28, 0.69],
          ];

    const chassis = new THREE.Mesh(loftBody(chassisRings), paintMat);
    group.add(chassis);

    // Teardrop cab-forward canopy greenhouse
    const greenhouse = new THREE.Mesh(
      loftBody([
        [-l * 0.26, baseWidth * 0.79, beltY - 0.06, beltY + 0.08],
        [-l * 0.07, baseWidth * 0.72, beltY, h],
        [l * (isStrale ? 0.14 : 0.12), baseWidth * 0.71, beltY, h],
        [l * (isStrale ? 0.27 : 0.26), baseWidth * 0.76, beltY - 0.02, beltY + 0.12],
      ]),
      glassMat,
    );
    group.add(greenhouse);

    // Painted roof panel aligned with body center UVs
    const roofLen = l * 0.22;
    const roofGeo = alignPanelBoxUVs(
      new THREE.BoxGeometry(w * 0.67, 0.044, roofLen),
      0.67,
      0.38,
      0.62,
    );
    const roof = new THREE.Mesh(roofGeo, paintMat);
    roof.position.set(0, h - 0.015, l * 0.02);
    group.add(roof);

    // Front carbon splitter + side skirts + rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.045, 0.28), carbonMat);
    splitter.position.set(0, 0.18, -l * 0.49);
    group.add(splitter);

    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, l * 0.52), carbonMat);
      skirt.position.set(side * (baseWidth * 0.96), 0.17, l * 0.02);
      group.add(skirt);

      const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.05), carbonMat);
      mirrorStalk.position.set(side * (baseWidth * 0.88), beltY + 0.06, -l * 0.16);
      group.add(mirrorStalk);

      const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.13), paintMat);
      mirrorCap.position.set(side * (baseWidth * 0.98), beltY + 0.09, -l * 0.15);
      group.add(mirrorCap);

      // Side air intakes
      const intake = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.24, isStrale ? 0.55 : 0.36),
        carbonMat,
      );
      intake.position.set(side * (baseWidth * 0.97), 0.46, l * 0.13);
      group.add(intake);

      if (isStrale) {
        // Iconic 80s side strakes
        for (let s = 0; s < 3; s++) {
          const strake = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.024, 0.58), paintMat);
          strake.position.set(side * (baseWidth * 0.98), 0.39 + s * 0.07, l * 0.12);
          group.add(strake);
        }
      }
    }

    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.13, 0.06), carbonMat);
    grille.position.set(0, 0.30, -l * 0.50);
    group.add(grille);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.14, 0.14), carbonMat);
    diffuser.position.set(0, 0.25, l * 0.50);
    group.add(diffuser);

    // Exhaust outlets
    const exhaustOffsets = isFalco ? [-0.22, -0.08, 0.08, 0.22] : [-0.46, -0.34, 0.34, 0.46];
    for (const ex of exhaustOffsets) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.048, 0.12, 10).rotateX(Math.PI / 2),
        rotorMat,
      );
      pipe.position.set(ex, 0.28, l * 0.52);
      group.add(pipe);
    }

    // Model-specific signature details
    if (isStrale) {
      // Rear louvered engine cover
      for (let i = 0; i < 4; i++) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.035, 0.11), carbonMat);
        louver.position.set(0, 0.77, l * (0.20 + i * 0.065));
        louver.rotation.x = 0.18;
        group.add(louver);
      }
      // Classic wedge rear wing
      for (const sx of [-0.66, 0.66]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.20, 0.24), paintMat);
        pylon.position.set(sx, 0.86, l * 0.43);
        group.add(pylon);
      }
      const wing = new THREE.Mesh(
        alignPanelBoxUVs(new THREE.BoxGeometry(w * 0.90, 0.05, 0.28), 0.90, 0.02, 0.10),
        paintMat,
      );
      wing.position.set(0, 0.96, l * 0.44);
      group.add(wing);

      // Animated pop-up headlight pods (hinged at rear edge of pod)
      const hlOffset = spec.halfWidth * 0.60;
      for (const sx of [-1, 1]) {
        const pod = new THREE.Group();
        pod.position.set(sx * hlOffset, 0.54, -l * 0.37);

        const lid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.24), paintMat);
        lid.position.set(0, 0.02, -0.11);
        pod.add(lid);

        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.11, 0.20), carbonMat);
        housing.position.set(0, -0.04, -0.10);
        pod.add(housing);

        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.04), headlightMat);
        lens.position.set(0, -0.04, -0.205);
        pod.add(lens);

        group.add(pod);
        popupHeadlights.push(pod);
      }
    } else if (isFalco) {
      // Front aero canards
      for (const sx of [-1, 1]) {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.20), carbonMat);
        canard.position.set(sx * (baseWidth * 0.95), 0.29, -l * 0.43);
        canard.rotation.z = sx * -0.15;
        group.add(canard);
      }

      // Roof scoop
      const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.44), carbonMat);
      roofScoop.position.set(0, h + 0.035, l * 0.04);
      group.add(roofScoop);

      // Exposed V10 engine deck bay
      const bayFloor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.05, l * 0.30), carbonMat);
      bayFloor.position.set(0, 0.72, l * 0.24);
      group.add(bayFloor);

      const plenumMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.34, metalness: 0.55 });
      const stackMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 });
      for (const bank of [-1, 1]) {
        const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, l * 0.24), plenumMat);
        valveCover.position.set(bank * 0.16, 0.77, l * 0.24);
        valveCover.rotation.z = bank * -0.24;
        group.add(valveCover);

        for (let c = 0; c < 5; c++) {
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.08, 8), stackMat);
          stack.position.set(bank * 0.10, 0.82, l * (0.15 + c * 0.045));
          stack.rotation.z = bank * 0.20;
          group.add(stack);
        }
      }

      // Painted rear buttress fins flanking the V10 bay
      for (const sx of [-1, 1]) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, l * 0.28), paintMat);
        buttress.position.set(sx * (w * 0.34), 0.78, l * 0.24);
        group.add(buttress);
      }

      // Top-mounted swan-neck rear wing
      for (const sx of [-0.42, 0.42]) {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.30, 0.12), carbonMat);
        upright.position.set(sx, 0.86, l * 0.43);
        upright.rotation.x = 0.22;
        group.add(upright);

        const swanNeck = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.07, 0.22), carbonMat);
        swanNeck.position.set(sx, 1.02, l * 0.46);
        group.add(swanNeck);
      }
      const falcoWing = new THREE.Mesh(
        alignPanelBoxUVs(new THREE.BoxGeometry(w * 0.98, 0.045, 0.30), 0.96, 0.02, 0.12),
        carbonMat,
      );
      falcoWing.position.set(0, 0.98, l * 0.47);
      falcoWing.rotation.x = 0.08;
      group.add(falcoWing);

      for (const sx of [-1, 1]) {
        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.20, 0.34), paintMat);
        endplate.position.set(sx * (w * 0.49), 0.96, l * 0.47);
        group.add(endplate);
      }
    } else {
      // Verona Corsa 6S sculpted ducktail + glass engine window
      const engineCover = new THREE.Mesh(new THREE.BoxGeometry(w * 0.46, 0.04, l * 0.24), carbonMat);
      engineCover.position.set(0, 0.75, l * 0.24);
      group.add(engineCover);

      const ducktail = new THREE.Mesh(
        alignPanelBoxUVs(new THREE.BoxGeometry(w * 0.82, 0.07, 0.16), 0.82, 0.04, 0.10),
        paintMat,
      );
      ducktail.position.set(0, 0.77, l * 0.46);
      ducktail.rotation.x = -0.25;
      group.add(ducktail);
    }

    // Staggered supercar wheels + non-spinning calipers
    const frontX = spec.halfWidth * 0.92;
    const rearX = spec.halfWidth * 0.95;
    const frontZ = -spec.halfLength * 0.62;
    const rearZ = spec.halfLength * 0.60;
    addWheel(-frontX, 0.33, frontZ, 0.33, 0.24, caliperHex);
    addWheel(frontX, 0.33, frontZ, 0.33, 0.24, caliperHex);
    addWheel(-rearX, 0.355, rearZ, 0.355, 0.29, caliperHex);
    addWheel(rearX, 0.355, rearZ, 0.355, 0.29, caliperHex);
  } else {
    const w = spec.halfWidth * 1.92;
    const l = spec.halfLength * 1.92;
    const isTall = spec.kind === 'ambulance' || spec.kind === 'suv';
    const bodyColorMat =
      spec.kind === 'ambulance'
        ? new THREE.MeshLambertMaterial({ color: 0xf8fafc })
        : paintMat;

    const baseWidth = w * 0.5;
    const h = spec.height;
    const hood = spec.kind === 'ambulance' ? 0.95 : 0.83;
    const chassis = new THREE.Mesh(
      loftBody([
        [-l * 0.50, baseWidth * 0.88, 0.34, hood - 0.13],
        [-l * 0.39, baseWidth * 0.99, 0.28, hood],
        [-l * 0.18, baseWidth, 0.28, hood + 0.07],
        [l * 0.30, baseWidth, 0.28, hood + 0.05],
        [l * 0.47, baseWidth * 0.97, 0.33, hood - 0.02],
        [l * 0.52, baseWidth * 0.88, 0.39, hood - 0.07],
      ]),
      bodyColorMat,
    );
    group.add(chassis);

    const greenhouse = new THREE.Mesh(
      loftBody([
        [-l * 0.27, baseWidth * 0.85, hood - 0.08, hood + 0.10],
        [-l * 0.105, baseWidth * 0.76, hood, h],
        [l * (isTall ? 0.38 : 0.15), baseWidth * 0.76, hood, h],
        [l * (isTall ? 0.46 : 0.34), baseWidth * 0.84, hood - 0.06, isTall ? h - 0.08 : hood + 0.055],
      ]),
      glassMat,
    );
    group.add(greenhouse);

    const roofGeo = alignPanelBoxUVs(
      new THREE.BoxGeometry(w * 0.72, 0.048, l * (isTall ? 0.52 : 0.27)),
      0.72,
      0.34,
      0.66,
    );
    const roof = new THREE.Mesh(roofGeo, bodyColorMat);
    roof.position.set(0, hood + (h - hood) * 0.90 + 0.028, l * (isTall ? 0.14 : 0.022));
    group.add(roof);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, Math.max(0.16, h - hood - 0.07), 0.075),
        darkMat,
      );
      pillar.position.set(baseWidth * side * 0.77, (h + hood) * 0.5 - 0.04, 0);
      group.add(pillar);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.16), bodyColorMat);
      mirror.position.set(baseWidth * side, hood + 0.12, -l * 0.18);
      group.add(mirror);
    }
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, 0.16, 0.056), darkMat);
    grille.position.set(0, 0.48, -l * 0.50 - 0.018);
    group.add(grille);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.11, 0.09), bumperMat);
    diffuser.position.set(0, 0.43, l * 0.52);
    group.add(diffuser);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.13, 0.028), rimMat);
    plate.position.set(0, 0.57, l * 0.52 + 0.018);
    group.add(plate);

    if (spec.kind === 'ambulance') {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.03, 0.18, l * 0.96),
        new THREE.MeshLambertMaterial({ color: 0xdc2626 }),
      );
      stripe.position.set(0, 0.62, 0);
      group.add(stripe);

      const siren = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.14, 0.25),
        new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      );
      siren.position.set(0, 1.92, -0.5);
      group.add(siren);
    }

    const wheelX = spec.halfWidth * 0.92;
    const wheelZ = spec.halfLength * 0.64;
    addWheel(-wheelX, 0.34, -wheelZ);
    addWheel(wheelX, 0.34, -wheelZ);
    addWheel(-wheelX, 0.34, wheelZ);
    addWheel(wheelX, 0.34, wheelZ);
  }

  // Headlight & taillight lenses
  const hlOffset =
    spec.kind === 'bike' || spec.kind === 'easybike' || spec.kind === 'cng'
      ? 0
      : spec.halfWidth * 0.62;
  const frontZ = -spec.halfLength + 0.04;
  const rearZ = spec.halfLength + 0.028;

  if (spec.kind === 'bike' || spec.kind === 'cng' || spec.kind === 'easybike') {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), headlightMat);
    hl.position.set(0, 0.75, frontZ);
    group.add(hl);
  } else if (spec.kind === 'supercar') {
    const isStrale = spec.id === 'verona_strale_82';
    for (const sx of [-1, 1]) {
      if (!isStrale) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.065, 0.10), headlightMat);
        hl.position.set(sx * hlOffset, 0.48, frontZ + 0.04);
        group.add(hl);
      } else {
        // Subtle front bumper fog/DRL strip when pop-ups are closed
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.05), headlightMat);
        drl.position.set(sx * hlOffset, 0.34, frontZ - 0.02);
        group.add(drl);
      }

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.065, 0.07), taillightMat);
      tl.position.set(sx * (spec.halfWidth * 0.56), 0.60, rearZ - 0.02);
      group.add(tl);

      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.06), reverseLightMat);
      rl.position.set(sx * (spec.halfWidth * 0.25), 0.54, rearZ - 0.02);
      group.add(rl);
    }
  } else {
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.084, 0.075), headlightMat);
      hl.position.set(sx * hlOffset, 0.62, frontZ);
      group.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.085, 0.075), taillightMat);
      tl.position.set(sx * hlOffset, 0.69, rearZ);
      group.add(tl);

      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.065), reverseLightMat);
      rl.position.set(sx * (hlOffset - 0.18), 0.62, rearZ);
      group.add(rl);
    }
  }

  if (!isPlayer) return { group, headlights: [], wheels, popupHeadlights };
  group.traverse((object) => {
    if (object instanceof THREE.Mesh && !object.material.transparent) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  const beam = new THREE.SpotLight(0xfff1d6, 0, 80, Math.PI / 5.2, 0.85, 1.15);
  beam.position.set(0, 1.9, frontZ - 0.1); // above the real lamps: at bumper height light only grazes the road
  const beamTarget = new THREE.Object3D();
  beamTarget.position.set(0, 0.1, frontZ - 18);
  group.add(beam);
  group.add(beamTarget);
  beam.target = beamTarget;

  return { group, headlights: [beam], wheels, popupHeadlights };
}

function disposeMaterialAndTextures(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial & THREE.MeshPhysicalMaterial;
  if (std.map && std.map.userData?.perVehicle) std.map.dispose();
  if (std.roughnessMap && std.roughnessMap.userData?.perVehicle) std.roughnessMap.dispose();
  if (std.normalMap && std.normalMap.userData?.perVehicle) std.normalMap.dispose();
  mat.dispose();
}

const GRAVITY = 9.81;
/** Headlight strength, and the free distance ahead (m) from which it is used in full. */
const BEAM_POWER = 420;
const BEAM_FULL_AT = 14;

/** Second-order spring used for ride height, pitch and roll. */
const pivotShift = new THREE.Vector3();

class Spring {
  value = 0;
  private velocity = 0;

  constructor(private readonly frequency: number, private readonly damping: number) {}

  update(target: number, dt: number): number {
    this.velocity += ((target - this.value) * this.frequency ** 2 - 2 * this.damping * this.frequency * this.velocity) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }

  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

function moveToward(value: number, target: number, maxDelta: number): number {
  return Math.abs(target - value) <= maxDelta ? target : value + Math.sign(target - value) * maxDelta;
}

function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export class PlayerVehicle {
  readonly mesh: THREE.Group;
  private headlights: THREE.SpotLight[];
  private wheels: THREE.Object3D[];
  private popupHeadlights: THREE.Object3D[];
  private readonly physics: PhysicsWorld;
  private readonly roadGrid: RoadSpatialGrid;
  private body!: RAPIER.RigidBody;

  spec: VehicleSpec;
  color: string;
  livery: LiveryId;
  finish: PaintFinish;
  wheelFinish: WheelFinish;
  graphicsQuality: GraphicsQuality;

  private nightActive = false;
  private popupTarget = 0;
  private popupProgress = 0;

  /** Sprung part of a loaded 3D model: leans and dives while its wheels stay planted. */
  private sprung: THREE.Object3D | null = null;
  private frontWheels: THREE.Object3D[] = [];
  private wheelRadius = 0.36;
  private steeringWheel: THREE.Object3D | null = null;
  private cabinMaterials: CabinMaterial[] = [];
  private gauge: CockpitGauge | null = null;
  private cabinGlow = 0;
  private readonly ride = new Spring(15, 0.62);
  private readonly slopePitch = new Spring(12, 0.8);
  private readonly slopeRoll = new Spring(12, 0.8);
  private readonly bodyPitch = new Spring(9, 0.5);
  private readonly bodyRoll = new Spring(9, 0.55);
  private steerAngle = 0;
  private commandedX = 0;
  private commandedZ = 0;
  private longAccel = 0;
  private yawRate = 0;
  private prevX = 0;
  private prevZ = 0;
  private prevHeading = 0;
  private prevRide = 0;
  private renderAlpha = 1;
  private brakeLights: BrakeLights | null = null;
  /** Only while the chosen vehicle is an aircraft. */
  flight: FlightModel | null = null;
  runway: Runway | null = null;
  private jet: JetRig | null = null;
  private contact: THREE.Mesh | null = null;
  private prevPitch = 0;
  private prevBank = 0;
  private flightTime = 0;

  /** Set from the weather: wet asphalt has roughly a quarter less grip. */
  wetRoad = false;
  /** Share of the engine's pull that is left; damage lowers it. */
  enginePower = 1;
  /** Speed change of the latest physics step that nothing but a collision explains (world axes). */
  private blowX = 0;
  private blowZ = 0;
  /** Seconds the car has been in deep water. */
  waterTime = 0;

  heading = 0; // radians, 0 faces -Z (North)
  speedMps = 0;
  isOffRoad = false;

  constructor(
    physics: PhysicsWorld,
    roadGrid: RoadSpatialGrid,
    spec: VehicleSpec,
    color: string,
    spawnX: number,
    spawnZ: number,
    spawnHeading = 0,
    livery: LiveryId = 'plain',
    finish: PaintFinish = 'gloss',
    wheelFinish: WheelFinish = 'factory',
    graphicsQuality: GraphicsQuality = 'medium',
    private readonly water?: WaterIndex,
  ) {
    this.physics = physics;
    this.roadGrid = roadGrid;
    this.spec = spec;
    this.color = color;
    this.livery = livery;
    this.finish = finish;
    this.wheelFinish = wheelFinish;
    this.graphicsQuality = graphicsQuality;

    const built = createVehicleMesh(
      spec,
      color,
      true,
      livery,
      finish,
      wheelFinish,
      graphicsQuality,
    );
    this.mesh = built.group;
    this.headlights = built.headlights;
    this.wheels = built.wheels;
    this.popupHeadlights = built.popupHeadlights;

    this.createBody(spawnX, spawnZ, spawnHeading);
  }

  private createBody(x: number, z: number, heading: number): void {
    const R = this.physics.rapier;
    const halfHeight = this.spec.height * 0.45;
    // The road surface is a height field handled by the suspension, so the rigid body slides in the XZ plane.
    // This keeps kerbs and collider seams from ever launching or snagging the car.
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(x, halfHeight + 0.22, z)
      .setCcdEnabled(true)
      .setCanSleep(false)
      .enabledTranslations(true, false, true)
      .enabledRotations(false, true, false);
    this.body = this.physics.world.createRigidBody(desc);

    const { halfWidth, halfLength } = this.spec;
    const round = 0.14; // rounded corners glance off walls and poles instead of catching
    const colDesc = R.ColliderDesc.roundCuboid(halfWidth - round, halfHeight - round, halfLength - round, round)
      .setDensity(120)
      .setFriction(0.3)
      .setRestitution(0.12);

    this.physics.world.createCollider(colDesc, this.body);
    this.heading = heading;
    this.yawRate = 0;
    this.syncRotationToBody();
    this.settle(x, z);
  }

  /** Drops the car onto the surface with no residual motion or interpolation streak. */
  private settle(x: number, z: number): void {
    this.prevX = x;
    this.prevZ = z;
    this.prevHeading = this.heading;
    this.ride.snap(this.roadGrid.surfaceHeight(x, z));
    this.prevRide = this.ride.value;
    for (const spring of [this.slopePitch, this.slopeRoll, this.bodyPitch, this.bodyRoll]) spring.snap(0);
    this.steerAngle = 0;
    this.longAccel = 0;
    this.commandedX = 0;
    this.commandedZ = 0;
    this.waterTime = 0;
    this.renderAlpha = 1;
  }

  private disposeCurrentMesh(): void {
    const disposedMaterials = new Set<THREE.Material>();
    const disposedGeometries = new Set<THREE.BufferGeometry>();
    this.mesh.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.userData.fromGlb) return;
      if (!disposedGeometries.has(object.geometry)) {
        disposedGeometries.add(object.geometry);
        object.geometry.dispose();
      }
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      for (const mat of mats) {
        if (!disposedMaterials.has(mat)) {
          disposedMaterials.add(mat);
          disposeMaterialAndTextures(mat);
        }
      }
    });
    while (this.mesh.children.length > 0) {
      this.mesh.remove(this.mesh.children[0]);
    }
  }

  private appearanceGen = 0;

  setAppearance(
    spec: VehicleSpec,
    color: string,
    livery: LiveryId,
    finish: PaintFinish,
    wheelFinish: WheelFinish,
    graphicsQuality: GraphicsQuality = this.graphicsQuality,
  ): void {
    const gen = ++this.appearanceGen;
    const t = this.body.translation();
    this.physics.world.removeRigidBody(this.body);

    this.spec = spec;
    this.color = color;
    this.livery = livery;
    this.finish = finish;
    this.wheelFinish = wheelFinish;
    this.graphicsQuality = graphicsQuality;

    this.flight = spec.kind === 'jet' ? new FlightModel(spec.maxSpeedKmh / 3.6, spec.accel) : null;
    this.jet = null;
    this.contact = null;
    this.createBody(t.x, t.z, this.heading);
    this.physics.syncNearbyBuildings(t.x, t.z, true);
    if (glbVehicles.isReady(spec.id)) {
      this.mountModel();
      return;
    }

    // Built-in shape, for vehicles without a model or while an imported one loads
    this.disposeCurrentMesh();
    const built = createVehicleMesh(
      spec,
      color,
      true,
      livery,
      finish,
      wheelFinish,
      graphicsQuality,
    );
    for (const child of [...built.group.children]) {
      this.mesh.add(child);
    }
    this.headlights = built.headlights;
    this.wheels = built.wheels;
    this.sprung = null;
    this.brakeLights = null;
    this.steeringWheel = null;
    this.gauge?.dispose();
    this.gauge = null;
    for (const { material } of this.cabinMaterials) material.emissive.setRGB(0, 0, 0);
    this.cabinMaterials = [];
    this.frontWheels = [];
    this.wheelRadius = spec.kind === 'suv' ? 0.4 : spec.kind === 'ambulance' ? 0.48 : 0.35;
    this.popupHeadlights = built.popupHeadlights;
    this.popupProgress = this.popupTarget;
    this.applyPopupAngle();
    this.applyHeadlightState();

    void glbVehicles.load(spec).then((ready) => {
      if (ready && gen === this.appearanceGen) this.mountModel();
    });
  }

  private mountModel(): void {
    const { spec } = this;
    const inst = glbVehicles.buildInstance(spec, this.color, this.finish, this.wheelFinish, this.graphicsQuality);
    // Mark cloned GLTF meshes so cached source geometry isn't disposed on paint change
    inst.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.userData.fromGlb = true;
    });

    this.disposeCurrentMesh();
    this.gauge?.dispose();
    this.gauge = null;
    this.contact = vehicleContactShadow(spec.kind === 'jet' ? 7 : spec.halfWidth * 2.55, spec.halfLength * 2.38);
    this.mesh.add(this.contact);
    this.mesh.add(inst.group);

    const beam = new THREE.SpotLight(0xfff1d6, 0, 80, Math.PI / 5.2, 0.85, 1.15);
    beam.position.set(0, 1.9, -spec.halfLength - 0.1); // above the real lamps so the road surface actually catches light
    const beamTarget = new THREE.Object3D();
    beamTarget.position.set(0, 0.1, -spec.halfLength - 18);
    this.mesh.add(beam, beamTarget);
    beam.target = beamTarget;

    this.headlights = [beam];
    this.wheels = inst.wheels;
    this.frontWheels = inst.frontWheels;
    this.wheelRadius = inst.wheelRadius;
    this.sprung = inst.body;
    this.jet = this.flight ? new JetRig(inst.body) : null;
    this.brakeLights = spec.brakeLamps ? buildBrakeLights(inst.body, spec.brakeLamps) : null;
    if (this.brakeLights) inst.body.add(this.brakeLights.group);
    this.steeringWheel = inst.steeringWheel;
    this.cabinMaterials = inst.cabinMaterials;
    this.cabinGlow = 0;
    if (spec.cockpit && inst.steeringWheel) {
      this.gauge = new CockpitGauge(spec.cockpit.gauge, spec.maxSpeedKmh);
      this.gauge.mesh.visible = false;
      inst.body.add(this.gauge.mesh);
    }
    this.popupHeadlights = [];
    this.applyHeadlightState();
  }

  setSpecAndColor(spec: VehicleSpec, color: string): void {
    this.setAppearance(
      spec,
      color,
      this.livery,
      this.finish,
      this.wheelFinish,
      this.graphicsQuality,
    );
  }

  getHoodMount(): CameraMount {
    const { spec } = this;
    if (this.jet) {
      return {
        cockpit: { body: this.jet.body, eye: [0, 3.02, -3.08], tilt: 0.02, fov: 70 },
        nose: { body: this.jet.body, eye: [0, 2.05, -8.9], tilt: 0.02, fov: 66 },
      };
    }
    return {
      hoodHeight: spec.hoodMount?.hoodHeight ?? Math.max(0.92, spec.height * 0.72),
      hoodForward: spec.hoodMount?.hoodForward ?? spec.halfLength * 0.45,
      cockpit: this.gauge && this.sprung && spec.cockpit
        ? { body: this.sprung, eye: spec.cockpit.eye, tilt: spec.cockpit.tilt, fov: spec.cockpit.fov ?? 66 }
        : null,
    };
  }

  /** Lights the cabin and runs the instruments while the camera sits in the driver's seat. */
  setCockpitView(active: boolean, now: number): void {
    this.jet?.setSeated(active);
    const glow = active && this.gauge ? (this.nightActive ? 0.07 : 0.3) : 0;
    if (glow !== this.cabinGlow) {
      this.cabinGlow = glow;
      for (const { material, tint } of this.cabinMaterials) material.emissive.copy(tint).multiplyScalar(glow);
    }
    if (!this.gauge) return;
    this.gauge.mesh.visible = active;
    if (active) this.gauge.update(this.speedMps, now);
  }

  /** Poses the car at the origin of the showroom, rolling its wheels by `distance` metres. */
  poseForShow(distance: number, time: number): void {
    this.mesh.position.set(0, Math.sin(time * 9) * 0.0025 * Math.min(1, distance * 20), 0);
    this.mesh.rotation.set(0, 0, 0);
    this.sprung?.position.set(0, 0, 0);
    this.sprung?.rotation.set(0, 0, 0);
    this.jet?.show(true, 0.35, time);
    if (this.contact) this.contact.visible = true;
    for (const w of this.wheels) w.rotation.x -= distance / this.wheelRadius;
    for (const w of this.frontWheels) w.rotation.y = 0;
  }

  resetAt(x: number, z: number, heading = 0): void {
    this.heading = heading;
    this.speedMps = 0;
    this.yawRate = 0;
    this.flight?.reset();
    this.body.collider(0).setEnabled(true);
    this.prevPitch = this.prevBank = 0;
    this.body.setTranslation({ x, y: this.spec.height * 0.45 + 0.22, z }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.syncRotationToBody();
    this.physics.syncNearbyBuildings(x, z, true);
    this.settle(x, z);
    this.syncMesh();
  }

  private applyHeadlightState(): void {
    for (const light of this.headlights) {
      light.intensity = this.nightActive ? BEAM_POWER : 0;
      light.visible = this.nightActive;
    }
  }

  private applyPopupAngle(): void {
    const angle = this.popupProgress * 0.52;
    for (const pod of this.popupHeadlights) {
      pod.rotation.x = angle;
    }
  }

  setNightMode(isNight: boolean): void {
    this.nightActive = isNight;
    this.popupTarget = isNight ? 1 : 0;
    this.applyHeadlightState();
    this.brakeLights?.set(false, isNight, false, 1);
  }

  private syncRotationToBody(): void {
    const half = this.heading * 0.5;
    this.body.setRotation(
      { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) },
      true,
    );
  }

  getPosition(): { x: number; y: number; z: number } {
    const t = this.body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  getSpeedKmh(): number {
    return Math.abs(this.speedMps) * 3.6;
  }

  /** Metres per second, negative while backing. */
  getForwardSpeed(): number {
    const v = this.body.linvel();
    return -v.x * Math.sin(this.heading) - v.z * Math.cos(this.heading);
  }

  /** Pose used for drawing: blended between the last two physics steps. */
  getRenderPose(): { x: number; z: number; heading: number; height: number } {
    const t = this.body.translation();
    const a = this.renderAlpha;
    return {
      x: this.prevX + (t.x - this.prevX) * a,
      z: this.prevZ + (t.z - this.prevZ) * a,
      heading: this.prevHeading + angleDelta(this.prevHeading, this.heading) * a,
      height: this.prevRide + (this.ride.value - this.prevRide) * a,
    };
  }

  getVelocity(): { x: number; z: number } {
    const v = this.body.linvel();
    return { x: v.x, z: v.z };
  }

  /** Applies tyre, engine and brake forces for one physics step. Call before the world steps. */
  updateControl(input: VehicleInput, dt: number, sensitivity: number): void {
    if (this.flight) {
      this.fly(this.flight, input, dt);
      return;
    }
    const pos = this.body.translation();
    this.physics.syncNearbyBuildings(pos.x, pos.z);
    this.readBodyRotation();
    this.prevX = pos.x;
    this.prevZ = pos.z;
    this.prevHeading = this.heading;
    this.prevRide = this.ride.value;
    this.isOffRoad = !this.roadGrid.isOnRoad(pos.x, pos.z);
    const inWater = this.isOffRoad && Boolean(this.water?.contains(pos.x, pos.z)) &&
      this.roadGrid.surfaceHeight(pos.x, pos.z) === 0;
    this.waterTime = inWater ? this.waterTime + dt : 0;

    const { spec } = this;
    const vel = this.body.linvel();
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const forward = -vel.x * sin - vel.z * cos;
    const lateral = vel.x * cos - vel.z * sin;
    const speed = Math.abs(forward);

    const surfaceGrip = inWater ? 0.3 : this.isOffRoad ? (this.wetRoad ? 0.48 : 0.64) : this.wetRoad ? 0.74 : 1;
    const tyreAccel = spec.grip * surfaceGrip * GRAVITY;

    // Engine: constant force at launch, then constant power. Drag is chosen so thrust equals drag at top speed.
    const topSpeed = spec.maxSpeedKmh / 3.6;
    const powerSpeed = topSpeed * 0.3;
    const rolling = 0.16;
    const drag = Math.max(0.0002, (spec.accel * powerSpeed / topSpeed - rolling) / topSpeed ** 2);
    const throttle = THREE.MathUtils.clamp(input.throttle, -1, 1);
    const REVERSE_TOP = 8.3;

    let drive = 0;
    let braking = 0;
    if (throttle > 0.05) {
      if (forward < -0.4) braking = spec.brake * throttle;
      else drive = throttle * Math.min(spec.accel, spec.accel * powerSpeed / Math.max(speed, 0.1));
    } else if (throttle < -0.05) {
      if (forward > 0.4) braking = spec.brake * -throttle;
      else if (forward > -REVERSE_TOP) drive = throttle * Math.min(3.6, spec.accel);
    } else {
      braking = 0.75; // engine braking while coasting
    }
    if (input.brake) {
      drive = 0;
      braking = Math.max(braking, spec.brake * 0.92); // locks the rear axle, so the tail can step out
    }
    if (inWater) drive *= 0.15;
    drive *= this.enginePower;
    const slowing = input.brake || (throttle < -0.05 && forward > 0.4) || (throttle > 0.05 && forward < -0.4);
    this.brakeLights?.set(slowing, this.nightActive, throttle < -0.05 && !slowing, dt);
    drive = THREE.MathUtils.clamp(drive, -tyreAccel, tyreAccel);
    braking = Math.min(braking, tyreAccel * BRAKE_BITE);

    let resistance = rolling + drag * speed * speed + braking;
    if (inWater) resistance += 3 + speed * 1.8;
    else if (this.isOffRoad) resistance += 0.9 + speed * 0.075;

    let newForward = forward + drive * dt;
    newForward = moveToward(newForward, 0, resistance * dt);
    this.longAccel = (newForward - forward) / dt;

    // Steering: the wheel angle narrows with speed so full lock never asks for more than the tyres can give.
    const wheelbase = spec.halfLength * 1.24;
    const eager = steeringBoost(speed);
    const gripAngle = Math.atan((wheelbase * tyreAccel * eager * 1.08) / Math.max(speed * speed, 1));
    const lock = Math.min(spec.maxSteer, gripAngle);
    const steerTarget = THREE.MathUtils.clamp(input.steer, -1, 1) * lock;
    const returning = Math.abs(steerTarget) < Math.abs(this.steerAngle);
    this.steerAngle = moveToward(this.steerAngle, steerTarget, (returning ? 3.6 : 2.1) * sensitivity * dt);
    if (Math.abs(this.steerAngle) > lock) this.steerAngle = Math.sign(this.steerAngle) * lock;

    let yawTarget = (newForward * Math.tan(this.steerAngle)) / wheelbase;
    if (speed > 1) {
      const yawLimit = (tyreAccel * eager) / speed;
      yawTarget = THREE.MathUtils.clamp(yawTarget, -yawLimit, yawLimit);
    }
    if (input.brake && speed > 4) yawTarget *= 1.75; // rear steps out for handbrake turns
    this.yawRate = moveToward(this.yawRate, yawTarget, (this.isOffRoad ? 7 : 11) * dt);

    // Sideways tyre force shares the friction circle with braking and drive.
    const used = Math.min(0.94, Math.max(Math.abs(drive), braking) / Math.max(tyreAccel, 0.1));
    let sideGrip = tyreAccel * Math.sqrt(1 - used * used * 0.85) * 1.15 * eager;
    if (input.brake) sideGrip *= 0.42;
    const newLateral = moveToward(lateral, 0, sideGrip * dt);

    this.commandedX = -sin * newForward + cos * newLateral;
    this.commandedZ = -cos * newForward - sin * newLateral;
    this.body.setLinvel({ x: this.commandedX, y: 0, z: this.commandedZ }, true);
    this.body.setAngvel({ x: 0, y: this.yawRate, z: 0 }, true);
    this.speedMps = newForward;

    this.updateSuspension(pos.x, pos.z, sin, cos, wheelbase, inWater, dt);

    const spin = (input.brake && speed > 1 ? 0.25 : 1) * newForward * dt / this.wheelRadius;
    for (const w of this.wheels) w.rotation.x -= spin;
    for (const w of this.frontWheels) w.rotation.y = this.steerAngle;
    if (this.steeringWheel) this.steeringWheel.rotation.z = this.steerAngle * 5.5;

    // Smoothly animate pop-up headlights
    if (this.popupHeadlights.length > 0 && this.popupProgress !== this.popupTarget) {
      this.popupProgress = moveToward(this.popupProgress, this.popupTarget, dt * 3.8);
      this.applyPopupAngle();
    }
  }

  /** One step of an aircraft: the same solid body as a car, carried at the height the wings hold it. */
  private fly(flight: FlightModel, input: VehicleInput, dt: number): void {
    const pos = this.body.translation();
    // High above the roofs there is nothing to run into
    if (flight.altitude < 90) this.physics.syncNearbyBuildings(pos.x, pos.z);
    this.readBodyRotation();
    this.prevX = pos.x;
    this.prevZ = pos.z;
    this.prevHeading = this.heading;
    this.prevRide = this.ride.value;
    this.prevPitch = flight.pitch;
    this.prevBank = flight.bank;

    const paved = this.runway !== null && onRunway(this.runway, pos.x, pos.z);
    const surface = paved ? 0.045 : this.roadGrid.surfaceHeight(pos.x, pos.z);
    this.isOffRoad = flight.onGround && !paved && surface === 0;
    if (flight.onGround && !paved && surface === 0 && this.water?.contains(pos.x, pos.z)) flight.crash();

    // The wreck passes nothing on to the physics any more; it only has to come down on whatever is below
    if (flight.wrecked) this.body.collider(0).setEnabled(false);
    let roof: number | undefined;
    if (flight.wrecked || (!flight.onGround && flight.altitude < 150)) {
      const top = flight.altitude + 1.5;
      const { rapier, world } = this.physics;
      const below = world.castRay(new rapier.Ray({ x: pos.x, y: top, z: pos.z }, { x: 0, y: -1, z: 0 }), top + 1, true, undefined, undefined, undefined, this.body);
      roof = below ? Math.max(0, top - below.timeOfImpact) : 0;
      // The solver only pushes sideways, so coming down through a roof has to be caught here
      if (roof > 0.5 && flight.altitude < roof) flight.crash();
    }
    this.speedMps = flight.step({ throttle: input.throttle, steer: input.steer, brake: input.brake, pitch: input.pitch ?? 0 },
      dt, this.speedMps, { x: pos.x, z: pos.z, heading: this.heading, smooth: paved || surface > 0, roof }, this.enginePower);
    this.yawRate = flight.yawRate;
    this.ride.snap((flight.onGround ? THREE.MathUtils.lerp(this.ride.value, surface, 0.25) : surface) + flight.altitude);

    const along = this.speedMps * Math.cos(flight.pitch);
    this.commandedX = -Math.sin(this.heading) * along;
    this.commandedZ = -Math.cos(this.heading) * along;
    this.body.setTranslation({ x: pos.x, y: this.spec.height * 0.45 + 0.22 + flight.altitude, z: pos.z }, true);
    this.body.setLinvel({ x: this.commandedX, y: 0, z: this.commandedZ }, true);
    this.body.setAngvel({ x: 0, y: this.yawRate, z: 0 }, true);
    this.flightTime += dt;
  }

  private updateSuspension(
    x: number, z: number, sin: number, cos: number, wheelbase: number, inWater: boolean, dt: number,
  ): void {
    const axle = wheelbase * 0.5;
    const track = this.spec.halfWidth * 0.82;
    const heightAt = (side: number, along: number) => this.roadGrid.surfaceHeight(
      x + cos * side * track - sin * along * axle,
      z - sin * side * track - cos * along * axle,
    );
    const frontLeft = heightAt(-1, 1);
    const frontRight = heightAt(1, 1);
    const rearLeft = heightAt(-1, -1);
    const rearRight = heightAt(1, -1);
    const height = inWater ? -Math.min(1.5, 0.45 + this.waterTime * 0.8) : (frontLeft + frontRight + rearLeft + rearRight) / 4;
    this.ride.update(height, dt);
    this.slopePitch.update((frontLeft + frontRight - rearLeft - rearRight) / (2 * wheelbase) - (inWater ? 0.12 : 0), dt);
    this.slopeRoll.update((frontRight + rearRight - frontLeft - rearLeft) / (4 * track), dt);
    this.bodyPitch.update(THREE.MathUtils.clamp(this.longAccel * 0.0032, -0.036, 0.03), dt);
    this.bodyRoll.update(THREE.MathUtils.clamp(-this.speedMps * this.yawRate * 0.0048, -0.055, 0.055), dt);
  }

  /** Reads the collision result after the world steps. Returns the sudden speed change in m/s (0 = no crash). */
  resolveStep(): number {
    const vel = this.body.linvel();
    this.readBodyRotation();
    this.yawRate = THREE.MathUtils.clamp(this.body.angvel().y, -5, 5);
    this.speedMps = -vel.x * Math.sin(this.heading) - vel.z * Math.cos(this.heading);
    this.blowX = vel.x - this.commandedX;
    this.blowZ = vel.z - this.commandedZ;
    const blow = Math.hypot(this.blowX, this.blowZ);
    if (!this.flight) return blow;
    const before = Math.hypot(this.commandedX, this.commandedZ);
    this.speedMps = THREE.MathUtils.clamp(this.speedMps, 0, before) / Math.cos(this.flight.pitch);
    if (this.flight.wrecked || blow < (this.flight.onGround ? 6 : 2)) return Math.min(blow, before);
    // At flying speed the solver would fling it out of the wall; it breaks up where it struck instead
    this.flight.crash();
    this.speedMps = 0;
    this.body.setTranslation({ x: this.prevX, y: this.body.translation().y, z: this.prevZ }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    return Math.min(blow, before);
  }

  /** The latest blow in world terms: where it landed, the way it pushed, and how heavy this vehicle is (tonnes). */
  worldBlow({ x, z }: ImpactSpot): { x: number; z: number; dirX: number; dirZ: number } {
    const here = this.body.translation();
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const force = Math.hypot(this.blowX, this.blowZ) || 1;
    return { x: here.x + x * cos + z * sin, z: here.z - x * sin + z * cos, dirX: -this.blowX / force, dirZ: -this.blowZ / force };
  }

  get mass(): number {
    return this.spec.halfLength > 4.5 ? 11 : this.spec.halfLength > 2.7 ? 2.8 : 1.9;
  }

  /** Loses speed breaking through something; `resolveStep` sees it as a blow like any other. */
  slowBy(speed: number): void {
    const vel = this.body.linvel();
    const now = Math.hypot(vel.x, vel.z) || 1;
    const keep = Math.max(0, 1 - speed / now);
    this.body.setLinvel({ x: vel.x * keep, y: vel.y, z: vel.z * keep }, true);
  }

  /** What was struck gave way, so part of the speed lost against it is kept after all. */
  carryOn(dirX: number, dirZ: number, speed: number): void {
    const vel = this.body.linvel();
    this.body.setLinvel({ x: vel.x + dirX * speed, y: 0, z: vel.z + dirZ * speed }, true);
    this.speedMps = -(vel.x + dirX * speed) * Math.sin(this.heading) - (vel.z + dirZ * speed) * Math.cos(this.heading);
  }

  /** Where the blow of the latest physics step landed on the bodywork. */
  impactSpot(): ImpactSpot {
    const { halfWidth, halfLength } = this.spec;
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const force = Math.hypot(this.blowX, this.blowZ) || 1;
    const inX = (this.blowX * cos - this.blowZ * sin) / force;
    const inZ = (this.blowX * sin + this.blowZ * cos) / force;
    // Without a known contact: the side the push came from
    const reach = Math.min(halfWidth / Math.max(Math.abs(inX), 1e-3), halfLength / Math.max(Math.abs(inZ), 1e-3));
    let x = -inX * reach;
    let z = -inZ * reach;
    const here = this.body.translation();
    let count = 0;
    let [sumX, sumZ] = [0, 0];
    const own = this.body.collider(0);
    this.physics.world.contactPairsWith(own, (other) => this.physics.world.contactPair(own, other, (manifold) => {
      for (let i = 0; i < manifold.numSolverContacts(); i++) {
        const point = manifold.solverContactPoint(i);
        const [dx, dz] = [point.x - here.x, point.z - here.z];
        sumX += dx * cos - dz * sin;
        sumZ += dx * sin + dz * cos;
        count++;
      }
    }));
    if (count) {
      x = THREE.MathUtils.clamp(sumX / count, -halfWidth, halfWidth);
      z = THREE.MathUtils.clamp(sumZ / count, -halfLength, halfLength);
    }
    return { x, z, inX, inZ };
  }

  /** Geometry of the panels, glass and cabin, all in the car's own metres. */
  bodywork(): THREE.BufferGeometry[] {
    const found: THREE.BufferGeometry[] = [];
    for (const child of this.sprung?.children ?? []) if (child instanceof THREE.Mesh && child !== this.gauge?.mesh) found.push(child.geometry);
    return found;
  }

  bodyMaterials(): THREE.MeshStandardMaterial[] {
    const found = new Set<THREE.MeshStandardMaterial>();
    this.mesh.traverse((object) => {
      if (object instanceof THREE.Mesh && object.userData.fromGlb && object.material instanceof THREE.Material && 'color' in object.material) found.add(object.material as THREE.MeshStandardMaterial);
    });
    return [...found];
  }

  /** Knocks the front wheel nearest to a blow out of line. */
  bendWheel(x: number, z: number, angle: number): void {
    if (z > 0) return;
    for (const wheel of this.frontWheels) if (wheel.position.x * x > 0) wheel.rotation.z = THREE.MathUtils.clamp(wheel.rotation.z + Math.sign(x) * angle, -0.3, 0.3);
  }

  straightenWheels(): void {
    for (const wheel of this.frontWheels) wheel.rotation.z = 0;
  }

  private readBodyRotation(): void {
    const q = this.body.rotation();
    this.heading = 2 * Math.atan2(q.y, q.w);
  }

  syncMesh(alpha = 1): void {
    this.renderAlpha = alpha;
    const pose = this.getRenderPose();
    this.mesh.position.set(pose.x, pose.height, pose.z);
    if (this.flight) {
      const { flight } = this;
      const pitch = this.prevPitch + (flight.pitch - this.prevPitch) * alpha;
      const bank = this.prevBank + (flight.bank - this.prevBank) * alpha;
      this.mesh.rotation.set(0, pose.heading, 0);
      if (this.sprung) {
        // Turns about its middle in the air, and about its wheels on the runway
        const pivot = Math.min(1, flight.altitude / 4) * 2;
        this.sprung.rotation.set(pitch, 0, bank);
        this.sprung.position.set(0, pivot, 0).sub(pivotShift.set(0, pivot, 0).applyEuler(this.sprung.rotation));
      }
      this.jet?.show(flight.gearDown, flight.lever, this.flightTime);
      if (this.contact) this.contact.visible = flight.altitude < 1.5;
      if (this.nightActive && this.headlights.length && flight.altitude < 40) this.dimBeamAtWalls(pose);
      return;
    }
    this.mesh.rotation.set(this.slopePitch.value, pose.heading, this.slopeRoll.value, 'YXZ');
    this.sprung?.rotation.set(this.bodyPitch.value, 0, this.bodyRoll.value);
    if (this.nightActive && this.headlights.length) this.dimBeamAtWalls(pose);
  }

  /** The beam is set to reach far down the road; a wall right in front of the lamps would turn into a white flare. */
  private dimBeamAtWalls(pose: { x: number; z: number; heading: number }): void {
    const { rapier, world } = this.physics;
    const [dx, dz] = [-Math.sin(pose.heading), -Math.cos(pose.heading)];
    const front = this.spec.halfLength;
    const hit = world.castRay(new rapier.Ray({ x: pose.x + dx * front, y: 1, z: pose.z + dz * front }, { x: dx, y: 0, z: dz }),
      BEAM_FULL_AT, true, undefined, undefined, undefined, this.body);
    const wanted = BEAM_POWER * Math.max(0.06, Math.min(1, (hit?.timeOfImpact ?? BEAM_FULL_AT) / BEAM_FULL_AT));
    for (const light of this.headlights) light.intensity += (wanted - light.intensity) * 0.2;
  }
}
