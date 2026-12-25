import * as THREE from 'three';
import type { Point2D } from '../world/projection';

/** The strip a jet starts from and can land on without harm. */
export interface Runway { a: Point2D; b: Point2D; width: number }

export interface FlightInput {
  /** The engine lever moves up (1) or down (-1) and stays where it is let go. */
  throttle: number;
  steer: number; // -1 (right) .. +1 (left)
  /** +1 pulls the nose up, -1 pushes it down. */
  pitch: number;
  /** Wheel brakes on the ground, air brake in the air. */
  brake: boolean;
}

export type FlightEvent = 'airborne' | 'landed' | 'hard' | 'crash';

const GRAVITY = 9.81;
/** Below this speed (m/s) the wings no longer carry the whole aircraft and it settles towards the ground. */
export const STALL_SPEED = 58;
export const TAKEOFF_SPEED = 66;
/** Metres above the ground; higher up the city would only be haze. */
export const CEILING = 600;
/** Wheels stay up above this speed; coming in faster means landing on the belly. */
const GEAR_SPEED = 128;

const clamp = THREE.MathUtils.clamp;
const approach = (value: number, target: number, rate: number, dt: number) => value + (target - value) * (1 - Math.exp(-rate * dt));

export function runwaySpot(runway: Runway): { x: number; z: number; heading: number; length: number } {
  const [dx, dz] = [runway.b.x - runway.a.x, runway.b.z - runway.a.z];
  const length = Math.hypot(dx, dz);
  return { x: runway.a.x + dx / length * 45, z: runway.a.z + dz / length * 45, heading: Math.atan2(-dx, -dz), length };
}

export function onRunway({ a, b, width }: Runway, x: number, z: number, margin = 0): boolean {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const length = Math.hypot(dx, dz);
  const along = ((x - a.x) * dx + (z - a.z) * dz) / length;
  const across = Math.abs((x - a.x) * dz - (z - a.z) * dx) / length;
  return along > -margin && along < length + margin && across < width / 2 + margin;
}

/**
 * How a jet flies, kept simple enough for a keyboard or two thumbs: the stick asks for an attitude rather than a rate,
 * so letting go brings the wings and the nose level again.
 */
export class FlightModel {
  /** Metres between the wheels and the ground. */
  altitude = 0;
  pitch = 0;
  bank = 0;
  /** Engine lever, 0..1. The afterburner lights near the top. */
  lever = 0;
  climb = 0;
  gearDown = true;
  onGround = true;
  stalled = false;
  yawRate = 0;
  wrecked = false;
  /** Set outside the map: steers back towards this point until inside again. */
  home: Point2D | null = null;
  private events: FlightEvent[] = [];

  constructor(private readonly topSpeed: number, private readonly thrust: number) {}

  reset(): void {
    this.altitude = this.pitch = this.bank = this.lever = this.climb = this.yawRate = 0;
    this.gearDown = this.onGround = true;
    this.stalled = this.wrecked = false;
    this.home = null;
    this.events = [];
  }

  takeEvents(): FlightEvent[] {
    if (!this.events.length) return this.events;
    const events = this.events;
    this.events = [];
    return events;
  }

  crash(): void {
    if (this.wrecked) return;
    this.wrecked = true;
    this.lever = 0;
    this.events.push('crash');
  }

  /** Returns the new airspeed (m/s) for this step. `power` is the share of thrust a damaged engine has left. */
  step(input: FlightInput, dt: number, speed: number, place: { x: number; z: number; heading: number; smooth: boolean; roof?: number }, power: number): number {
    if (this.wrecked) return this.tumble(speed, dt, place.roof ?? 0);
    let { steer, pitch: stick } = input;
    const lowering = input.throttle < -0.05;
    if (input.throttle > 0.05) this.lever = Math.min(1, this.lever + dt * input.throttle / 1.3);
    else if (lowering) this.lever = Math.max(0, this.lever + dt * input.throttle / 1.1);
    const braking = input.brake || (lowering && this.lever === 0);

    const drag = this.thrust * (speed / this.topSpeed) ** 2;
    speed += (this.lever * this.thrust * power - drag - GRAVITY * 0.45 * Math.sin(this.pitch)) * dt;
    if (braking) speed -= (this.onGround ? 9 : speed > STALL_SPEED ? 8 : 0) * dt;

    if (this.onGround) {
      speed = Math.max(0, speed - (place.smooth ? 0.25 : 2.6) * Math.min(1, speed) * dt);
      const lock = 0.62 / (1 + speed / 11);
      const limit = 4.5 / Math.max(speed, 1);
      this.yawRate = approach(this.yawRate, clamp(speed * Math.tan(steer * lock) / 7, -limit, limit), 6, dt);
      const raise = stick > 0 ? 0.19 * THREE.MathUtils.smoothstep(speed, STALL_SPEED - 8, TAKEOFF_SPEED) : 0;
      this.pitch = approach(this.pitch, raise, 3, dt);
      this.bank = approach(this.bank, 0, 6, dt);
      this.altitude = this.climb = 0;
      this.stalled = false;
      if (speed >= TAKEOFF_SPEED && this.pitch > 0.09) {
        this.onGround = false;
        this.climb = 1.5;
        this.altitude = 0.05;
        this.events.push('airborne');
      }
      return speed;
    }

    if (this.home) {
      const wanted = Math.atan2(-(this.home.x - place.x), -(this.home.z - place.z));
      steer = clamp(Math.atan2(Math.sin(wanted - place.heading), Math.cos(wanted - place.heading)) * 1.6, -1, 1);
    }
    const lift = Math.min(1, (speed / STALL_SPEED) ** 2);
    this.stalled = speed < STALL_SPEED;
    let attitude = stick > 0 ? stick * 0.62 : stick * 0.52;
    attitude = Math.min(attitude, (CEILING - this.altitude) / 170);
    // Slow enough to land, the nose comes up by itself as the ground gets near
    if (speed < GEAR_SPEED) attitude = Math.max(attitude, -Math.max(0.055, (this.altitude - 6) / 130));
    if (this.stalled) attitude = Math.min(attitude, 0.1 - (1 - lift) * 0.5);
    this.pitch += clamp((attitude - this.pitch) * 2.2, -0.75, 0.75) * dt;
    // Close to the ground the wings may only dip a little
    const lean = THREE.MathUtils.lerp(0.16, 1.08, THREE.MathUtils.smoothstep(this.altitude, 3, 40));
    this.bank += clamp((steer * lean - this.bank) * 3, -1.9, 1.9) * dt;
    this.yawRate = GRAVITY * Math.tan(this.bank) / Math.max(speed, 60) * 2.7;

    const sinking = (1 - lift) * 13;
    this.climb = approach(this.climb, speed * Math.sin(this.pitch) - sinking, 2.6, dt);
    this.altitude += this.climb * dt;
    if (this.gearDown ? this.altitude > 9 && this.climb > 2 : this.altitude < 130 && this.climb < 1 && speed < GEAR_SPEED) this.gearDown = !this.gearDown;
    else if (this.gearDown && speed > GEAR_SPEED + 12) this.gearDown = false;

    if (this.altitude <= 0) {
      const sink = -this.climb;
      this.altitude = 0;
      if (!this.gearDown || sink > 11 || Math.abs(this.bank) > 0.42 || this.pitch < -0.2) this.crash();
      else {
        this.onGround = true;
        this.climb = 0;
        this.events.push(sink > 6 ? 'hard' : 'landed');
      }
    }
    return speed;
  }

  /** Out of control: falls to the ground or onto the roof below, then slides to a stop. */
  private tumble(speed: number, dt: number, floor: number): number {
    this.onGround = this.altitude <= floor + 0.01;
    if (this.onGround) {
      this.climb = 0;
      this.pitch = approach(this.pitch, 0.03, 5, dt);
      this.bank = approach(this.bank, 0.12, 5, dt);
      this.yawRate = approach(this.yawRate, 0, 2, dt);
      return Math.max(0, speed - 26 * dt);
    }
    this.climb -= GRAVITY * 1.6 * dt;
    this.altitude = Math.max(floor, this.altitude + this.climb * dt);
    this.pitch = approach(this.pitch, -0.7, 1.2, dt);
    this.bank += 1.4 * dt;
    return Math.max(0, speed - 9 * dt);
  }
}

const flameTexture = (): THREE.Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, 'rgb(0,0,0)');
  fade.addColorStop(0.45, 'rgb(90,34,12)');
  fade.addColorStop(0.8, 'rgb(230,130,60)');
  fade.addColorStop(1, 'rgb(190,200,255)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 32, 128);
  // Shock diamonds
  for (let i = 0; i < 5; i++) {
    const glow = ctx.createRadialGradient(16, 116 - i * 19, 1, 16, 116 - i * 19, 9);
    glow.addColorStop(0, `rgba(255,240,220,${0.75 - i * 0.13})`);
    glow.addColorStop(1, 'rgba(255,240,220,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 100 - i * 19, 32, 32);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

let flameParts: { cone: THREE.BufferGeometry; disc: THREE.BufferGeometry; plume: THREE.MeshBasicMaterial; heat: THREE.MeshBasicMaterial } | undefined;
/** Centre of the right-hand nozzle in the aircraft's own metres; the left one mirrors it. */
const NOZZLE = { x: 0.98, y: 1.93, z: 7.05, radius: 0.5 };

/** Glowing nozzles and the afterburner behind them. */
export function buildAfterburners(): THREE.Group {
  if (!flameParts) {
    const cone = new THREE.CylinderGeometry(0.12, 1, 1, 20, 1, true);
    cone.rotateX(Math.PI / 2); // narrow end towards +Z, behind the aircraft
    cone.translate(0, 0, 0.5);
    const options = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide };
    flameParts = {
      cone, disc: new THREE.CircleGeometry(1, 20),
      plume: new THREE.MeshBasicMaterial({ ...options, map: flameTexture() }),
      heat: new THREE.MeshBasicMaterial({ ...options, color: 0xff6a22 }),
    };
  }
  const group = new THREE.Group();
  group.name = 'Afterburners';
  for (const side of [-1, 1]) {
    const nozzle = new THREE.Group();
    nozzle.position.set(NOZZLE.x * side, NOZZLE.y, NOZZLE.z);
    const plume = new THREE.Mesh(flameParts.cone, flameParts.plume);
    const heat = new THREE.Mesh(flameParts.disc, flameParts.heat);
    heat.scale.setScalar(NOZZLE.radius);
    heat.position.z = -0.35;
    nozzle.add(plume, heat);
    group.add(nozzle);
  }
  return group;
}

/** The gunsight's glass plate: one looks through it. */
const sightGlass = new THREE.MeshBasicMaterial({ color: 0x38ff7a, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide });

/** Shows the moving pieces of a loaded aircraft model: wheels, bay doors, canopy and engine flames. */
export class JetRig {
  private readonly parts = new Map<string, THREE.Object3D>();
  private readonly flames: THREE.Object3D[];

  constructor(readonly body: THREE.Object3D) {
    body.traverse((object) => { if (object.userData.part) this.parts.set(object.userData.part, object); });
    const sight = this.parts.get('object_10');
    if (sight instanceof THREE.Mesh) sight.material = sightGlass;
    this.flames = body.getObjectByName('Afterburners')?.children ?? [];
    this.show(true, 0, 0);
  }

  show(gearDown: boolean, lever: number, time: number): void {
    const set = (name: string, visible: boolean) => { const part = this.parts.get(name); if (part) part.visible = visible; };
    set('gear', gearDown);
    set('gearlamps', gearDown);
    set('bays', !gearDown);
    const burn = THREE.MathUtils.smoothstep(lever, 0.72, 1);
    const flicker = 1 + 0.07 * Math.sin(time * 71) + 0.05 * Math.sin(time * 113);
    for (const nozzle of this.flames) {
      const [plume, heat] = nozzle.children;
      plume.visible = burn > 0.01;
      plume.scale.set(NOZZLE.radius * (0.7 + burn * 0.25), NOZZLE.radius * (0.7 + burn * 0.25), (0.6 + burn * 4.6) * flicker);
      heat.scale.setScalar(NOZZLE.radius * (0.35 + 0.65 * Math.min(1, lever * 1.4)) * flicker);
      heat.visible = lever > 0.03;
    }
  }

  /** From the pilot's seat the tinted canopy would only darken the view. */
  setSeated(seated: boolean): void {
    const canopy = this.parts.get('canopy');
    if (canopy) canopy.visible = !seated;
  }
}
