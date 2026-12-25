import * as THREE from 'three';
import type { TimeOfDay } from '../store/save';
import { seeded, type FoliageMaterials, type TreeKind, type TreeModel } from '../world/foliage';

interface Mood {
  zenith: number;
  horizon: number;
  glow: number;
  road: number;
  verge: number;
  sun: number;
  sunPower: number;
  fill: number;
  windows: number;
}

const MOODS: Record<TimeOfDay, Mood> = {
  day: { zenith: 0x3f86bd, horizon: 0xc9e0e6, glow: 0xfff2d2, road: 0x3b4044, verge: 0x5a7a3c, sun: 0xfff1d8, sunPower: 3.0, fill: 1.1, windows: 0 },
  golden: { zenith: 0x2d4470, horizon: 0xf0986a, glow: 0xffd08a, road: 0x35312f, verge: 0x4d5228, sun: 0xffa964, sunPower: 3.2, fill: 0.9, windows: 0.45 },
  night: { zenith: 0x050a16, horizon: 0x17324a, glow: 0x2c6a80, road: 0x15191d, verge: 0x10201a, sun: 0x9fc4ff, sunPower: 0.8, fill: 0.4, windows: 1 },
  rain: { zenith: 0x3d4c58, horizon: 0x93a5ae, glow: 0xb9c8cd, road: 0x23282c, verge: 0x3a4d33, sun: 0xd3e2ee, sunPower: 1.0, fill: 1.3, windows: 0.6 },
};

/** Camera moves the title screen cycles through: around the car (yaw), height above it, distance in car lengths, lens. */
const SHOTS = [
  { yaw: 0.72, height: 1.25, reach: 1.7, fov: 34, drift: 0.05 },
  { yaw: 1.42, height: 0.62, reach: 1.55, fov: 33, drift: -0.045 },
  { yaw: 2.52, height: 1.55, reach: 1.75, fov: 34, drift: 0.05 },
  { yaw: -0.5, height: 0.8, reach: 1.7, fov: 32, drift: -0.05 },
] as const;
const SHOT_TIME = 7.5;
const PERIOD = 96;

/** Four bays by eight floors: slab lines, framed windows and sills, or the same windows lit from inside. */
function windowTexture(lit: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const random = seeded(37);
  c.fillStyle = lit ? '#000000' : '#ddd8cd';
  c.fillRect(0, 0, 256, 512);
  for (let row = 0; row < 8; row++) {
    const top = row * 64;
    if (!lit) {
      c.fillStyle = '#b9b3a6';
      c.fillRect(0, top, 256, 7);
      c.fillStyle = 'rgba(60, 52, 40, 0.16)';
      c.fillRect(0, top + 7, 256, 6);
    }
    for (let column = 0; column < 4; column++) {
      const x = 14 + column * 62;
      const on = random() > 0.45;
      const warm = random() > 0.3;
      if (lit) {
        if (!on) continue;
        c.fillStyle = warm ? '#ffc774' : '#b9dcff';
        c.fillRect(x + 3, top + 19, 36, 30);
        c.fillStyle = 'rgba(0, 0, 0, 0.45)';
        c.fillRect(x + 20, top + 19, 2, 30);
        continue;
      }
      c.fillStyle = '#f0ece2';
      c.fillRect(x, top + 16, 42, 36);
      const glass = c.createLinearGradient(x, top + 19, x + 36, top + 49);
      glass.addColorStop(0, '#7f98a6');
      glass.addColorStop(0.5, '#3f5461');
      glass.addColorStop(1, '#2c3c47');
      c.fillStyle = glass;
      c.fillRect(x + 3, top + 19, 36, 30);
      c.fillStyle = '#f0ece2';
      c.fillRect(x + 20, top + 19, 2, 30);
      c.fillStyle = '#a49d8f';
      c.fillRect(x - 3, top + 52, 48, 4);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The player's own car cruising down an endless road: the live backdrop of the title screen, menus and garage. */
export class Showroom {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 400);
  /** Extra turn from dragging with the mouse. */
  dragYaw = 0;
  private readonly road: THREE.ShaderMaterial;
  private readonly sky: THREE.ShaderMaterial;
  /** Everything beside the road, one group per side so the camera's own side can step out of its way. */
  private readonly sides = [new THREE.Group(), new THREE.Group()];
  private readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.HemisphereLight(0xdfeef5, 0x4a4c44, 1);
  private readonly buildings: THREE.MeshLambertMaterial;
  private readonly lamp: THREE.MeshBasicMaterial;
  private readonly verge: THREE.MeshLambertMaterial;
  private readonly eye = new THREE.Vector3();
  private readonly pointer = new THREE.Vector2();
  private readonly parallax = new THREE.Vector2();
  private readonly shift = new THREE.Vector2();
  private time = 0;
  private travel = 0;
  private speed = 9;
  private orbit = 0.72;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 dir; void main(){ dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 zenith, horizon, glow; varying vec3 dir;
        void main(){ vec3 d = normalize(dir); float up = pow(clamp(d.y * 1.5, 0.0, 1.0), 0.55);
          vec3 c = mix(horizon, zenith, up);
          c += glow * pow(max(dot(d, normalize(vec3(-0.45, 0.1, -0.9))), 0.0), 9.0) * 0.5;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(190, 24, 14), this.sky);
    dome.renderOrder = -1;
    this.scene.add(dome);

    this.road = new THREE.ShaderMaterial({
      uniforms: {
        travel: { value: 0 }, asphalt: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
        pool: { value: new THREE.Color() }, wet: { value: 0 },
      },
      vertexShader: 'varying vec3 at; void main(){ at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float travel, wet; uniform vec3 asphalt, horizon, pool; varying vec3 at;
        float grain(vec2 p){ return fract(sin(dot(floor(p), vec2(12.99, 78.23))) * 43758.5); }
        void main(){
          float z = at.z - travel;
          float far = smoothstep(10.0, 95.0, length(at.xz));
          vec3 c = asphalt * (0.88 + 0.2 * mix(grain(vec2(at.x, z) * 26.0), 0.5, smoothstep(4.0, 22.0, length(at.xz))));
          c *= 1.0 - 0.1 * exp(-pow(abs(abs(at.x) - 0.9) * 2.6, 2.0));
          float dash = step(fract(z / 8.0), 0.42);
          float lane = smoothstep(0.075, 0.055, abs(abs(at.x - 0.0) - 2.6)) * dash;
          float edge = smoothstep(0.09, 0.07, abs(abs(at.x) - 6.0));
          c = mix(c, vec3(0.78, 0.8, 0.78), lane * 0.85);
          c = mix(c, vec3(0.86, 0.66, 0.16), edge * 0.85);
          float lampZ = mod(z + 12.0, 24.0) - 12.0;
          float spread = exp(-(pow((abs(at.x) - 5.0) * 0.28, 2.0) + lampZ * lampZ * 0.02));
          c += pool * spread * 0.42;
          c = mix(c, horizon, wet * 0.32 * smoothstep(2.0, 40.0, length(at.xz)));
          gl_FragColor = vec4(mix(c, horizon, far), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(13, 260).rotateX(-Math.PI / 2), this.road);
    this.scene.add(road);
    this.verge = new THREE.MeshLambertMaterial({ color: 0x5a7a3c });
    const verge = new THREE.Mesh(new THREE.PlaneGeometry(320, 300).rotateX(-Math.PI / 2), this.verge);
    verge.position.y = -0.06;
    this.scene.add(verge);

    // Roadside repeats every PERIOD metres, so sliding the whole group reads as endless driving
    const random = seeded(52);
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.buildings = new THREE.MeshLambertMaterial({ map: windowTexture(false), emissiveMap: windowTexture(true), emissive: 0xffffff });
    const pole = new THREE.MeshLambertMaterial({ color: 0x39434a });
    const kerb = new THREE.MeshLambertMaterial({ color: 0xb9b6ac });
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
    this.sides.forEach((group, which) => {
      const side = which ? 1 : -1;
      const houses: number[][] = [];
      const poles: number[][] = [];
      const lamps: number[][] = [];
      const tints: THREE.Color[] = [];
      for (let z = 0; z < PERIOD; z += 12) {
        houses.push([side * (24 + random() * 8), 0, z + random() * 2, 11 + random() * 3, 8 + random() * 11, 10 + random()]);
        tints.push(new THREE.Color().setHSL(0.06 + random() * 0.08, 0.14 + random() * 0.24, 0.6 + random() * 0.24));
      }
      for (let z = 0; z < PERIOD; z += 24) {
        poles.push([side * 7.4, 0, z, 0.13, 6.4, 0.13], [side * 6.5, 6.3, z, 1.9, 0.08, 0.1]);
        lamps.push([side * 5.8, 6.2, z, 0.7, 0.09, 0.2]);
      }
      group.add(
        this.row(box, this.buildings, houses, tints),
        this.row(box, pole, poles),
        this.row(box, this.lamp, lamps),
        this.row(box, kerb, [[side * 6.65, -0.05, PERIOD / 2, 0.3, 0.2, PERIOD]]),
      );
      this.scene.add(group);
    });

    this.sun.position.set(-7, 8, -5);
    // Same set of lights as the city (CityLighting), or every car would need a second set of shaders: one sun, one
    // hemisphere, and a shadow that is switched on but leaves no mark here
    this.sun.shadow.intensity = 0;
    this.sun.shadow.mapSize.setScalar(16);
    this.scene.add(this.sun, this.fill);
    this.scene.fog = new THREE.Fog(0xffffff, 26, 105);

    window.addEventListener('pointermove', (e) => {
      this.pointer.set(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5);
    });
  }

  /** Repeats a set of boxes or trees ([x, y, z, width, height, depth, yaw]) over three periods of the road. */
  private row(geometry: THREE.BufferGeometry, material: THREE.Material, at: number[][], tints?: THREE.Color[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, at.length * 3);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    at.forEach(([x, y, z, w, h, d, yaw = 0], i) => {
      turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      for (let lap = 0; lap < 3; lap++) {
        const id = i * 3 + lap;
        mesh.setMatrixAt(id, matrix.compose(new THREE.Vector3(x, y, z + (lap - 2) * PERIOD), turn, new THREE.Vector3(w, h, d)));
        if (tints) mesh.setColorAt(id, tints[i]);
      }
    });
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Lines the road with the same trees that grow in the city. */
  plantTrees(models: Record<TreeKind, TreeModel>, materials: FoliageMaterials): void {
    const random = seeded(77);
    const kinds: TreeKind[] = ['mango', 'coconut', 'neem', 'rain'];
    this.sides.forEach((group, which) => {
      kinds.forEach((kind, k) => {
        const at: number[][] = [];
        for (let i = 0; i < 2; i++) {
          const size = 0.62 + random() * 0.3;
          at.push([(which ? 1 : -1) * (11.5 + random() * 3), 0, (k + i * 4 + 0.5) * PERIOD / 8 + random() * 3, size, size, size, random() * 6.3]);
        }
        const model = models[kind];
        group.add(this.row(model.wood, materials.wood, at), this.row(model.leaves, materials[model.foliage], at));
      });
    });
  }

  setMood(time: TimeOfDay, environment: THREE.Texture | null, shadows: boolean): void {
    this.sun.castShadow = shadows;
    const mood = MOODS[time];
    this.sky.uniforms.zenith.value.setHex(mood.zenith);
    this.sky.uniforms.horizon.value.setHex(mood.horizon);
    this.sky.uniforms.glow.value.setHex(mood.glow);
    this.road.uniforms.asphalt.value.setHex(mood.road);
    this.road.uniforms.horizon.value.setHex(mood.horizon);
    this.road.uniforms.pool.value.setHex(0xffb866).multiplyScalar(mood.windows);
    this.road.uniforms.wet.value = time === 'rain' ? 1 : 0;
    (this.scene.fog as THREE.Fog).color.setHex(mood.horizon);
    this.verge.color.setHex(mood.verge);
    this.sun.color.setHex(mood.sun);
    this.sun.intensity = mood.sunPower;
    this.fill.intensity = mood.fill * 1.15;
    this.buildings.emissiveIntensity = mood.windows * 0.9;
    this.lamp.color.setHex(0xffd9a0).multiplyScalar(0.7 + mood.windows * 2.2);
    this.scene.environment = environment;
    this.scene.environmentIntensity = time === 'night' ? 2.6 : 1.35;
  }

  /** Moves the car's place on screen: positive x slides it right, positive y slides it up (fractions of the screen). */
  private frameCar(x: number, y: number, dt: number): void {
    const alpha = dt > 0 ? 1 - Math.exp(-4 * dt) : 1;
    this.shift.x += (x - this.shift.x) * alpha;
    this.shift.y += (y - this.shift.y) * alpha;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, -this.shift.x * w, this.shift.y * h, w, h);
  }

  /**
   * Advances the drive by dt and returns the distance rolled. `fixed` keeps a steady turntable (garage) instead of
   * cutting between shots; `halfLength` sizes the framing to the vehicle.
   */
  update(dt: number, halfLength: number, height: number, view: { x: number; y: number; fixed: boolean }): number {
    this.time += dt;
    const pace = view.fixed ? 0 : this.calm ? 2 : 13;
    this.speed += (pace - this.speed) * (1 - Math.exp(-1.6 * dt));
    const rolled = this.speed * dt;
    this.travel = (this.travel + rolled) % (PERIOD * 1000);
    for (const group of this.sides) group.position.z = this.travel % PERIOD;
    this.road.uniforms.travel.value = this.travel % 24000;

    const index = Math.floor(this.time / SHOT_TIME) % SHOTS.length;
    const shot = SHOTS[view.fixed || this.calm ? 0 : index];
    const local = (this.time % SHOT_TIME) / SHOT_TIME;
    if (view.fixed) this.orbit += dt * 0.22;
    const goal = view.fixed ? this.orbit : shot.yaw + (this.calm ? 0 : shot.drift * (local - 0.5) * SHOT_TIME);
    if (!view.fixed) {
      const turn = Math.atan2(Math.sin(goal - this.orbit), Math.cos(goal - this.orbit));
      this.orbit += turn * (1 - Math.exp(-1.9 * dt));
    }
    this.parallax.lerp(this.pointer, 1 - Math.exp(-3 * dt));
    const portrait = window.innerWidth < window.innerHeight;
    const yaw = this.orbit + this.dragYaw + this.parallax.x * 0.16;
    const reach = halfLength * 2 * shot.reach * (portrait ? 2.3 : 1.28) + (view.fixed ? 0.5 : 0);
    const eyeHeight = Math.max(0.35, shot.height * Math.max(1, height / 1.5) - this.parallax.y * 0.5);
    this.eye.set(-Math.sin(yaw) * reach, eyeHeight, -Math.cos(yaw) * reach);
    const alpha = dt > 0 ? 1 - Math.exp(-6 * dt) : 1;
    // Travel around the car, never through it
    const radius = THREE.MathUtils.lerp(Math.hypot(this.camera.position.x, this.camera.position.z) || reach, reach, alpha);
    this.camera.position.set(this.eye.x / reach * radius, THREE.MathUtils.lerp(this.camera.position.y, eyeHeight, alpha), this.eye.z / reach * radius);
    this.sides[0].visible = this.camera.position.x > -5.4;
    this.sides[1].visible = this.camera.position.x < 5.4;
    this.camera.lookAt(0, height * 0.42, 0);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, shot.fov, alpha);
    this.frameCar(view.x, view.y, dt);
    return rolled;
  }
}
