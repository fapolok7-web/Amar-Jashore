import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point2D } from '../world/projection';
import type { PhysicsWorld } from './physics';
import type { Casualty, WorldPropsManager } from './worldProps';
import { HAND_BUILT, wheelGeometry } from './trafficModels';
import { repaint, trafficMaterial, windowMaterial } from './trafficPaint';
import { vehicleContactShadow } from './vehicle';

/** The junctions and bends between two places, both ends left out. */
type Router = (from: Point2D, to: Point2D) => Point2D[];
/** The nearest spot on a road, and the two ends of the stretch it is on. */
type RoadFinder = (x: number, z: number) => { x: number; z: number; ends: [Point2D, Point2D] } | null;
interface Obstacle { x: number; z: number; halfL: number; halfW: number }
type Stage = 'coming' | 'fetching' | 'treating' | 'loading' | 'leaving';

const HALF_W = 0.97;
const HALF_L = 2.45;
const CRUISE = 17;
/** How far from the road's end the crew will walk to someone. */
const REACH = 45;

/** One ambulance: called when somebody lies hurt, it drives there by road, its crew carry them in, and it drives off. */
export class AmbulanceService {
  readonly group = new THREE.Group();
  private readonly lights: [THREE.Mesh, THREE.Mesh];
  private readonly turning: { mesh: THREE.Mesh; radius: number }[] = [];
  private body?: RAPIER.RigidBody;
  private stage: Stage | null = null;
  private patient: Casualty | null = null;
  private route: Point2D[] = [];
  private along: number[] = [];
  private at = 0;
  private speed = 0;
  private side = 0;
  private held = 0;
  private timer = 0;
  private called = 0;
  private readonly crew = [{ x: 0, z: 0 }, { x: 0, z: 0 }];

  constructor(private readonly people: WorldPropsManager, private readonly findRoute: Router, private readonly findRoad: RoadFinder,
    private readonly onRoad: (x: number, z: number) => boolean, private readonly physics?: PhysicsWorld) {
    const { body, windows, wheels } = HAND_BUILT.ambulance();
    this.group.name = 'Ambulance';
    this.group.rotation.order = 'YXZ';
    this.group.add(vehicleContactShadow(HALF_W * 2 + 0.6, HALF_L * 2 + 0.7), new THREE.Mesh(repaint(body, 0xf3f5f5), trafficMaterial), new THREE.Mesh(windows, windowMaterial));
    const tyre = wheelGeometry('car');
    for (const { x, y, z, radius, width } of wheels) {
      const mesh = new THREE.Mesh(tyre, trafficMaterial);
      mesh.position.set(x, y, z);
      mesh.scale.set(width, radius, radius);
      this.group.add(mesh);
      this.turning.push({ mesh, radius });
    }
    const lens = new THREE.BoxGeometry(0.56, 0.13, 0.24);
    this.lights = [0x2f6dff, 0xff2222].map((color, i) => {
      const mesh = new THREE.Mesh(lens, new THREE.MeshBasicMaterial({ color }));
      mesh.position.set(i ? 0.33 : -0.33, 2.27, -0.86);
      this.group.add(mesh);
      return mesh;
    }) as unknown as [THREE.Mesh, THREE.Mesh];
    this.group.visible = false;
  }

  get active(): boolean {
    return this.stage !== null;
  }

  /** Where it is, for the traffic to make way; null when there is none about. */
  get presence(): (Obstacle & { yaw: number; hurried: boolean }) | null {
    if (!this.stage) return null;
    const { position, rotation } = this.group;
    return { x: position.x, z: position.z, halfL: HALF_L, halfW: HALF_W, yaw: rotation.y, hurried: this.stage === 'coming' || this.stage === 'leaving' };
  }

  /** Loudness of the siren where the listener stands, 0 when it is off. */
  siren(x: number, z: number): number {
    if (this.stage !== 'coming' && this.stage !== 'leaving') return 0;
    const far = Math.hypot(this.group.position.x - x, this.group.position.z - z);
    return Math.max(0, 1 / (1 + far / 22) - 0.08);
  }

  reset(): void {
    if (this.patient) this.people.letUp(this.patient);
    this.patient = null;
    this.stage = null;
    this.called = 0;
    this.group.visible = false;
    this.people.hideCrew();
    if (this.body) this.physics?.removeMover(this.body);
    this.body = undefined;
  }

  update(dt: number, time: number, x: number, z: number, heading: number, others: readonly Obstacle[]): void {
    if (!this.stage) {
      const hurt = this.people.casualty(x, z, 120);
      if (!hurt) { this.called = 0; return; }
      this.called += dt;
      if (this.called > 3) {
        this.called = 0.01;
        if (!this.setOut(hurt, x, z, heading)) this.people.letUp(hurt);
      }
      return;
    }
    const { position } = this.group;
    const blink = Math.floor(time * 7) % 2;
    this.lights[0].visible = blink === 0;
    this.lights[1].visible = blink === 1;
    if (Math.hypot(position.x - x, position.z - z) > 320) { this.reset(); return; }
    if (this.patient && !this.people.isDown(this.patient)) this.patient = null;

    switch (this.stage) {
      case 'coming': {
        const arrived = this.drive(dt, others, 1.5);
        const near = this.patient && Math.hypot(position.x - this.patient.x, position.z - this.patient.z) < REACH;
        if (!this.patient) this.leave();
        else if (arrived || (this.held > 4 && near)) this.unload();
        else if (this.held > 25) this.reset();
        break;
      }
      case 'fetching': {
        if (!this.patient) { this.leave(); break; }
        const { x: px, z: pz } = this.patient;
        const spots = [{ x: px + 0.75, z: pz + 0.2 }, { x: px - 0.75, z: pz - 0.2 }];
        const there = this.crew.map((medic, i) => this.walk(medic, i, spots[i], 3.6, dt));
        this.timer += dt;
        if (there.every(Boolean) || this.timer > 25) { this.timer = 0; this.stage = 'treating'; }
        break;
      }
      case 'treating': {
        if (!this.patient) { this.leave(); break; }
        this.timer += dt;
        this.crew.forEach((medic, i) => {
          const [dx, dz] = [this.patient!.x - medic.x, this.patient!.z - medic.z];
          this.people.placeCrew(i, medic.x, medic.z, Math.atan2(-dx, -dz), time * 3, 0.15, 1.05);
        });
        if (this.timer > 2.6) { this.timer = 0; this.stage = 'loading'; }
        break;
      }
      case 'loading': {
        if (!this.patient) { this.leave(); break; }
        // One at the head and one at the feet, with the patient between them
        const [sin, cos] = [Math.sin(this.group.rotation.y), Math.cos(this.group.rotation.y)];
        const door = { x: position.x + sin * (HALF_L + 1.2), z: position.z + cos * (HALF_L + 1.2) };
        const [lead, tail] = this.crew;
        const done = this.walk(lead, 0, door, 2.3, dt, -0.75);
        const [dx, dz] = [lead.x - tail.x, lead.z - tail.z];
        const gap = Math.hypot(dx, dz) || 1;
        this.walk(tail, 1, { x: lead.x - dx / gap * 1.9, z: lead.z - dz / gap * 1.9 }, 3, dt, -0.75);
        this.people.carry(this.patient, (lead.x + tail.x) / 2, 0.95, (lead.z + tail.z) / 2, Math.atan2(dx, dz));
        this.timer += dt;
        if (!done && this.timer < 30) break;
        this.people.takeAway(this.patient);
        this.patient = null;
        const next = this.people.casualty(position.x, position.z, REACH);
        if (next) {
          this.patient = next;
          this.timer = 0;
          this.stage = 'fetching';
        } else this.leave();
        break;
      }
      case 'leaving': {
        const gone = this.drive(dt, others, 0);
        const far = Math.hypot(position.x - x, position.z - z);
        const behind = (position.x - x) * Math.sin(heading) + (position.z - z) * Math.cos(heading) > 0;
        if (far > 210 || (far > 120 && behind) || (gone && far > 60) || this.held > 40) this.reset();
        else if (gone) this.leave();
        break;
      }
    }
  }

  /** Picks a road to come by: not from right in front of the player, and not from too far off. */
  private setOut(hurt: Casualty, x: number, z: number, heading: number): boolean {
    const stop = this.findRoad(hurt.x, hurt.z);
    if (!stop || Math.hypot(stop.x - hurt.x, stop.z - hurt.z) > REACH) return false;
    let best: { points: Point2D[]; length: number; score: number } | undefined;
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * Math.PI * 2;
      const points = tidy(this.findRoute({ x: hurt.x + Math.sin(angle) * 170, z: hurt.z + Math.cos(angle) * 170 }, stop.ends[0]));
      // The last stretch only as far as the spot itself, from whichever end it comes
      const before = points[points.length - 2];
      if (before && Math.hypot(before.x - stop.ends[1].x, before.z - stop.ends[1].z) < 1) points.pop();
      points.push({ x: stop.x, z: stop.z });
      const length = lengthOf(points);
      if (points.length < 2 || length < 70 || length > 620) continue;
      const [dx, dz] = [points[0].x - x, points[0].z - z];
      const seen = -(dx * Math.sin(heading) + dz * Math.cos(heading)) > 0 ? Math.max(0, 150 - Math.hypot(dx, dz)) * 4 : Math.max(0, 60 - Math.hypot(dx, dz)) * 6;
      const score = length + seen;
      if (!best || score < best.score) best = { points, length, score };
    }
    if (!best) return false;
    this.patient = hurt;
    this.follow(best.points);
    this.stage = 'coming';
    this.speed = 9;
    const [a, b] = this.route;
    this.group.position.set(a.x, 0.05, a.z);
    this.group.rotation.set(0, Math.atan2(a.x - b.x, a.z - b.z), 0);
    this.group.visible = true;
    this.body = this.physics?.createMover(HALF_W, 1.05, HALF_L);
    return true;
  }

  private follow(points: Point2D[]): void {
    this.route = points;
    this.along = [0];
    for (let i = 1; i < points.length; i++) this.along.push(this.along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
    this.at = this.held = this.side = 0;
  }

  /** The place on the route `at` metres along, and which way it runs there. */
  private pointAt(at: number): { x: number; z: number; dx: number; dz: number } {
    const { route, along } = this;
    let i = 1;
    while (i < along.length - 1 && along[i] < at) i++;
    const [a, b] = [route[i - 1], route[i]];
    const length = along[i] - along[i - 1] || 1;
    const [dx, dz] = [(b.x - a.x) / length, (b.z - a.z) / length];
    const t = Math.min(length, Math.max(0, at - along[i - 1]));
    return { x: a.x + dx * t, z: a.z + dz * t, dx, dz };
  }

  /** Follows the route; true once it has stopped `short` metres before the end of it. */
  private drive(dt: number, others: readonly Obstacle[], short: number): boolean {
    const { position, rotation } = this.group;
    const left = this.along[this.along.length - 1] - short - this.at;
    // Slow for the stop and for bends
    const here = this.pointAt(this.at);
    const soon = this.pointAt(this.at + 9);
    const bend = here.dx * soon.dx + here.dz * soon.dz;
    let wanted = Math.min(CRUISE, Math.sqrt(Math.max(0, left) * 2 * 4.5), bend > 0.94 ? CRUISE : bend > 0.6 ? 8 : 5);
    // The middle of the road, or past whatever stands there on the side with room
    const blocked = (side: number, reach: number) => {
      let nearest = Infinity;
      for (const other of others) {
        const [ox, oz] = [other.x - here.x, other.z - here.z];
        const ahead = ox * here.dx + oz * here.dz;
        if (ahead < 0.5 || ahead > reach) continue;
        const off = ox * here.dz - oz * here.dx;
        if (Math.abs(off - side) < other.halfW + HALF_W + 0.25) nearest = Math.min(nearest, ahead - other.halfL - HALF_L);
      }
      return nearest;
    };
    // Over the kerb only when there has been no other way for a while
    const ways = [0, 1.2, -1.2, 2.2, -2.2, 3.4, -3.4].filter((side) => !side || this.held > 5 || this.onRoad(here.x + here.dz * side, here.z - here.dx * side));
    const way = ways.find((side) => blocked(side, 22) === Infinity) ?? ways.reduce((a, b) => (blocked(b, 22) > blocked(a, 22) ? b : a));
    this.side += THREE.MathUtils.clamp(way - this.side, -2.6 * dt, 2.6 * dt);
    const gap = blocked(this.side, 22);
    if (gap < Infinity) wanted = Math.min(wanted, Math.max(0, (gap - 1.2) * 1.1));
    this.held = this.speed < 0.4 && left > 0.6 ? this.held + dt : 0;
    this.speed += THREE.MathUtils.clamp(wanted - this.speed, -9 * dt, 4.5 * dt);
    this.at += this.speed * dt;

    const to = this.pointAt(this.at);
    const [tx, tz] = [to.x + to.dz * this.side, to.z - to.dx * this.side];
    const ease = 1 - Math.exp(-5 * dt);
    const [ox, oz] = [position.x, position.z];
    position.x += (tx - position.x) * ease;
    position.z += (tz - position.z) * ease;
    const [mx, mz] = [position.x - ox, position.z - oz];
    if (Math.hypot(mx, mz) > 0.004) {
      const yaw = Math.atan2(-mx, -mz);
      rotation.y += Math.atan2(Math.sin(yaw - rotation.y), Math.cos(yaw - rotation.y)) * (1 - Math.exp(-7 * dt));
    }
    for (const { mesh, radius } of this.turning) mesh.rotation.x -= Math.hypot(mx, mz) / radius;
    this.pushBody(dt > 0 ? mx / dt : 0, dt > 0 ? mz / dt : 0);
    return left < 0.6 && this.speed < 0.8;
  }

  private pushBody(vx: number, vz: number): void {
    if (!this.body) return;
    const { position, rotation } = this.group;
    const half = rotation.y / 2;
    this.body.setTranslation({ x: position.x, y: 0, z: position.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
    this.body.setLinvel({ x: vx, y: 0, z: vz }, true);
  }

  /** The crew step out of the back. */
  private unload(): void {
    const { position, rotation } = this.group;
    this.speed = 0;
    this.pushBody(0, 0);
    this.timer = 0;
    this.stage = 'fetching';
    const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
    this.crew.forEach((medic, i) => {
      medic.x = position.x + sin * (HALF_L + 0.6) + cos * (i ? 0.5 : -0.5);
      medic.z = position.z + cos * (HALF_L + 0.6) - sin * (i ? 0.5 : -0.5);
    });
  }

  /** Walks one of the crew towards a place, around the ambulance if it is in the way. True once there. */
  private walk(medic: Point2D, i: number, to: Point2D, pace: number, dt: number, arms = 0): boolean {
    let [dx, dz] = [to.x - medic.x, to.z - medic.z];
    const far = Math.hypot(dx, dz);
    if (far > 0.12) {
      const step = Math.min(far, pace * dt);
      dx /= far;
      dz /= far;
      medic.x += dx * step;
      medic.z += dz * step;
      const { position, rotation } = this.group;
      const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
      const [rx, rz] = [medic.x - position.x, medic.z - position.z];
      const across = rx * cos - rz * sin;
      const lengthways = rx * sin + rz * cos;
      if (Math.abs(lengthways) < HALF_L + 0.3 && Math.abs(across) < HALF_W + 0.35) {
        const out = (across < 0 ? -1 : 1) * (HALF_W + 0.35) - across;
        medic.x += cos * out;
        medic.z -= sin * out;
      }
    }
    this.phase += dt * pace * 2.2;
    this.people.placeCrew(i, medic.x, medic.z, Math.atan2(-dx, -dz), this.phase + i * 2, far > 0.12 ? (pace > 3 ? 0.8 : 0.45) : 0, arms);
    return far <= 0.12;
  }
  private phase = 0;

  /** Off to hospital: any road that starts out the way it is facing. */
  private leave(): void {
    const { position, rotation } = this.group;
    this.people.hideCrew();
    this.patient = null;
    this.timer = 0;
    this.stage = 'leaving';
    const facing = { x: -Math.sin(rotation.y), z: -Math.cos(rotation.y) };
    let best: Point2D[] | undefined;
    let score = -Infinity;
    for (let i = -3; i <= 3; i++) {
      const angle = rotation.y + Math.PI + i * 0.5;
      const points = tidy(this.findRoute(position, { x: position.x + Math.sin(angle) * 330, z: position.z + Math.cos(angle) * 330 }));
      if (points.length < 2) continue;
      const onward = pastStart(points, position);
      const away = Math.hypot(onward[0].x - position.x, onward[0].z - position.z) || 1;
      const ahead = ((onward[0].x - position.x) * facing.x + (onward[0].z - position.z) * facing.z) / away;
      const worth = ahead * 200 + Math.min(300, lengthOf(onward));
      if (worth > score) { score = worth; best = [{ x: position.x, z: position.z }, ...onward]; }
    }
    if (!best) { this.reset(); return; }
    this.speed = 0;
    this.follow(tidy(best));
  }
}

/** Leaves out the ends the router adds off the road, and points on top of one another. */
function tidy(points: Point2D[]): Point2D[] {
  return points.filter((point, i) => !i || Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z) > 0.5);
}

/** Without the first points if they are closer than a car's length, or lie back along the road it already stands on. */
function pastStart(points: Point2D[], from: Point2D): Point2D[] {
  let i = 0;
  while (i < points.length - 1) {
    const [a, b] = [points[i], points[i + 1]];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.min(1, Math.max(0, ((from.x - a.x) * dx + (from.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(a.x + dx * t - from.x, a.z + dz * t - from.z) > 5) break;
    i++;
  }
  return points.slice(i);
}

function lengthOf(points: Point2D[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return length;
}
