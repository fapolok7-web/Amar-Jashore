import * as THREE from 'three';
import type { GraphicsQuality, TimeOfDay } from '../store/save';

const DAY_SUN_DIRECTION = new THREE.Vector3(-0.58, 0.86, 0.41).normalize();
const GOLDEN_SUN_DIRECTION = new THREE.Vector3(-0.78, 0.29, 0.55).normalize();
const RAIN_SUN_DIRECTION = new THREE.Vector3(-0.35, 0.78, 0.52).normalize();

const MAX_RAIN_DROPS = 900;
const RAIN_AREA_XZ = 54;
const RAIN_HEIGHT_Y = 22;

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
  lengthScale: number;
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 direction;
  void main() {
    direction = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w; // behind everything, however far
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 glow;
  uniform vec3 solarDirection;
  uniform vec3 cloudLight;
  uniform vec3 cloudShade;
  uniform float cover;
  uniform float skyTime;
  uniform float disc;
  uniform float stars;
  uniform float probe;
  varying vec3 direction;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }
  float billow(vec2 p) {
    float sum = 0.0;
    float weight = 0.52;
    for (int i = 0; i < 5; i++) {
      sum += noise(p) * weight;
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
      weight *= 0.5;
    }
    return sum;
  }
  void main() {
    vec3 ray = normalize(direction);
    float up = max(ray.y, 0.0);
    vec3 color = mix(horizon, zenith, 1.0 - exp(-up * 3.6));
    float toSun = max(dot(ray, solarDirection), 0.0);
    color += glow * (pow(toSun, 7.0) * 0.28 + pow(toSun, 90.0) * 0.9);
    color += glow * smoothstep(0.99955, 0.99985, toSun) * 26.0 * disc;
    if (stars > 0.0 && ray.y > 0.02) {
      vec2 cell = ray.xz / (ray.y + 0.35) * 150.0;
      float star = hash(floor(cell));
      color += stars * step(0.9965, star) * smoothstep(0.45, 0.05, length(fract(cell) - 0.5)) * smoothstep(0.02, 0.3, ray.y);
    }
    if (ray.y > 0.0) {
      vec2 sheet = ray.xz / (ray.y + 0.16) * 1.35 + vec2(7.3 + skyTime * 0.0035, 0.8);
      float density = billow(sheet);
      vec2 lean = sheet + solarDirection.xz * 0.16;
      float toward = density + (noise(lean) - noise(sheet)) * 0.52 + (noise(lean * 2.0 + 3.1) - noise(sheet * 2.0 + 3.1)) * 0.26;
      float body = smoothstep(cover, cover + 0.24, density) * smoothstep(0.015, 0.17, ray.y);
      float lit = clamp(0.62 + (density - toward) * 3.2, 0.0, 1.0);
      vec3 cloud = mix(cloudShade, cloudLight, lit) + glow * pow(toSun, 12.0) * 0.5;
      color = mix(color, cloud, body * 0.9);
    }
    if (probe > 0.5) {
      // Reflection probe only: a tree line at the horizon and ground below, so paint, glass and ponds mirror a real place
      float line = 0.03 + 0.045 * noise(vec2(atan(ray.x, ray.z) * 14.0, 2.0)) + 0.02 * noise(vec2(atan(ray.x, ray.z) * 60.0, 5.0));
      color = mix(vec3(0.06, 0.075, 0.045) * (horizon + 0.15), color, smoothstep(line - 0.012, line + 0.012, ray.y));
      color = mix(vec3(0.17, 0.165, 0.14) * (horizon + 0.05), color, smoothstep(-0.05, 0.0, ray.y));
    }
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface SkyMood { zenith: number; horizon: number; glow: number; light: number; shade: number; cover: number; stars: number }

const SKY_MOODS: Record<TimeOfDay, SkyMood> = {
  day: { zenith: 0x2f6fb8, horizon: 0xbfd6e6, glow: 0xffe9c0, light: 0xffffff, shade: 0x93a5b8, cover: 0.5, stars: 0 },
  golden: { zenith: 0x365a93, horizon: 0xf0a86e, glow: 0xff9a4a, light: 0xffd9a8, shade: 0x8b6b7c, cover: 0.47, stars: 0 },
  rain: { zenith: 0x55616e, horizon: 0x8d9aa5, glow: 0x2c3238, light: 0x9aa5af, shade: 0x59636d, cover: 0.27, stars: 0 },
  night: { zenith: 0x060b1a, horizon: 0x26324c, glow: 0x33415f, light: 0x39455f, shade: 0x141b2c, cover: 0.53, stars: 0.85 },
};

export class CityLighting {
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly environments = new Map<TimeOfDay, THREE.WebGLRenderTarget>();
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly sunDirection = DAY_SUN_DIRECTION.clone();
  private readonly rainMesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly rainDrops: RainDrop[] = [];
  private readonly rainDummyMatrix = new THREE.Matrix4();
  private readonly rainQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, 0, -0.14));
  private readonly rainPos = new THREE.Vector3();
  private readonly rainScale = new THREE.Vector3(1, 1, 1);

  private shadowSize = 0;
  private shadowRange = 45;
  private shadowInterval = 0.12;
  private shadowTime = -Infinity;
  private readonly shadowAnchor = new THREE.Vector2(Infinity, Infinity);
  private clearNear = 120;
  private clearFar = 1000;
  private rainActive = false;
  private rainCount = 0;

  constructor(private readonly scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer) {
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        glow: { value: new THREE.Color() },
        cloudLight: { value: new THREE.Color() },
        cloudShade: { value: new THREE.Color() },
        cover: { value: 0.5 },
        skyTime: { value: 0 },
        disc: { value: 1 },
        stars: { value: 0 },
        probe: { value: 0 },
        solarDirection: { value: this.sunDirection.clone() },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
    }));
    this.sky.scale.setScalar(1000);
    this.sky.renderOrder = 10; // last opaque: clouds are only computed where sky is really visible
    this.sky.frustumCulled = false;

    // Single-draw-call instanced rain streaks around the active camera
    const rainGeo = new THREE.BoxGeometry(0.022, 0.82, 0.022);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xd9ecff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, MAX_RAIN_DROPS);
    this.rainMesh.name = 'RainStreaks';
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainMesh.count = 0;

    let seed = 1337;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      this.rainDrops.push({
        x: (rand() - 0.5) * RAIN_AREA_XZ,
        y: rand() * RAIN_HEIGHT_Y,
        z: (rand() - 0.5) * RAIN_AREA_XZ,
        speed: 22 + rand() * 9,
        lengthScale: 0.75 + rand() * 0.55,
      });
    }

    this.scene.add(this.sky, this.hemi, this.sun, this.sun.target, this.rainMesh);
    scene.background = new THREE.Color(0xe5ddcb);
    scene.fog = new THREE.Fog(0xbfd6e6, 120, 1000);

    const shadow = this.sun.shadow;
    shadow.camera.left = shadow.camera.bottom = -this.shadowRange;
    shadow.camera.right = shadow.camera.top = this.shadowRange;
    shadow.camera.near = 16;
    shadow.camera.far = 172;
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias = 0.085;
    shadow.bias = -0.00017;
    shadow.intensity = 0.71;
    this.sun.position.copy(this.sunDirection).multiplyScalar(92);
    this.renderer.shadowMap.autoUpdate = false;
  }

  configure(time: TimeOfDay, quality: GraphicsQuality, softwareRenderer: boolean): void {
    const night = time === 'night';
    const golden = time === 'golden';
    const rain = time === 'rain';

    this.sunDirection.copy(
      golden ? GOLDEN_SUN_DIRECTION : rain ? RAIN_SUN_DIRECTION : DAY_SUN_DIRECTION,
    );
    const sky = this.sky.material.uniforms;
    const mood = SKY_MOODS[time];
    sky.solarDirection.value.copy(this.sunDirection);
    sky.zenith.value.setHex(mood.zenith);
    sky.horizon.value.setHex(mood.horizon);
    sky.glow.value.setHex(mood.glow);
    sky.cloudLight.value.setHex(mood.light);
    sky.cloudShade.value.setHex(mood.shade);
    sky.cover.value = mood.cover;
    sky.stars.value = mood.stars;
    sky.disc.value = rain ? 0 : night ? 0.12 : 1;

    // Reflections are captured from this same sky, so ponds and car paint always match what is overhead
    let environment = this.environments.get(time);
    if (!environment) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const probeScene = new THREE.Scene();
      const material = this.sky.material.clone();
      material.uniforms.probe.value = 1;
      material.uniforms.disc.value = 0; // the sun light already supplies that highlight
      material.uniforms.stars.value = 0;
      probeScene.add(new THREE.Mesh(this.sky.geometry, material));
      environment = pmrem.fromScene(probeScene, 0, 0.1, 10);
      material.dispose();
      pmrem.dispose();
      this.environments.set(time, environment);
    }
    this.scene.environment = environment.texture;
    this.scene.environmentIntensity = night ? 1.9 : golden ? 1.05 : rain ? 1.0 : 0.82;

    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(sky.horizon.value);
    fog.near = night ? 90 : rain ? 60 : golden ? 90 : 120;
    fog.far = quality === 'low' ? (rain ? 420 : 620) : rain ? 620 : night ? 800 : 1000;
    this.clearNear = fog.near;
    this.clearFar = fog.far;

    // The sky probe supplies most ambient light; the hemisphere lamp fills matte (Lambert) foliage and people
    if (night) {
      this.hemi.color.setHex(0x7e9ed0);
      this.hemi.groundColor.setHex(0x23262f);
      this.hemi.intensity = 1.0;
      this.sun.color.setHex(0xadc8ff);
      this.sun.intensity = 0.75;
    } else if (golden) {
      this.hemi.color.setHex(0xe9c3ad);
      this.hemi.groundColor.setHex(0x57483a);
      this.hemi.intensity = 0.95;
      this.sun.color.setHex(0xffa05a);
      this.sun.intensity = 3.3;
    } else if (rain) {
      this.hemi.color.setHex(0xb4c2cf);
      this.hemi.groundColor.setHex(0x4a4f4c);
      this.hemi.intensity = 1.25;
      this.sun.color.setHex(0xc7d6e6);
      this.sun.intensity = 0.55;
    } else {
      this.hemi.color.setHex(0xc4dcf2);
      this.hemi.groundColor.setHex(0x6b6a4c);
      this.hemi.intensity = 0.95;
      this.sun.color.setHex(0xfff0d6);
      this.sun.intensity = 3.4;
    }

    const nextRange = golden ? 54 : 45;
    if (nextRange !== this.shadowRange) {
      this.shadowRange = nextRange;
      const sc = this.sun.shadow.camera;
      sc.left = sc.bottom = -nextRange;
      sc.right = sc.top = nextRange;
      sc.updateProjectionMatrix();
    }

    const size = night || rain || softwareRenderer || quality === 'low'
      ? 0
      : quality === 'high'
        ? 2048
        : 1024;
    this.shadowInterval = quality === 'high' ? 0.095 : 0.145;
    if (size !== this.shadowSize) {
      this.shadowSize = size;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.setScalar(size || 512);
    }
    this.sun.castShadow = size > 0;
    this.renderer.shadowMap.enabled = this.sun.castShadow;
    this.renderer.shadowMap.needsUpdate = this.sun.castShadow;
    this.shadowAnchor.set(Infinity, Infinity);
    this.shadowTime = -Infinity;
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 92);
    this.sun.shadow.intensity = 0.85;
    this.renderer.toneMappingExposure = night ? 1.7 : golden ? 1.3 : rain ? 1.38 : 0.95;

    this.rainActive = rain;
    this.rainCount = !rain ? 0 : quality === 'low' ? 280 : quality === 'medium' ? 560 : MAX_RAIN_DROPS;
    this.rainMesh.visible = this.rainActive;
    this.rainMesh.count = this.rainCount;
  }

  updateRain(dt: number, cameraPos: THREE.Vector3, quality: GraphicsQuality, suppress = false): void {
    if (!this.rainActive || suppress) {
      this.rainMesh.visible = false;
      return;
    }
    this.rainMesh.visible = true;
    const targetCount = quality === 'low' ? 280 : quality === 'medium' ? 560 : MAX_RAIN_DROPS;
    if (this.rainCount !== targetCount) {
      this.rainCount = targetCount;
      this.rainMesh.count = targetCount;
    }

    const halfArea = RAIN_AREA_XZ * 0.5;
    const minY = Math.max(-1, cameraPos.y - 6);
    const windX = -3.4;
    const windZ = 1.4;

    for (let i = 0; i < this.rainCount; i++) {
      const drop = this.rainDrops[i];
      drop.x += windX * dt;
      drop.z += windZ * dt;
      drop.y -= drop.speed * dt;
      if (drop.y < 0) {
        drop.y = ((drop.y % RAIN_HEIGHT_Y) + RAIN_HEIGHT_Y) % RAIN_HEIGHT_Y;
      }

      // Wrap relative to cameraPos so droplets stay evenly distributed as the car moves
      const rx = ((((drop.x - cameraPos.x + halfArea) % RAIN_AREA_XZ) + RAIN_AREA_XZ) % RAIN_AREA_XZ) - halfArea;
      const rz = ((((drop.z - cameraPos.z + halfArea) % RAIN_AREA_XZ) + RAIN_AREA_XZ) % RAIN_AREA_XZ) - halfArea;
      this.rainPos.set(cameraPos.x + rx, minY + drop.y, cameraPos.z + rz);
      this.rainScale.set(1, drop.lengthScale, 1);
      this.rainDummyMatrix.compose(this.rainPos, this.rainQuat, this.rainScale);
      this.rainMesh.setMatrixAt(i, this.rainDummyMatrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  /** From up in the air one sees further. Returns how many times further than from the road. */
  setAltitude(metres: number): number {
    const reach = 1 + Math.min(0.75, Math.max(0, metres - 15) / 380);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.clearNear * reach * reach;
    fog.far = this.clearFar * reach;
    return reach;
  }

  /** The car's shadow has to move with the car, so while driving it is drawn anew every frame. */
  follow(x: number, z: number, camera: THREE.Vector3, time: number, altitude = 0): void {
    this.sky.position.copy(camera);
    this.sky.material.uniforms.skyTime.value = time;
    const shift = Math.hypot(x - this.shadowAnchor.x, z - this.shadowAnchor.y);
    if (!this.sun.castShadow || altitude > 90 || (shift < 0.004 && time - this.shadowTime < this.shadowInterval)) return;
    const snap = (this.shadowRange * 2) / this.shadowSize;
    this.shadowAnchor.set(x, z);
    this.shadowTime = time;
    // Moves in whole texels as the light sees them, so shadow edges do not crawl while driving
    const right = shadowRight.crossVectors(THREE.Object3D.DEFAULT_UP, this.sunDirection).normalize();
    const up = shadowUp.crossVectors(this.sunDirection, right).normalize();
    const target = this.sun.target.position.set(x, 0, z);
    const [u, v] = [target.dot(right), target.dot(up)];
    target.addScaledVector(right, Math.round(u / snap) * snap - u).addScaledVector(up, Math.round(v / snap) * snap - v);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 92);
    this.renderer.shadowMap.needsUpdate = true;
  }
}

const shadowRight = new THREE.Vector3();
const shadowUp = new THREE.Vector3();
