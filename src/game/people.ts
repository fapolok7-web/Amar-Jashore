import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface PersonLook {
  shirt: THREE.ColorRepresentation;
  pants: THREE.ColorRepresentation;
  skin: THREE.ColorRepresentation;
  /** 0 = bare head with hair, 1 = helmet or cap in the shirt colour. */
  helmet?: boolean;
  /** Lungi or saree: a long wrapped skirt over the legs. */
  wrap?: boolean;
  /** Wide straw hat of a field worker. */
  hat?: boolean;
}

const ZONE = { skin: 0, shirt: 1, pants: 2, hair: 3, shoe: 4, helmet: 5, wrap: 6 } as const;

/** One body part. `swing` is the stride direction (-1/1, 0 = still) and `pivot` the joint height. */
function part(geometry: THREE.BufferGeometry, zone: number, swing = 0, pivot = 0): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const count = flat.getAttribute('position').count;
  const rig = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) rig.set([zone, swing, pivot], i * 3);
  flat.setAttribute('rig', new THREE.BufferAttribute(rig, 3));
  return flat;
}

function personGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Chest to hip outline, flattened front to back
  const torso = new THREE.LatheGeometry([
    [0.001, 0.9], [0.15, 0.9], [0.158, 1.0], [0.145, 1.12], [0.185, 1.3], [0.195, 1.4], [0.13, 1.47], [0.06, 1.5], [0.001, 1.5],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 10).scale(1, 1, 0.62);
  parts.push(part(torso, ZONE.shirt));
  parts.push(part(new THREE.CylinderGeometry(0.052, 0.06, 0.1, 7).translate(0, 1.52, 0), ZONE.skin));
  parts.push(part(new THREE.SphereGeometry(0.105, 10, 8).scale(0.92, 1.16, 1).translate(0, 1.65, -0.01), ZONE.skin));
  parts.push(part(new THREE.SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, 1.55).scale(0.95, 1.1, 1.02).translate(0, 1.67, 0.012), ZONE.hair));
  parts.push(part(new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, 1.6).translate(0, 1.67, 0), ZONE.helmet));
  parts.push(part(new THREE.CylinderGeometry(0.15, 0.21, 0.82, 10, 1, true).scale(1, 1, 0.72).translate(0, 0.52, 0), ZONE.wrap));
  for (const side of [-1, 1]) {
    const hip = 0.93;
    parts.push(part(new THREE.CylinderGeometry(0.083, 0.06, 0.46, 7).translate(side * 0.082, 0.7, 0), ZONE.pants, side, hip));
    parts.push(part(new THREE.CylinderGeometry(0.06, 0.045, 0.42, 7).translate(side * 0.082, 0.27, 0.005), ZONE.pants, side, hip));
    parts.push(part(new THREE.BoxGeometry(0.085, 0.07, 0.23).translate(side * 0.082, 0.035, -0.045), ZONE.shoe, side, hip));
    const shoulder = 1.41;
    const lean = side * 0.07;
    parts.push(part(new THREE.CapsuleGeometry(0.047, 0.22, 2, 7).rotateZ(lean).translate(side * 0.213, 1.27, 0), ZONE.shirt, -side, shoulder));
    parts.push(part(new THREE.CapsuleGeometry(0.036, 0.23, 2, 6).rotateZ(lean).translate(side * 0.232, 1.02, -0.015), ZONE.skin, -side, shoulder));
    parts.push(part(new THREE.SphereGeometry(0.043, 6, 5).scale(0.7, 1.2, 1).translate(side * 0.243, 0.84, -0.02), ZONE.skin, -side, shoulder));
  }
  return mergeGeometries(parts)!;
}

const lying = new THREE.Quaternion();
const sideways = new THREE.Vector3(1, 0, 0);
const sight = new THREE.Frustum();
const sightMatrix = new THREE.Matrix4();
const figure = new THREE.Sphere(new THREE.Vector3(), 4); // generous, since the camera still moves this frame

/** Tells every crowd where the camera looks. */
export function setCrowdView(camera: THREE.Camera): void {
  sight.setFromProjectionMatrix(sightMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

function inView(x: number, y: number, z: number): boolean {
  figure.center.set(x, y + 1, z);
  return sight.intersectsSphere(figure);
}

/** Draws a whole crowd in a single call; walking is animated on the GPU. People face -Z at yaw 0. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private readonly gait: THREE.InstancedBufferAttribute;
  private readonly stoop: THREE.InstancedBufferAttribute;
  private readonly shirt: THREE.InstancedBufferAttribute;
  private readonly pants: THREE.InstancedBufferAttribute;
  private readonly skin: THREE.InstancedBufferAttribute;
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private count = 0;
  /** Everyone by id. The drawn buffers hold a packed copy of those worth drawing. */
  private readonly poses: Float32Array;
  private readonly looks: Float32Array;
  /** Where in the drawn buffers each figure's clothes currently are, so they are only sent again when that changes. */
  private readonly drawn: Int32Array;

  constructor(private readonly capacity: number) {
    const geometry = personGeometry();
    const attribute = (name: string, size: number) => {
      const buffer = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      geometry.setAttribute(name, buffer);
      return buffer;
    };
    this.poses = new Float32Array(capacity * 19);
    this.looks = new Float32Array(capacity * 11);
    this.drawn = new Int32Array(capacity).fill(-1);
    this.gait = attribute('gait', 4); // phase, stride, helmet, wrap
    this.stoop = attribute('stoop', 1); // forward bend at the hips, radians; negative only raises the arms that far
    this.shirt = attribute('shirtColor', 3);
    this.pants = attribute('pantsColor', 3);
    this.skin = attribute('skinColor', 3);
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `
        #include <common>
        attribute vec3 rig;
        attribute vec4 gait;
        attribute float stoop;
        attribute vec3 shirtColor;
        attribute vec3 pantsColor;
        attribute vec3 skinColor;
        varying vec3 vCloth;
      `).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float zone = rig.x;
        vCloth = zone < 0.5 ? skinColor : zone < 1.5 ? shirtColor : zone < 2.5 ? pantsColor
          : zone < 3.5 ? vec3(0.018, 0.014, 0.012) : zone < 4.5 ? vec3(0.045, 0.032, 0.025)
          : zone < 5.5 ? (gait.z > 1.5 ? vec3(0.56, 0.4, 0.17) : shirtColor * 0.72) : pantsColor * 1.05;
        // Hidden options collapse to a point inside the body
        if (zone > 4.5 && zone < 5.5 && gait.z < 0.5) transformed = vec3(0.0, 1.6, 0.0);
        if (zone > 4.5 && zone < 5.5 && gait.z > 1.5) {
          float brim = length(transformed.xz) / 0.135;
          transformed.xz *= 2.1;
          transformed.y = 1.93 - brim * 0.17;
        }
        if (zone > 5.5 && gait.w < 0.5) transformed = vec3(0.0, 1.0, 0.0);
        float stride = gait.y * (gait.w > 0.5 && rig.z < 1.0 ? 0.5 : 1.0);
        bool arm = rig.z > 1.2;
        if (!arm && stoop > 0.4) stride *= 0.25;
        float angle = sin(gait.x) * stride * rig.y + (arm ? abs(stoop) : 0.0);
        float c = cos(angle);
        float s = sin(angle);
        float lever = transformed.y - rig.z;
        if (abs(rig.y) > 0.5) transformed.yz = vec2(rig.z + lever * c - transformed.z * s, lever * s + transformed.z * c);
        if (stoop > 0.0 && (arm || (abs(rig.y) < 0.5 && transformed.y > 0.93))) {
          float bend = stoop * (1.0 + 0.05 * sin(gait.x * 0.5));
          float up = transformed.y - 0.93;
          float cb = cos(bend);
          float sb = sin(bend);
          transformed.yz = vec2(0.93 + up * cb + transformed.z * sb, transformed.z * cb - up * sb);
        }
        transformed.y += abs(cos(gait.x)) * gait.y * 0.05;
      `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCloth;');
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.name = 'Crowd';
    this.mesh.frustumCulled = false; // instances are spread across the map
    this.mesh.count = 1; // an empty pose, so the shader is ready before the first person appears
  }

  add(look: PersonLook): number {
    if (this.count >= this.capacity) throw new Error('Crowd is full');
    const id = this.count++;
    const color = new THREE.Color();
    const at = id * 11;
    color.set(look.shirt).toArray(this.looks, at);
    color.set(look.pants).toArray(this.looks, at + 3);
    color.set(look.skin).toArray(this.looks, at + 6);
    this.looks[at + 9] = look.hat ? 2 : look.helmet ? 1 : 0;
    this.looks[at + 10] = look.wrap ? 1 : 0;
    this.hide(id);
    return id;
  }

  /** `pitch` tips the whole figure forward about its feet: a quarter turn lies face down. */
  place(id: number, x: number, y: number, z: number, yaw: number, phase: number, stride: number, height = 1, stoop = 0, pitch = 0): void {
    this.position.set(x, y, z);
    this.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    if (pitch) this.quaternion.multiply(lying.setFromAxisAngle(sideways, -pitch));
    this.scale.set(1, height, 1);
    const at = id * 19;
    this.matrix.compose(this.position, this.quaternion, this.scale).toArray(this.poses, at);
    this.poses[at + 16] = phase % (Math.PI * 2);
    this.poses[at + 17] = stride;
    this.poses[at + 18] = stoop;
  }

  hide(id: number): void {
    this.poses[id * 19 + 15] = 0; // no pose until placed again
  }

  /** Call once everyone has been placed. A person further than this from (x, z) is under three pixels tall. */
  commit(x: number, z: number, reach = 420): void {
    const { poses, looks, drawn } = this;
    let slot = 0;
    let dressed = false;
    for (let id = 0; id < this.count; id++) {
      const at = id * 19;
      if (poses[at + 15] === 0) continue;
      const px = poses[at + 12];
      const pz = poses[at + 14];
      if ((px - x) ** 2 + (pz - z) ** 2 > reach * reach || !inView(px, poses[at + 13], pz)) continue;
      for (let k = 0; k < 16; k++) this.mesh.instanceMatrix.array[slot * 16 + k] = poses[at + k];
      const look = id * 11;
      this.gait.setXYZW(slot, poses[at + 16], poses[at + 17], looks[look + 9], looks[look + 10]);
      this.stoop.setX(slot, poses[at + 18]);
      if (drawn[slot] !== id) {
        drawn[slot] = id;
        dressed = true;
        for (let k = 0; k < 3; k++) {
          this.shirt.array[slot * 3 + k] = looks[look + k];
          this.pants.array[slot * 3 + k] = looks[look + 3 + k];
          this.skin.array[slot * 3 + k] = looks[look + 6 + k];
        }
      }
      slot++;
    }
    this.mesh.count = slot;
    if (!slot) return;
    this.mesh.instanceMatrix.needsUpdate = this.gait.needsUpdate = this.stoop.needsUpdate = true;
    if (dressed) this.shirt.needsUpdate = this.pants.needsUpdate = this.skin.needsUpdate = true;
  }
}
