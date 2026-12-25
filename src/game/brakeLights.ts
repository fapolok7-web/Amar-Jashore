import * as THREE from 'three';

/** Which part of a model's bodywork is its brake lamps (car metres, rear is +Z). */
export interface BrakeLampSpec {
  /** Name of the material the lamps are made of. */
  material: string;
  /** Rearmost lamps only: nothing in front of this. */
  behind: number;
  low: number;
  high: number;
  /** Nothing closer to the middle of the car than this. */
  outside?: number;
  /** How far the light sits behind the lamps, to clear a lens in front of them. */
  lift?: number;
}

let haloTexture: THREE.CanvasTexture | undefined;
/** Soft round falloff, no visible rim. */
function halo(): THREE.CanvasTexture {
  if (haloTexture) return haloTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) glow.addColorStop(i / 8, `rgba(255,255,255,${((1 - i / 8) ** 2.6).toFixed(3)})`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return (haloTexture = new THREE.CanvasTexture(canvas));
}

/** Lit from inside: a hot line along the middle of each lamp that fades out to the rim of the lens. */
const lampShader = {
  vertexShader: `
    attribute vec3 lamp;
    varying vec3 vLamp;
    void main() {
      vLamp = lamp;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform float power;
    uniform float reverse;
    varying vec3 vLamp;
    void main() {
      float core = exp(-vLamp.y * vLamp.y * vLamp.z) * (1.0 - smoothstep(0.82, 1.0, abs(vLamp.x)));
      float white = exp(-vLamp.y * vLamp.y * vLamp.z) * smoothstep(0.3, 0.36, abs(vLamp.x)) * (1.0 - smoothstep(0.5, 0.56, abs(vLamp.x)));
      vec3 red = vec3(1.0, 0.018, 0.008) * (0.16 + core * 1.05) + vec3(0.35, 0.16, 0.07) * pow(core, 5.0) * power;
      gl_FragColor = vec4(red * power + vec3(0.95, 0.97, 1.0) * white * reverse, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** The model's own rear lamps lit up: dim at night, bright when braking, white while backing. */
export class BrakeLights {
  readonly group = new THREE.Group();
  private readonly lamps: THREE.ShaderMaterial;
  private readonly glows: THREE.MeshBasicMaterial;
  private readonly road: THREE.MeshBasicMaterial;
  private power = 0;

  constructor(points: number[]) {
    this.group.name = 'Brake lights';
    const box = { x0: Infinity, x1: 0, y0: Infinity, y1: -Infinity, z: -Infinity };
    for (let i = 0; i < points.length; i += 3) {
      const [x, y, z] = [Math.abs(points[i]), points[i + 1], points[i + 2]];
      box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
      box.z = Math.max(box.z, z);
    }
    const bar = box.x0 < 0.3; // one light right across the tail instead of a lamp on each side
    const [midX, halfX] = bar ? [0, box.x1] : [(box.x0 + box.x1) / 2, (box.x1 - box.x0) / 2];
    const [midY, halfY] = [(box.y0 + box.y1) / 2, (box.y1 - box.y0) / 2];
    const lamp: number[] = [];
    for (let i = 0; i < points.length; i += 3) {
      lamp.push((Math.abs(points[i]) - midX) / halfX * (bar ? Math.sign(points[i]) : 1), (points[i + 1] - midY) / halfY, bar ? 9 : 1.6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 3));
    const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false } as const;
    this.lamps = new THREE.ShaderMaterial({
      ...lampShader, ...additive, uniforms: { power: { value: 0 }, reverse: { value: 0 } }, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    const lens = new THREE.Mesh(geometry, this.lamps);
    lens.renderOrder = 4; // over the tinted glass some models have in front of the lamps
    this.group.add(lens);

    this.glows = new THREE.MeshBasicMaterial({ ...additive, map: halo(), color: 0xff1a0c });
    this.road = new THREE.MeshBasicMaterial({ ...additive, map: halo(), color: 0xff1408 });
    const square = new THREE.PlaneGeometry(1, 1);
    for (const side of bar ? [0] : [-1, 1]) {
      const glow = new THREE.Mesh(square, this.glows);
      glow.position.set(side * midX, midY, box.z + 0.1);
      glow.scale.set(halfX * 2 + 0.5, bar ? 0.62 : halfY * 2 + 0.5, 1);
      glow.renderOrder = 5;
      this.group.add(glow);
    }
    const pool = new THREE.Mesh(square, this.road);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.05, box.z + 1);
    pool.scale.set(3.4, 3.2, 1);
    this.group.add(pool);
    this.set(false, false, false, 1);
  }

  /** Lamps answer within a tenth of a second rather than between two frames. */
  set(braking: boolean, night: boolean, backing: boolean, dt: number): void {
    const wanted = braking ? 1 : night ? 0.22 : 0;
    this.power += (wanted - this.power) * Math.min(1, dt * 28);
    if (Math.abs(wanted - this.power) < 0.004) this.power = wanted;
    this.lamps.uniforms.power.value = this.power * (night ? 1 : 1.7);
    this.lamps.uniforms.reverse.value = backing ? 0.9 : 0;
    this.glows.opacity = this.power * (night ? 0.3 : 0.22);
    this.road.opacity = night ? this.power * 0.16 : 0;
    this.road.visible = night;
    this.group.visible = this.power > 0 || backing;
  }
}

/** Null if the model has no lamps where the spec looks. */
export function buildBrakeLights(body: THREE.Object3D, spec: BrakeLampSpec): BrakeLights | null {
  const points: number[] = [];
  for (const child of body.children) {
    if (!(child instanceof THREE.Mesh) || (child.material as THREE.Material).name !== spec.material) continue;
    const geometry = child.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute('position');
    const { index } = geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const corners = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      if (corners.every((v) => position.getZ(v) > spec.behind && position.getY(v) > spec.low && position.getY(v) < spec.high &&
        Math.abs(position.getX(v)) > (spec.outside ?? 0))) {
        for (const v of corners) points.push(position.getX(v), position.getY(v), position.getZ(v) + (spec.lift ?? 0));
      }
    }
  }
  return points.length ? new BrakeLights(points) : null;
}
