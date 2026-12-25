import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vehicleContactShadow } from './vehicle';

export const ARMY_KINDS = ['army_jeep', 'army_truck', 'army_apc'] as const;
export type ArmyKind = (typeof ARMY_KINDS)[number];

export interface ArmyModel {
  /** Panels painted in the woodland pattern. */
  camo: THREE.BufferGeometry;
  /** Tyres, glass, lamps, canvas, crew: coloured per vertex. */
  parts: THREE.BufferGeometry;
}

type Profile = [number, number][];

const TYRE = 0x171819;
const STEEL = 0x2c3029;
const GLASS = 0x1a262c;
const CANVAS = 0x4a5236;
const UNIFORM = 0x46552f;
const SKIN = 0x7a4f36;

/** Collects shapes for one vehicle. Vehicles face -Z with their wheels on y = 0. */
class Workshop {
  private readonly camo: THREE.BufferGeometry[] = [];
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation | null): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.deleteAttribute('uv');
    flat.clearGroups();
    if (color === null) {
      this.camo.push(flat);
      return;
    }
    const tint = new THREE.Color(color);
    const colors = new Float32Array(flat.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(flat);
  }

  box(color: THREE.ColorRepresentation | null, w: number, h: number, d: number, x: number, y: number, z: number, pitch = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z), color);
  }

  pair(color: THREE.ColorRepresentation | null, w: number, h: number, d: number, x: number, y: number, z: number, pitch = 0): void {
    for (const side of [-1, 1]) this.box(color, w, h, d, side * x, y, z, pitch);
  }

  /** A side silhouette given as (z, y) points, extruded across `width` and narrowed linearly from `y0` to `y1`. */
  hull(color: THREE.ColorRepresentation | null, profile: Profile, width: number, y0 = 0, y1 = 1, topShare = 1): void {
    const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
    const bevel = 0.035;
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1,
    }).translate(0, 0, -width / 2 + bevel).rotateY(-Math.PI / 2);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      position.setX(i, position.getX(i) * (1 + (topShare - 1) * THREE.MathUtils.clamp((position.getY(i) - y0) / (y1 - y0), 0, 1)));
    }
    geometry.computeVertexNormals();
    this.add(geometry, color);
  }

  /** A front-view outline given as (x, y) points, extruded along the vehicle. */
  tunnel(color: THREE.ColorRepresentation | null, outline: Profile, length: number, z: number): void {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    this.add(new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }).translate(0, 0, z - length / 2), color);
  }

  wheel(x: number, z: number, radius: number, width: number, hub: number): void {
    const out = Math.sign(x);
    this.add(new THREE.CylinderGeometry(radius, radius, width, 16).rotateZ(Math.PI / 2).translate(x, radius, z), TYRE);
    // Chunky cross-country tread standing proud of the tyre
    for (let i = 0; i < 12; i++) {
      this.add(new THREE.BoxGeometry(width * 0.96, 0.045, radius * 0.2).translate(0, radius, 0)
        .rotateX((i / 12) * Math.PI * 2).translate(x, radius, z), 0x222425);
    }
    this.add(new THREE.CylinderGeometry(radius * 0.56, radius * 0.5, 0.05, 12).rotateZ(-out * Math.PI / 2).translate(x + out * width / 2, radius, z), 0x4b553a);
    this.add(new THREE.CylinderGeometry(hub, hub * 1.2, 0.1, 8).rotateZ(-out * Math.PI / 2).translate(x + out * width / 2, radius, z), STEEL);
  }

  soldier(x: number, y: number, z: number): void {
    this.add(new THREE.CapsuleGeometry(0.17, 0.3, 2, 8).scale(1.15, 1, 0.8).translate(x, y + 0.3, z), UNIFORM);
    this.add(new THREE.SphereGeometry(0.11, 8, 6).translate(x, y + 0.72, z), SKIN);
    this.add(new THREE.SphereGeometry(0.145, 9, 5, 0, Math.PI * 2, 0, 1.6).translate(x, y + 0.75, z), 0x3b4728);
  }

  finish(): ArmyModel {
    return { camo: mergeGeometries(this.camo)!, parts: mergeGeometries(this.parts)! };
  }
}

/** Open-sided 4x4 with a canvas top and the spare wheel on the back. */
function jeep(): ArmyModel {
  const w = new Workshop();
  w.hull(null, [[-1.95, 0.55], [-1.98, 0.98], [-0.72, 1.08], [-0.66, 0.62], [-0.2, 0.62], [-0.14, 1.12], [1.9, 1.12], [1.93, 0.55]], 1.52);
  w.box(STEEL, 1.4, 0.22, 3.6, 0, 0.5, 0);
  // Square wings over the front wheels, flat ones behind
  for (const z of [-1.28, 1.22]) {
    w.pair(null, 0.24, 0.07, 1.06, 0.79, 0.95, z);
    w.pair(null, 0.24, 0.3, 0.07, 0.79, 0.83, z - 0.52);
    w.pair(null, 0.24, 0.3, 0.07, 0.79, 0.83, z + 0.52);
  }
  w.box(STEEL, 1.66, 0.16, 0.14, 0, 0.56, -2.08);
  w.box(0x20241c, 0.72, 0.36, 0.04, 0, 0.8, -1.99);
  for (let i = -3; i <= 3; i++) w.box(0x55603f, 0.03, 0.34, 0.03, i * 0.1, 0.8, -2.015);
  for (const side of [-1, 1]) {
    w.add(new THREE.CylinderGeometry(0.105, 0.105, 0.05, 12).rotateX(Math.PI / 2).translate(side * 0.55, 0.82, -2.01), 0xf6edcf);
    w.box(0xd2571f, 0.1, 0.06, 0.04, side * 0.78, 0.82, -1.83);
    w.box(0xb3261c, 0.1, 0.16, 0.04, side * 0.68, 0.76, 1.95);
    w.box(STEEL, 0.05, 0.66, 0.05, side * 0.72, 1.4, -0.6, 0.16);
    w.box(STEEL, 0.05, 0.72, 0.05, side * 0.72, 1.45, 0.42);
    w.box(STEEL, 0.05, 0.72, 0.05, side * 0.72, 1.45, 1.82);
    w.box(0x15181a, 0.12, 0.16, 0.05, side * 0.93, 1.3, -0.62);
  }
  w.box(STEEL, 1.5, 0.05, 0.05, 0, 1.72, -0.55);
  w.box(GLASS, 1.38, 0.54, 0.03, 0, 1.42, -0.61, 0.16);
  // Canvas: roof, closed rear sides, small back window
  w.tunnel(CANVAS, [[-0.78, 1.72], [-0.74, 1.84], [-0.5, 1.9], [0.5, 1.9], [0.74, 1.84], [0.78, 1.72]], 2.5, 0.66);
  w.pair(CANVAS, 0.03, 0.62, 1.42, 0.765, 1.42, 1.13);
  w.box(CANVAS, 1.52, 0.62, 0.03, 0, 1.42, 1.87);
  w.box(GLASS, 0.62, 0.26, 0.04, 0, 1.5, 1.875);
  w.box(0x2c2c26, 1.3, 0.14, 0.5, 0, 1.0, 0.1);
  w.soldier(0.36, 0.86, 0.12);
  w.soldier(-0.36, 0.86, 0.12);
  w.box(0x111312, 1.36, 0.16, 0.3, 0, 1.05, -0.62);
  for (const x of [-0.78, 0.78]) for (const z of [-1.28, 1.22]) w.wheel(x, z, 0.4, 0.24, 0.07);
  w.add(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 16).rotateX(Math.PI / 2).translate(0, 0.98, 2.04), TYRE);
  w.add(new THREE.CylinderGeometry(0.2, 0.2, 0.24, 10).rotateX(Math.PI / 2).translate(0, 0.98, 2.05), 0x4b553a);
  w.add(new THREE.CylinderGeometry(0.012, 0.018, 1.7, 5).translate(0.68, 2.0, 1.9), 0x1a1c1b);
  w.box(0xd8d4c4, 0.42, 0.13, 0.02, 0, 0.58, -2.16);
  return w.finish();
}

/** Six-wheeled 3-ton carrier with a hooped canvas cover and troops on the rear benches. */
function threeTonTruck(): ArmyModel {
  const w = new Workshop();
  w.pair(STEEL, 0.12, 0.24, 6.3, 0.42, 0.86, 0.05);
  w.hull(null, [[-3.42, 0.82], [-3.46, 1.46], [-2.42, 1.62], [-2.12, 2.36], [-1.06, 2.42], [-1.02, 0.86]], 2.14, 1.5, 2.4, 0.92);
  // Windscreen, doors and side windows
  w.box(GLASS, 1.72, 0.58, 0.03, 0, 2.0, -2.31, 0.38);
  w.box(null, 0.05, 0.6, 0.05, 0, 2.0, -2.33, 0.38);
  w.pair(GLASS, 0.03, 0.44, 0.7, 1.025, 2.04, -1.58);
  w.pair(0x333c26, 0.015, 1.02, 0.02, 1.075, 1.36, -1.14);
  w.pair(0x333c26, 0.015, 1.02, 0.02, 1.075, 1.36, -2.12);
  w.pair(STEEL, 0.03, 0.04, 0.14, 1.085, 1.56, -1.24);
  w.box(0x1d211a, 1.2, 0.5, 0.04, 0, 1.14, -3.48);
  for (let i = -5; i <= 5; i++) w.box(0x515d3b, 0.035, 0.48, 0.04, i * 0.11, 1.14, -3.5);
  w.box(STEEL, 2.24, 0.26, 0.2, 0, 0.78, -3.58);
  for (const side of [-1, 1]) {
    w.add(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12).rotateX(Math.PI / 2).translate(side * 0.84, 1.14, -3.49), 0xf6edcf);
    w.box(null, 0.36, 0.09, 1.24, side * 0.98, 1.24, -2.68);
    w.box(null, 0.36, 0.09, 0.5, side * 0.98, 1.05, -3.2, -0.75);
    w.box(0x15181a, 0.05, 0.36, 0.2, side * 1.28, 1.95, -2.24);
    w.box(STEEL, 0.24, 0.03, 0.03, side * 1.16, 2.1, -2.22);
    w.box(0xb3261c, 0.2, 0.1, 0.05, side * 0.9, 0.86, 3.22);
    w.add(new THREE.CylinderGeometry(0.27, 0.27, 0.9, 12).rotateX(Math.PI / 2).translate(side * 0.86, 0.86, -0.5), 0x3c4630);
  }
  // Drop-side body, then hoops showing through the canvas
  w.box(null, 2.3, 0.12, 4.05, 0, 1.08, 1.15);
  w.pair(null, 0.07, 0.62, 4.05, 1.13, 1.43, 1.15);
  w.box(null, 2.3, 0.62, 0.07, 0, 1.43, -0.86);
  w.box(null, 2.3, 0.5, 0.07, 0, 1.36, 3.17);
  for (let i = 0; i < 6; i++) w.pair(0x333c26, 0.03, 0.6, 0.06, 1.175, 1.43, -0.72 + i * 0.75);
  const arch: Profile = [[-1.13, 1.72], [-1.13, 2.42], [-0.94, 2.74], [-0.5, 2.92], [0.5, 2.92], [0.94, 2.74], [1.13, 2.42], [1.13, 1.72]];
  const shell = [...arch, ...arch.map(([x, y]): [number, number] => [x * 0.95, y - (y > 1.8 ? 0.05 : 0)]).reverse()] as Profile;
  w.tunnel(CANVAS, shell, 4.0, 1.13);
  w.tunnel(CANVAS, arch, 0.05, -0.84);
  for (let i = 0; i < 5; i++) {
    const grown = shell.map(([x, y]): [number, number] => [x * 1.012, y + (y > 2.3 ? 0.018 : 0)]);
    w.tunnel(0x3f472d, grown, 0.07, -0.55 + i * 0.86);
  }
  w.pair(0x2f3527, 0.34, 0.08, 3.7, 0.86, 1.5, 1.2);
  for (const side of [-1, 1]) for (const z of [2.6, 1.9, 1.2]) w.soldier(side * 0.8, 1.52, z);
  for (const side of [-1, 1]) {
    w.wheel(side * 0.98, -2.62, 0.54, 0.32, 0.12);
    w.wheel(side * 0.98, 1.2, 0.54, 0.36, 0.12);
    w.wheel(side * 0.98, 2.4, 0.54, 0.36, 0.12);
    w.box(0x141615, 0.4, 0.42, 0.03, side * 0.98, 0.62, 3.08);
  }
  w.box(0xd8d4c4, 0.5, 0.15, 0.02, 0, 0.78, -3.69);
  w.box(0xd8d4c4, 0.5, 0.15, 0.02, 0, 0.94, 3.21);
  return w.finish();
}

/** Eight-wheeled armoured personnel carrier with a small gun turret, in the manner of the BTR-80. */
function apc(): ArmyModel {
  const w = new Workshop();
  // Boat-shaped lower hull widening upwards, then the inward-sloping upper armour
  w.hull(null, [[-3.62, 1.2], [-3.05, 0.62], [3.1, 0.58], [3.5, 1.2]], 1.9, 0.58, 1.2, 1.27);
  w.hull(null, [[-3.62, 1.2], [-2.5, 1.62], [-1.75, 2.06], [2.55, 2.06], [3.5, 1.2]], 2.42, 1.2, 2.06, 0.74);
  // Splash board, engine louvres, side hatch, handrails
  w.box(null, 2.0, 0.05, 0.62, 0, 1.44, -3.02, 0.36);
  w.pair(STEEL, 0.5, 0.03, 0.9, 0.44, 2.09, 2.0);
  for (let i = 0; i < 5; i++) w.pair(0x1f231c, 0.44, 0.03, 0.06, 0.44, 2.115, 1.64 + i * 0.18);
  for (const side of [-1, 1]) {
    w.add(new THREE.BoxGeometry(0.04, 0.62, 0.62).rotateZ(side * 0.35).translate(side * 1.1, 1.62, 0.32), 0x47532f);
    for (const z of [-0.75, 1.05, 1.62]) {
      w.add(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 8).rotateZ(Math.PI / 2).translate(side * 1.12, 1.62, z), 0x181a18);
    }
    w.add(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 10).rotateX(Math.PI / 2 - 0.4).translate(side * 0.92, 1.42, -3.13), 0xf6edcf);
    w.box(0xb3261c, 0.14, 0.09, 0.05, side * 0.92, 1.34, 3.38, -0.7);
    // Vision blocks for driver and commander, and the round wheel arches
    w.box(GLASS, 0.5, 0.2, 0.05, side * 0.42, 1.84, -2.17, 0.9);
    w.add(new THREE.CylinderGeometry(0.28, 0.3, 0.07, 14).translate(side * 0.44, 2.1, -1.42), 0x47532f);
    w.add(new THREE.CylinderGeometry(0.1, 0.1, 1.5, 8).rotateX(Math.PI / 2).translate(side * 1.02, 1.86, 2.35), STEEL);
    w.box(0x3d4a2b, 0.32, 0.05, 6.1, side * 1.13, 1.2, 0);
    for (const z of [-2.35, -1.05, 0.85, 2.2]) w.wheel(side * 1.06, z, 0.57, 0.34, 0.15);
  }
  // Conical turret and the heavy machine gun
  w.add(new THREE.CylinderGeometry(0.46, 0.68, 0.4, 14).translate(0, 2.26, -0.62), null);
  w.box(STEEL, 0.3, 0.24, 0.3, 0, 2.3, -1.14);
  w.add(new THREE.CylinderGeometry(0.035, 0.045, 1.55, 8).rotateX(Math.PI / 2).translate(0.04, 2.33, -1.95), 0x1a1c1b);
  w.add(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8).rotateX(Math.PI / 2).translate(0.04, 2.33, -2.72), 0x1a1c1b);
  w.add(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6).rotateX(Math.PI / 2).translate(-0.13, 2.3, -1.65), 0x1a1c1b);
  // Commander riding in the open hatch
  w.soldier(0.44, 1.82, -1.42);
  for (let i = 0; i < 3; i++) w.pair(STEEL, 0.07, 0.07, 0.24, 0.42 + i * 0.12, 2.36 - i * 0.07, -0.34, 0.6);
  w.add(new THREE.CylinderGeometry(0.012, 0.02, 2.1, 5).translate(-0.72, 3.05, 0.9), 0x1a1c1b);
  w.box(0xd8d4c4, 0.46, 0.13, 0.02, 0.0, 1.06, -3.52, -0.75);
  return w.finish();
}

const models = new Map<ArmyKind, ArmyModel>();

export function armyModel(kind: ArmyKind): ArmyModel {
  let model = models.get(kind);
  if (!model) models.set(kind, model = kind === 'army_jeep' ? jeep() : kind === 'army_truck' ? threeTonTruck() : apc());
  return model;
}

/** Woodland pattern worked out from the panel's own position, so no texture coordinates are needed. */
export const camoMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.05 });
camoMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPanel;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPanel = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `
      #include <common>
      varying vec3 vPanel;
      float blotch(vec3 p) {
        p += 0.55 * sin(p.yzx * 1.9 + 1.3);
        return sin(p.x * 2.1 + 0.7) * sin(p.y * 2.7 + 1.9) + sin(p.z * 1.7) * sin(p.x * 1.3 + p.y * 2.2);
      }`)
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 paint = vec3(0.075, 0.105, 0.036);
      paint = mix(paint, vec3(0.16, 0.118, 0.06), step(0.28, blotch(vPanel * 1.15)));
      paint = mix(paint, vec3(0.02, 0.026, 0.017), step(0.46, blotch(vPanel.zxy * 1.4 + 4.0)));
      diffuseColor.rgb *= paint * 1.25;`);
};
export const armyPartsMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.08, side: THREE.DoubleSide });

const SHADOW: Record<ArmyKind, [number, number]> = { army_jeep: [2.5, 5.0], army_truck: [3.3, 8.4], army_apc: [3.5, 8.6] };

/** One drivable vehicle: two draw calls plus its contact shadow. */
export function makeArmyVehicle(kind: ArmyKind): THREE.Group {
  const group = new THREE.Group();
  const { camo, parts } = armyModel(kind);
  group.add(vehicleContactShadow(...SHADOW[kind]), new THREE.Mesh(camo, camoMaterial), new THREE.Mesh(parts, armyPartsMaterial));
  return group;
}
