import * as THREE from 'three';

/** Driver's seat of a loaded 3D model: the camera rides on the sprung body and looks out of the real cabin. */
export interface CockpitMount {
  body: THREE.Object3D;
  eye: readonly [number, number, number];
  /** Resting downward tilt of the head (radians). */
  tilt: number;
  fov: number;
}

export interface CameraMount {
  hoodHeight?: number;
  hoodForward?: number;
  cockpit?: CockpitMount | null;
  /** Aircraft: the view from the tip of the nose. */
  nose?: CockpitMount | null;
}

/** 0 = chase far, 1 = chase close, 2 = elevated overview, 3 = driver's seat, 4 = bonnet. */
export const CAMERA_MODES = 5;
const COCKPIT = 3;
const HOOD = 4;
const PIVOT_Y = 1.2;

export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  mode = 0;
  private currentPos = new THREE.Vector3(0, 12, 20);
  private currentLook = new THREE.Vector3(0, 1, 0);
  private currentFov = 58;
  private orbitAngle = 0;
  private readonly anchor = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();
  private readonly targetLook = new THREE.Vector3();
  private readonly headTurn = new THREE.Quaternion();
  private readonly headEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private obstruction?: (x: number, y: number, z: number) => boolean;

  /** Free look: what the player asked for, and the smoothed value actually shown. */
  private wantYaw = 0;
  private wantPitch = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private zoom = 1;
  private idleTime = 0;
  /** True while the pointer is held down; keeps the view from drifting back. */
  looking = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.35, 1800);
  }

  toggleMode(): number {
    this.mode = (this.mode + 1) % CAMERA_MODES;
    this.resetLook();
    return this.mode;
  }

  /** Turns the view by a pointer movement in pixels: a full circle around the car, or the driver's head inside it. */
  look(dx: number, dy: number): void {
    const inside = this.mode >= COCKPIT;
    this.wantYaw -= dx * (inside ? 0.0042 : 0.0062);
    this.wantPitch += dy * (inside ? 0.0034 : 0.0045);
    this.wantPitch = THREE.MathUtils.clamp(this.wantPitch, inside ? -0.75 : -0.42, inside ? 0.85 : 1.05);
    this.idleTime = 0;
  }

  zoomBy(wheelDelta: number): void {
    const limit = this.mode >= COCKPIT ? 1.3 : 2;
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(wheelDelta * 0.0011), 0.6, limit);
  }

  resetLook(): void {
    this.wantYaw = this.wantPitch = this.lookYaw = this.lookPitch = 0;
    this.zoom = 1;
  }

  setObstructionTest(test: (x: number, y: number, z: number) => boolean): void {
    this.obstruction = test;
  }

  private clearCamera(x: number, z: number, position: THREE.Vector3): void {
    if (!this.obstruction || this.mode >= COCKPIT) return;
    this.anchor.set(x, 1.28, z);
    const length = this.anchor.distanceTo(position);
    const steps = Math.max(2, Math.ceil(length / 0.76));
    for (let i = 2; i <= steps; i++) {
      this.probe.lerpVectors(this.anchor, position, i / steps);
      if (!this.obstruction(this.probe.x, this.probe.y, this.probe.z)) continue;
      position.lerpVectors(this.anchor, position, (i - 1.1) / steps);
      return;
    }
  }

  private getOffsets(
    distScale: number,
    mount?: CameraMount,
  ): { dist: number; height: number; lookAhead: number; lookY: number } {
    const scale = distScale * this.zoom;
    if (this.mode === 1) {
      return { dist: 6.8 * scale, height: 3.1 * scale, lookAhead: 9, lookY: PIVOT_Y };
    }
    if (this.mode === 2) {
      return { dist: 16.5 * scale, height: 11.5 * scale, lookAhead: 10, lookY: PIVOT_Y };
    }
    if (this.mode >= COCKPIT) {
      const hoodHeight = mount?.hoodHeight ?? 1.16;
      const hoodForward = mount?.hoodForward ?? 0.96;
      return {
        dist: -hoodForward,
        height: hoodHeight,
        lookAhead: 18,
        lookY: hoodHeight - 0.14,
      };
    }
    return { dist: 8.4 * scale, height: 3.45 * scale, lookAhead: 7.2, lookY: PIVOT_Y };
  }

  private applyLens(speedKmh: number, dt: number, near: number, seatFov: number): void {
    const inside = this.mode === COCKPIT;
    const baseFov = this.mode === 2 ? 54 : inside ? seatFov * this.zoom : this.mode === HOOD ? 64 * this.zoom : 58;
    const speedNorm = THREE.MathUtils.clamp((speedKmh - 32) / 168, 0, 1);
    const boost = this.mode === 2 ? 1.5 : this.mode >= COCKPIT ? 2.0 : 3.0;
    const targetFov = baseFov + speedNorm * boost;
    const alpha = dt > 0 ? 1 - Math.exp(-6.5 * dt) : 1;
    this.currentFov += (targetFov - this.currentFov) * alpha;
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05 || this.camera.near !== near) {
      this.camera.fov = this.currentFov;
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Writes the wanted camera position and look point for the current free-look angles. */
  private aim(x: number, z: number, heading: number, distScale: number, mount?: CameraMount): void {
    const { dist, height, lookAhead, lookY } = this.getOffsets(distScale, mount);
    const angle = heading + this.lookYaw;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    if (this.mode >= COCKPIT) {
      this.targetPos.set(x + Math.sin(heading) * dist, height, z + Math.cos(heading) * dist);
      this.targetLook.set(
        this.targetPos.x - sin * lookAhead,
        lookY - Math.tan(this.lookPitch) * lookAhead,
        this.targetPos.z - cos * lookAhead,
      );
      return;
    }
    const rise = Math.atan2(height - PIVOT_Y, dist);
    const elevation = THREE.MathUtils.clamp(rise + this.lookPitch, -0.03, 1.45);
    const radius = Math.hypot(dist, height - PIVOT_Y);
    const flat = Math.cos(elevation);
    this.targetPos.set(x + sin * radius * flat, PIVOT_Y + radius * Math.sin(elevation), z + cos * radius * flat);
    // Looking down from above keeps the car centred instead of the road ahead of it
    const ahead = lookAhead * Math.min(1, flat / Math.cos(rise)) * Math.max(0.12, Math.cos(this.lookYaw * 0.5) ** 2);
    this.targetLook.set(x - sin * ahead, lookY, z - cos * ahead);
  }

  private updateLook(dt: number, speedKmh: number): void {
    this.idleTime = this.looking ? 0 : this.idleTime + dt;
    if (this.idleTime > 2.4 && speedKmh > 10) {
      // Back behind the wheel once the player lets go and drives on
      this.wantYaw -= Math.round(this.wantYaw / (Math.PI * 2)) * Math.PI * 2;
      this.lookYaw -= Math.round((this.lookYaw - this.wantYaw) / (Math.PI * 2)) * Math.PI * 2;
      const keep = Math.exp(-2.6 * dt);
      this.wantYaw *= keep;
      this.wantPitch *= keep;
    }
    const alpha = dt > 0 ? 1 - Math.exp(-18 * dt) : 0;
    this.lookYaw += (this.wantYaw - this.lookYaw) * alpha;
    this.lookPitch += (this.wantPitch - this.lookPitch) * alpha;
  }

  private rideCockpit(mount: CockpitMount): void {
    mount.body.updateWorldMatrix(true, false);
    this.camera.position.set(...mount.eye);
    // Turning to look back also moves the head towards the middle of the car, clear of the seat
    const turn = Math.min(1, Math.abs(this.lookYaw) / Math.PI);
    this.camera.position.x -= Math.sign(mount.eye[0]) * turn * 0.16;
    this.camera.position.applyMatrix4(mount.body.matrixWorld);
    mount.body.getWorldQuaternion(this.camera.quaternion);
    this.headEuler.set(-mount.tilt - this.lookPitch, this.lookYaw, 0);
    this.camera.quaternion.multiply(this.headTurn.setFromEuler(this.headEuler));
  }

  snapToVehicle(
    x: number,
    z: number,
    heading: number,
    distScale: number,
    mount?: CameraMount,
  ): void {
    this.resetLook();
    this.aim(x, z, heading, distScale, mount);
    this.currentPos.copy(this.targetPos);
    this.clearCamera(x, z, this.currentPos);
    this.currentLook.copy(this.targetLook);
    this.place(mount, 0, 0);
  }

  updateChase(
    x: number,
    z: number,
    heading: number,
    distScale: number,
    dt: number,
    speedKmh = 0,
    mount?: CameraMount,
  ): void {
    const previousYaw = this.lookYaw;
    this.updateLook(dt, speedKmh);
    if (this.mode < COCKPIT && this.lookYaw !== previousYaw) {
      // Swing the smoothed camera along the circle so a fast spin never cuts through the car
      this.spin(this.currentPos, x, z, this.lookYaw - previousYaw);
      this.spin(this.currentLook, x, z, this.lookYaw - previousYaw);
    }
    this.aim(x, z, heading, distScale, mount);

    // Bonnet view locks tightly to the cowl; chase camera also stays tight at high speed
    const followRate = this.mode >= COCKPIT ? 32 : 14.5;
    const alpha = dt > 0 ? 1 - Math.exp(-followRate * dt) : 1;
    this.currentPos.lerp(this.targetPos, alpha);
    this.clearCamera(x, z, this.currentPos);
    this.currentLook.lerp(this.targetLook, alpha);
    this.place(mount, speedKmh, dt);
  }

  private flightYaw = 0;
  private flightRise = 0;
  private flightLean = 0;

  /** Follows an aircraft: behind its tail at any height, or rigidly with the pilot's head. */
  updateFlight(
    at: THREE.Vector3, attitude: { heading: number; pitch: number; bank: number }, distScale: number, dt: number,
    speedKmh: number, mount: CameraMount,
  ): void {
    this.updateLook(dt, speedKmh);
    const seat = this.mode === COCKPIT ? mount.cockpit : this.mode === HOOD ? mount.nose : null;
    // dt 0 jumps straight to the aircraft
    const alpha = dt > 0 ? 1 - Math.exp(-4.2 * dt) : 1;
    this.flightYaw += Math.atan2(Math.sin(attitude.heading - this.flightYaw), Math.cos(attitude.heading - this.flightYaw)) * alpha;
    this.flightRise += (attitude.pitch - this.flightRise) * alpha;
    this.flightLean += (attitude.bank - this.flightLean) * alpha;
    if (seat) {
      this.rideCockpit(seat);
      this.applyLens(speedKmh, dt, 0.12, seat.fov);
      return;
    }
    const [dist, height] = this.mode === 1 ? [16, 3.6] : this.mode === 2 ? [32, 15] : [23, 5.6];
    const reach = Math.hypot(dist, height) * distScale * this.zoom;
    const rise = THREE.MathUtils.clamp(Math.atan2(height, dist) - this.flightRise * 0.75 + this.lookPitch, -1.2, 1.45);
    const yaw = this.flightYaw + this.lookYaw;
    const flat = Math.cos(rise) * reach;
    this.targetLook.set(at.x, at.y + 2.4, at.z);
    this.targetPos.set(at.x + Math.sin(yaw) * flat, Math.max(0.9, at.y + 2.4 + Math.sin(rise) * reach), at.z + Math.cos(yaw) * flat);
    this.camera.position.copy(this.targetPos);
    this.currentPos.copy(this.targetPos);
    this.camera.lookAt(this.targetLook);
    this.camera.rotateZ(this.flightLean * 0.22 * Math.cos(this.lookYaw));
    this.applyLens(speedKmh, dt, 0.5, 66);
  }

  private spin(point: THREE.Vector3, x: number, z: number, angle: number): void {
    const dx = point.x - x;
    const dz = point.z - z;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    point.x = x + dx * cos + dz * sin;
    point.z = z - dx * sin + dz * cos;
  }

  private place(mount: CameraMount | undefined, speedKmh: number, dt: number): void {
    const seated = this.mode === COCKPIT && mount?.cockpit;
    if (seated) {
      this.rideCockpit(seated);
    } else {
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
    }
    this.applyLens(speedKmh, dt, seated ? 0.08 : 0.35, seated ? seated.fov : 66);
  }

  updateHomeOrbit(centerX: number, centerZ: number, dt: number): void {
    this.orbitAngle += dt * 0.085;
    const radius = 520;
    this.camera.position.set(
      centerX + Math.cos(this.orbitAngle) * radius,
      260,
      centerZ + Math.sin(this.orbitAngle) * radius,
    );
    this.camera.lookAt(centerX, 0, centerZ);
    if (Math.abs(this.camera.fov - 58) > 0.1) {
      this.currentFov = 58;
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    }
  }
}
