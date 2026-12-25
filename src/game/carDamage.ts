import * as THREE from 'three';
import type { ImpactSpot, PlayerVehicle } from './vehicle';

/** Below this the bonnet smokes, below `FLAMES` it burns and the damage goes on by itself. */
const SMOKES = 45;
const FLAMES = 15;
const PUFFS = 78;
/** Of those, how many may be flames; the rest stay free for smoke. */
const FIRES = 46;
/** Milliseconds of a frame that beating metal may take; a big dent is finished over the next few frames. */
const DENT_BUDGET = 4;
const SHARDS = 40;

const puffVertex = /* glsl */ `
  attribute vec3 spot;
  attribute vec4 look; // size, age 0..1, kind (0 smoke, 1 fire, 2 glow on the ground), turn
  varying vec2 vSpot;
  varying vec3 vLook;
  void main() {
    vSpot = position.xy;
    vLook = look.yzw;
    float c = cos(look.w);
    float s = sin(look.w);
    vec2 corner = mat2(c, s, -s, c) * position.xy * look.x;
    if (look.z > 1.5) {
      gl_Position = projectionMatrix * viewMatrix * vec4(spot + vec3(position.x, 0.0, position.y) * look.x, 1.0);
    } else {
      if (look.z > 0.5) corner = position.xy * vec2(0.72, 1.25) * look.x;
      vec4 center = viewMatrix * vec4(spot, 1.0);
      gl_Position = projectionMatrix * (center + vec4(corner, 0.0, 0.0));
    }
  }
`;
const puffFragment = /* glsl */ `
  uniform float daylight;
  varying vec2 vSpot;
  varying vec3 vLook;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float age = vLook.x;
    float far = length(vSpot) * 2.0;
    if (far > 1.0) discard;
    if (vLook.y > 1.5) {
      float warm = (1.0 - far) * (1.0 - far) * age;
      gl_FragColor = vec4(vec3(1.0, 0.36, 0.07) * warm * 1.1, 0.0);
    } else if (vLook.y > 0.5) {
      // Tongues that narrow upwards and eat holes into themselves as they rise
      float wisp = noise(vSpot * 5.0 + vec2(vLook.z * 9.0, -age * 5.0)) * 0.65 + noise(vSpot * 11.0 + vec2(vLook.z * 5.0, -age * 9.0)) * 0.35;
      float shape = 1.0 - length(vSpot * vec2(2.3 + (vSpot.y + 0.5) * 1.7, 2.0));
      float heat = smoothstep(0.0, 0.55, shape + (wisp - 0.5) * 0.9 - age * 0.45) * smoothstep(1.0, 0.75, age);
      if (heat < 0.01) discard;
      vec3 color = mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.5, 0.1), heat * heat) * heat * 1.35;
      gl_FragColor = vec4(color, heat * 0.4);
    } else {
      float cloud = noise(vSpot * 3.2 + vLook.z * 7.0) * 0.6 + noise(vSpot * 7.0 + vLook.z * 3.0) * 0.4;
      float alpha = smoothstep(1.0, 0.25, far + (cloud - 0.5) * 0.9) * smoothstep(0.0, 0.12, age) * (1.0 - age) * 0.62;
      // The turn's whole part carries how black the smoke is
      float soot = floor(vLook.z / 7.0) / 10.0;
      gl_FragColor = vec4(mix(vec3(0.62), vec3(0.035), soot) * (0.7 + cloud * 0.5) * daylight * alpha, alpha);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; age: number; life: number; kind: number; turn: number }
interface Shard { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; angle: number; age: number; size: THREE.Vector3; axis: THREE.Vector3 }

/** Untouched shape of every bodywork geometry that has been dented, to beat it out again. */
export interface Shape { position: Float32Array; normal: THREE.TypedArray }

/**
 * Pushes bodywork in around a point given in the vehicle's own metres; what lies behind it moves along.
 * Returns the untouched shape, to be handed back on the next blow.
 */
export function dentGeometry(geometry: THREE.BufferGeometry, { x, z, inX, inZ }: ImpactSpot, speed: number, heart: number, shape?: Shape): Shape | undefined {
  const depth = Math.min(0.42, 0.05 + speed * 0.026);
  const radius = Math.min(1.5, 0.6 + speed * 0.06);
  const tall = radius * 1.15;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const p = position.array as Float32Array;
  let first = Infinity;
  let last = -1;
  for (let i = 0, at = 0; i < position.count; i++, at += 3) {
    const dx = p[at] - x;
    if (dx > radius || dx < -radius) continue;
    const dz = p[at + 2] - z;
    if (dz > radius || dz < -radius) continue;
    const dy = p[at + 1] - heart;
    const q = (dx * dx + dz * dz) / (radius * radius) + (dy * dy) / (tall * tall);
    if (q >= 1) continue;
    if (!shape) {
      shape = { position: p.slice(), normal: normal ? normal.array.slice() : new Float32Array(0) };
    }
    const [px, py, pz] = [p[at], p[at + 1], p[at + 2]];
    // Creases: a wave pattern in space, so panels that touch stay together
    const fall = (1 - q) * (1 - q);
    const wave = Math.sin(px * 9.1 + py * 6.3) * Math.sin(pz * 8.3 - py * 7.7) + 0.6 * Math.sin(px * 17 - pz * 15 + py * 12);
    const push = depth * fall * (1 + 0.42 * wave);
    const buckle = depth * fall * 0.3 * Math.sin(px * 11 + pz * 13);
    let nx = px + inX * push;
    let ny = py + buckle;
    let nz = pz + inZ * push;
    // However often it is hit, metal only gives so far
    const [ox, oy, oz] = [shape.position[at], shape.position[at + 1], shape.position[at + 2]];
    const moved = Math.hypot(nx - ox, ny - oy, nz - oz);
    if (moved > 0.6) {
      const back = 0.6 / moved;
      nx = ox + (nx - ox) * back;
      ny = oy + (ny - oy) * back;
      nz = oz + (nz - oz) * back;
    }
    p[at] = nx;
    p[at + 1] = ny;
    p[at + 2] = nz;
    if (normal) {
      const tilt = fall * Math.min(1.1, depth * 4.5);
      bent.set(
        normal.getX(i) + tilt * Math.cos(px * 9.1 + py * 6.3) * 0.8 - (inX * dx > 0 ? 0 : inX * tilt * 0.3),
        normal.getY(i) + tilt * Math.sin(px * 17 - pz * 15 + py * 12) * 0.7,
        normal.getZ(i) + tilt * Math.cos(pz * 8.3 - py * 7.7) * 0.8,
      ).normalize();
      normal.setXYZ(i, bent.x, bent.y, bent.z);
    }
    if (i < first) first = i;
    last = i;
  }
  if (last < 0) return shape;
  for (const attribute of [position, normal]) {
    if (!attribute) continue;
    attribute.addUpdateRange(first * attribute.itemSize, (last - first + 1) * attribute.itemSize);
    attribute.needsUpdate = true;
  }
  return shape;
}

/** Health of the player's car, and everything it shows: dents, debris, smoke, fire and soot. */
export class CarDamage {
  /** Percent; 0 is a burnt-out wreck that no longer drives. */
  health = 100;
  readonly group = new THREE.Group();
  private readonly puffs: Puff[] = [];
  private readonly puffMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly looks: THREE.InstancedBufferAttribute;
  private readonly shards: Shard[] = [];
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shapes = new Map<THREE.BufferGeometry, Shape>();
  private readonly colors = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private smoke = 0;
  private flame = 0;
  private soot = 0;
  private readonly unfinished: { spot: ImpactSpot; speed: number; geometry: THREE.BufferGeometry }[] = [];
  private shownSoot = 0;

  constructor(private readonly player: PlayerVehicle) {
    this.group.name = 'Car damage';
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3);
    this.looks = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    geometry.setAttribute('spot', this.spots);
    geometry.setAttribute('look', this.looks);
    geometry.instanceCount = 1; // an empty one, so the shader is ready before the first crash
    this.puffMesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: puffVertex, fragmentShader: puffFragment, uniforms: { daylight: { value: 0.6 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // Colour is added as it is, the background dimmed by alpha: smoke covers, fire glows
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.puffMesh.frustumCulled = false;
    this.puffMesh.renderOrder = 6;
    this.shardMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.5), new THREE.MeshLambertMaterial({ color: 0xffffff }), SHARDS);
    for (let i = 0; i < SHARDS; i++) this.shardMesh.setColorAt(i, white);
    this.shardMesh.setMatrixAt(0, matrix.makeScale(0, 0, 0));
    this.shardMesh.count = 1;
    this.shardMesh.frustumCulled = false;
    this.group.add(this.puffMesh, this.shardMesh);
  }

  get wrecked(): boolean {
    return this.health <= 0;
  }

  setNightMode(night: boolean): void {
    this.puffMesh.material.uniforms.daylight.value = night ? 0.07 : 0.6;
  }

  /** A blow of `speed` m/s lost at once. Returns the health it cost: about 1% for a scrape, 15% for a crash at 60 km/h, a third at most. */
  hit(speed: number, { x, z, inX, inZ }: ImpactSpot): number {
    const { player } = this;
    const cost = Math.min(this.health, 33, 1 + Math.max(0, speed - 1.6) * 0.95);
    this.health = Math.max(0, this.health - cost);
    for (const geometry of player.bodywork()) this.unfinished.push({ spot: { x, z, inX, inZ }, speed, geometry });
    if (speed > 6) player.bendWheel(x, z, Math.min(0.24, speed * 0.012));
    this.throwShards(x, z, inX, inZ, Math.min(18, Math.round(speed * 1.3)));
    return cost;
  }

  /** Nothing is left of it: an aircraft that hit the ground or a building. */
  destroy(): void {
    this.health = 0;
    this.player.enginePower = 0;
    this.throwShards(0, -this.player.spec.halfLength * 0.5, 0, 1, SHARDS);
  }

  repair(): void {
    this.health = 100;
    this.smoke = this.flame = this.soot = 0;
    this.player.enginePower = 1;
    this.player.straightenWheels();
    this.unfinished.length = 0;
    for (const [geometry, shape] of this.shapes) {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      (position.array as Float32Array).set(shape.position);
      position.needsUpdate = true;
      if (normal) {
        (normal.array as Float32Array).set(shape.normal);
        normal.needsUpdate = true;
      }
    }
    this.shapes.clear();
    this.tint();
    this.puffs.length = this.shards.length = 0;
    this.draw();
  }

  private dent(geometry: THREE.BufferGeometry, spot: ImpactSpot, speed: number): void {
    const shape = dentGeometry(geometry, spot, speed, Math.min(0.75, this.player.spec.height * 0.42), this.shapes.get(geometry));
    if (shape) this.shapes.set(geometry, shape);
  }

  /** Bits of another vehicle, flying off at a point in the world. */
  scatter(x: number, y: number, z: number, vx: number, vz: number, count: number, tint: number): void {
    const tints = [tint, 0x1c1e20, 0xbfd4da, 0x8b9094];
    for (let i = 0; i < count; i++) {
      this.addShard(x + (Math.random() - 0.5) * 0.9, y + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.9,
        vx * (0.4 + Math.random() * 0.5) + (Math.random() - 0.5) * 4, vz * (0.4 + Math.random() * 0.5) + (Math.random() - 0.5) * 4, tints[i % 4], i % 4 === 2);
    }
    this.shardMesh.instanceColor!.needsUpdate = true;
  }

  /** One puff of smoke from a broken vehicle that is not the player's. */
  smokeAt(x: number, y: number, z: number): void {
    if (this.puffs.reduce((n, puff) => n + (puff.kind === 0 ? 1 : 0), 0) >= PUFFS - FIRES - 8) return; // the player's own car comes first
    this.puffs.push({
      x: x + (Math.random() - 0.5) * 0.5, y, z: z + (Math.random() - 0.5) * 0.5,
      vx: (Math.random() - 0.5) * 0.5 + 0.35, vy: 1 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.5,
      size: 0.45 + Math.random() * 0.3, grow: 0.7, age: 0, life: 1.7 + Math.random(), kind: 0, turn: Math.random() * 6 + 3 * 7,
    });
  }

  private addShard(x: number, y: number, z: number, vx: number, vz: number, tint: number, glass: boolean): void {
    if (this.shards.length >= SHARDS) this.shards.shift();
    this.shards.push({
      x, y, z, vx, vy: 1.5 + Math.random() * 3, vz,
      spin: (Math.random() - 0.5) * 22, angle: Math.random() * 6, age: 0,
      size: new THREE.Vector3(0.06 + Math.random() * 0.2, glass ? 0.02 : 0.03, 0.05 + Math.random() * 0.16),
      axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
    });
    // Colours sit at fixed places in the pool; the newest piece takes the last one in use
    this.shardMesh.setColorAt(this.shards.length - 1, color.setHex(tint));
  }

  private throwShards(x: number, z: number, inX: number, inZ: number, count: number): void {
    const { player } = this;
    const pose = player.getRenderPose();
    const [sin, cos] = [Math.sin(pose.heading), Math.cos(pose.heading)];
    const velocity = player.getVelocity();
    const tints = [color.set(player.color).getHex(), 0x1c1e20, 0xbfd4da, 0x8b9094];
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const lx = x - inX * 0.1 + inZ * spread;
      const lz = z - inZ * 0.1 - inX * spread;
      const [kick, side] = [-0.6 - Math.random() * 2.6, (Math.random() - 0.5) * 5];
      const vx = inX * kick + inZ * side;
      const vz = inZ * kick - inX * side;
      this.addShard(pose.x + lx * cos + lz * sin, pose.height + 0.4 + Math.random() * 0.6, pose.z - lx * sin + lz * cos,
        vx * cos + vz * sin + velocity.x * 0.4, -vx * sin + vz * cos + velocity.z * 0.4, tints[i % 4], i % 4 === 2);
    }
    this.shardMesh.instanceColor!.needsUpdate = true;
  }

  private emit(kind: number, u: number, y: number, v: number, soot: number): void {
    const same = this.puffs.reduce((n, puff) => n + (puff.kind === kind ? 1 : 0), 0);
    if (same >= (kind === 1 ? FIRES : PUFFS - FIRES - 1)) return;
    const pose = this.player.getRenderPose();
    const [sin, cos] = [Math.sin(pose.heading), Math.cos(pose.heading)];
    const fire = kind === 1;
    const big = Math.min(1.35, this.player.spec.height / 1.6);
    this.puffs.push({
      x: pose.x + u * cos + v * sin, y: pose.height + y, z: pose.z - u * sin + v * cos,
      vx: (Math.random() - 0.5) * 0.5 + 0.35, vy: fire ? 0.9 + Math.random() * 0.8 : 1.1 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.5,
      size: (fire ? 0.95 + Math.random() * 0.65 : 0.45 + Math.random() * 0.3) * big, grow: fire ? -0.1 : 0.75 * big, age: 0,
      life: fire ? 0.55 + Math.random() * 0.4 : 1.7 + Math.random() * 1.1, kind,
      turn: fire ? Math.random() * 6 : Math.random() * 6 + Math.round(soot * 10) * 7,
    });
  }

  update(dt: number): void {
    const { player } = this;
    const start = performance.now();
    while (this.unfinished.length && performance.now() - start < DENT_BUDGET) {
      const { geometry, spot, speed } = this.unfinished.shift()!;
      this.dent(geometry, spot, speed);
    }
    if (this.health > 0 && this.health <= FLAMES) this.health = Math.max(0, this.health - dt * 1.1);
    const { health } = this;
    // A tired engine pulls less; a wreck does not pull at all
    player.enginePower = health <= 0 ? 0 : health < SMOKES ? 0.55 + 0.45 * (health / SMOKES) : 1;
    const { halfLength, height } = player.spec;
    const halfWidth = Math.min(player.spec.halfWidth, 1.6); // an aircraft burns along its body, not out on the wings
    const bonnet = Math.min(height * 0.62, 1.15);

    if (health < SMOKES) {
      const bad = 1 - health / SMOKES;
      this.smoke += dt * (3 + bad * 9);
      while (this.smoke > 1) {
        this.smoke--;
        this.emit(0, (Math.random() - 0.5) * halfWidth, bonnet + (health <= 0 ? 0.8 : 0), -halfLength * 0.72 + Math.random() * 0.5 + (health <= 0 ? Math.random() * halfLength : 0), Math.max(0, bad * 1.3 - 0.35));
      }
    }
    if (health <= FLAMES) {
      this.flame += dt * (health <= 0 ? 44 : 16);
      while (this.flame > 1) {
        this.flame--;
        // The wreck burns from bumper to boot, a damaged car only under its bonnet
        const along = health <= 0 ? (Math.random() ** 1.6) * halfLength * 1.7 : Math.random() * 0.6;
        const cabin = along > halfLength * 0.55;
        this.emit(1, (Math.random() - 0.5) * halfWidth * 1.7, cabin ? height * (0.62 + Math.random() * 0.3) : bonnet * (0.7 + Math.random() * 0.4), -halfLength * 0.9 + along, 0);
      }
    }
    if (health <= 0 && this.soot < 1) this.soot = Math.min(1, this.soot + dt / 7);
    if (Math.abs(this.soot - this.shownSoot) > 0.04 || (this.soot === 1 && this.shownSoot < 1)) this.tint();

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const puff = this.puffs[i];
      puff.age += dt / puff.life;
      if (puff.age >= 1) {
        this.puffs.splice(i, 1);
        continue;
      }
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.z += puff.vz * dt;
      puff.size = Math.max(0.1, puff.size + puff.grow * dt);
    }
    const ground = this.shards.length ? player.getRenderPose().height + 0.03 : 0;
    for (let i = 0; i < this.shards.length; i++) {
      const shard = this.shards[i];
      shard.age += dt;
      if (shard.y <= ground && shard.vy <= 0) continue; // lies still
      shard.vy -= 9.8 * dt;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.z += shard.vz * dt;
      shard.angle += shard.spin * dt;
      if (shard.y > ground) continue;
      shard.y = ground;
      shard.vy = shard.vy < -2 ? shard.vy * -0.3 : 0;
      shard.vx *= 0.5;
      shard.vz *= 0.5;
    }
    this.draw();
  }

  /** Blackens the paint and the cabin as the fire goes through them. */
  private tint(): void {
    this.shownSoot = this.soot;
    if (this.soot > 0) {
      for (const material of this.player.bodyMaterials()) if (!this.colors.has(material)) this.colors.set(material, material.color.clone());
    }
    for (const [material, original] of this.colors) material.color.copy(original).lerp(char, this.soot * 0.93);
    if (this.soot === 0) this.colors.clear();
  }

  private draw(): void {
    const glow = this.health <= FLAMES ? (this.health <= 0 ? 0.75 : 0.35) + 0.12 * Math.sin(performance.now() * 0.021) * Math.sin(performance.now() * 0.013) : 0;
    let n = 0;
    if (glow > 0) {
      const pose = this.player.getRenderPose();
      const nose = this.health <= 0 ? 0 : this.player.spec.halfLength * 0.8;
      this.spots.setXYZ(0, pose.x - Math.sin(pose.heading) * nose, pose.height + 0.07, pose.z - Math.cos(pose.heading) * nose);
      this.looks.setXYZW(n++, this.health <= 0 ? this.player.spec.halfLength * 3.4 : 4, glow, 2, 0);
    }
    // Smoke first, so the flames are drawn over it
    for (const kind of [0, 1]) {
      for (const puff of this.puffs) {
        if (puff.kind !== kind || n >= PUFFS) continue;
        this.spots.setXYZ(n, puff.x, puff.y, puff.z);
        this.looks.setXYZW(n++, puff.size, puff.age, puff.kind, puff.turn);
      }
    }
    if (!n) this.looks.setXYZW(0, 0, 0, 0, 0);
    this.puffMesh.geometry.instanceCount = Math.max(1, n);
    this.puffMesh.visible = n > 0;
    this.spots.needsUpdate = this.looks.needsUpdate = n > 0;

    this.shards.forEach((shard, i) => {
      const left = Math.min(1, Math.max(0, (14 - shard.age) / 2));
      matrix.compose(place.set(shard.x, shard.y, shard.z), turn.setFromAxisAngle(shard.axis, shard.angle), scale.copy(shard.size).multiplyScalar(left));
      this.shardMesh.setMatrixAt(i, matrix);
    });
    if (this.shards.length && this.shards.every((shard) => shard.age > 14)) this.shards.length = 0;
    this.shardMesh.count = Math.max(1, this.shards.length);
    this.shardMesh.visible = this.shards.length > 0;
    if (this.shards.length) this.shardMesh.instanceMatrix.needsUpdate = true;
  }
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const scale = new THREE.Vector3();
const bent = new THREE.Vector3();
const turn = new THREE.Quaternion();
const color = new THREE.Color();
const white = new THREE.Color(0xffffff);
const char = new THREE.Color(0x0b0a09);
