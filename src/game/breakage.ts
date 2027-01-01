import * as THREE from 'three';
import type { NearbyModels, Placed } from '../world/instances';
import type { Obstacle, ObstacleIndex } from '../world/obstacles';
import type { Point2D } from '../world/projection';
import { TREE_SHAPE } from '../world/foliage';
import type { PhysicsWorld } from './physics';
import type { PlayerVehicle } from './vehicle';
import { STUMP, type TreePoint, type WorldPropsManager } from './worldProps';

/** Trunks up to this radius snap like a pole; thicker ones shake, lose leaves, bend, and only break under a hard blow. */
const THIN = 0.21;
/** Slower than this a car just stops against things, m/s. */
const GENTLE = 4;
const LEAVES = 260;
/** Wrecked stalls and poles lying about before the oldest is cleared away. */
const KEPT = 14;
/** Out of sight this far away, everything is put right again. */
const MENDED = 330;
const GREENS = [0x6d9a3e, 0x86a84a, 0x9a9a44, 0x55833a];

export type Smash = 'post' | 'tree' | 'stall';

interface Setting {
  player: PlayerVehicle;
  physics: PhysicsWorld;
  obstacles: ObstacleIndex;
  props: WorldPropsManager;
  /** Layers whose posts can be uprooted, and the pools of light under the lamps. */
  standing: readonly THREE.Group[];
  pools: THREE.Group;
  stalls: NearbyModels;
  goods: NearbyModels;
  ground: (x: number, z: number) => number;
  onSmash: (what: Smash, force: number) => void;
}

/** One solid of a stall on its way through the air. */
interface Bit {
  from: number; to: number;
  at: THREE.Vector3; speed: THREE.Vector3; turn: THREE.Quaternion; axis: THREE.Vector3; spin: number;
  /** Half its least thickness, and the side that is thinnest. */
  thin: number; flat: THREE.Vector3; still: boolean;
}
interface Wreck { mesh: THREE.InstancedMesh; rest: Float32Array; bits: Bit[]; age: number; lying: boolean }
interface Piece { mesh: THREE.InstancedMesh; matrix: THREE.Matrix4 }
interface Falling { pieces: Piece[]; x: number; z: number; dirX: number; dirZ: number; angle: number; turning: number; slide: number; gone: number; lying: boolean }
interface Leaf { x: number; y: number; z: number; vx: number; vy: number; vz: number; phase: number; age: number; ground: number }
interface Shaking { tree: TreePoint; time: number; rest: number; swing: number; turning: number }
interface Broken extends Point2D { mend: () => void }

const [m, pose, turnBy] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Quaternion()];
const [v, up, one] = [new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 1, 1)];
const tone = new THREE.Color();

/** What a car does to lamp posts, trees and street stalls. */
export class Breakage {
  readonly group = new THREE.Group();
  private readonly wrecks: Wreck[] = [];
  private readonly falling: Falling[] = [];
  private readonly shaking: Shaking[] = [];
  private readonly leaves: Leaf[] = [];
  private readonly broken: Broken[] = [];
  private readonly hurt = new Map<TreePoint, { damage: number; wait: number }>();
  private readonly leafMesh: THREE.InstancedMesh;
  private readonly stumps: THREE.InstancedMesh;
  private readonly stumpsOf: TreePoint[] = [];

  constructor(private readonly set: Setting) {
    this.group.name = 'Broken things';
    this.leafMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.075), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x1a2410 }), LEAVES);
    for (let i = 0; i < LEAVES; i++) this.leafMesh.setColorAt(i, tone.setHex(GREENS[i % GREENS.length]));
    this.stumps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.94, 1.15, 1, 9).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x8b6b4a }), 24);
    for (const mesh of [this.leafMesh, this.stumps]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  /** Call before each step of the physics: what the car is about to hit gives way, or shakes. */
  meet(step: number): void {
    const { player, obstacles, goods } = this.set;
    if (player.flight) return;
    const { x: vx, z: vz } = player.getVelocity();
    const speed = Math.hypot(vx, vz);
    for (const wound of this.hurt.values()) wound.wait -= step;
    if (speed < 2) return;
    const here = player.getPosition();
    const { halfWidth, halfLength } = player.spec;
    const [sin, cos] = [Math.sin(player.heading), Math.cos(player.heading)];
    const reach = speed * step * 1.6 + 0.14;
    /** How fast the car closes in on something round that it is about to touch; 0 if it is not. */
    const closing = (x: number, z: number, radius: number): number => {
      const [dx, dz] = [x - here.x, z - here.z];
      const [side, along] = [dx * cos - dz * sin, dx * sin + dz * cos];
      const [outX, outZ] = [side - THREE.MathUtils.clamp(side, -halfWidth, halfWidth), along - THREE.MathUtils.clamp(along, -halfLength, halfLength)];
      const gap = Math.hypot(outX, outZ);
      if (gap > radius + reach) return 0;
      if (gap < 0.01) return speed;
      return (vx * (outX * cos + outZ * sin) + vz * (-outX * sin + outZ * cos)) / gap;
    };
    for (const item of obstacles.query(here, halfLength + 3)) {
      if (!item.gives) continue;
      let pace = 0;
      if (item.radius) pace = closing(item.x, item.z, item.radius);
      else {
        const [c, s] = [Math.cos(item.yaw), Math.sin(item.yaw)];
        const out = Math.max(0, item.halfW - item.halfD);
        for (const t of [-1, -0.5, 0, 0.5, 1]) pace = Math.max(pace, closing(item.x + c * out * t, item.z - s * out * t, Math.min(item.halfW, item.halfD)));
      }
      if (pace < 2) continue;
      if (item.gives === 'tree') this.meetTree(item, pace, vx / speed, vz / speed);
      else if (pace > GENTLE) this.breakDown(item, pace, vx, vz);
    }
    if (speed > 2.5) {
      for (const item of goods.around(here.x, here.z, halfLength + 2.5)) {
        if (item.scale[1] !== 1) continue; // the step stays
        const [c, s] = [Math.cos(item.yaw), Math.sin(item.yaw)];
        // Goods stand on the local -Z side, in a row along the front
        const hit = [-0.9, 0, 0.9].some((t) => closing(item.x + c * t * item.scale[0] - s * 0.25, item.z - s * t * item.scale[0] - c * 0.25, 0.3) > 1.5);
        if (!hit) continue;
        this.shatter(goods, [item], vx, vz);
        this.noteBroken(item, () => goods.setGone(item, false));
        this.set.props.startle(item);
        this.set.onSmash('stall', speed / 30);
      }
    }
  }

  private noteBroken({ x, z }: Point2D, mend: () => void): void {
    this.broken.push({ x, z, mend });
  }

  private breakDown(item: Obstacle, pace: number, vx: number, vz: number): void {
    const { player, physics, stalls, props, onSmash } = this.set;
    physics.setObstacle(item, false);
    if (item.gives === 'post') {
      const back = this.uproot(item, vx, vz);
      this.noteBroken(item, () => { back(); physics.setObstacle(item, true); });
    } else {
      const whole = item.thing as Placed[];
      this.shatter(stalls, whole, vx, vz);
      this.noteBroken(item, () => { whole.forEach((part) => stalls.setGone(part, false)); physics.setObstacle(item, true); });
      props.startle(item);
    }
    player.slowBy(Math.min(pace * 0.4, 5.5 / player.mass));
    onSmash(item.gives as Smash, pace / 22);
  }

  private meetTree(item: Obstacle, pace: number, dirX: number, dirZ: number): void {
    const { player, physics, onSmash } = this.set;
    const tree = item.thing as TreePoint;
    let wound = this.hurt.get(tree);
    if (wound && wound.wait > 0) return;
    if (!wound) this.hurt.set(tree, wound = { damage: 0, wait: 0 });
    wound.wait = 0.5;
    const thin = item.radius <= THIN;
    const needs = thin ? GENTLE : Math.max(9, (12 + (item.radius - THIN) * 30) / Math.sqrt(player.mass / 1.9) - wound.damage * 0.5);
    if (pace < needs) {
      if (pace < 2.5) return;
      // It holds: the car stops, the tree shakes, sheds leaves and stays a little crooked
      wound.damage += pace;
      const before = tree.lean?.angle ?? 0;
      tree.lean = { angle: before, x: dirX, z: dirZ, fallen: false };
      this.shake({ tree, time: 0, rest: Math.min(0.3, before + pace * (thin ? 0.03 : 0.011)), swing: Math.min(0.12, pace * 0.008), turning: 0 });
      this.shed(tree, Math.min(70, Math.round(8 + pace * 5)), 0);
      onSmash('tree', pace / 40);
      return;
    }
    physics.setObstacle(item, false);
    // Falls ahead of the car; a wide crown well to one side, where it does not hide the road
    const aside = (tree.yaw > Math.PI ? 1 : -1) * (TREE_SHAPE[tree.kind].spread > 3 ? 1.5 : 0.35);
    const [x, z] = [dirX - dirZ * aside, dirZ + dirX * aside];
    const length = Math.hypot(x, z);
    tree.lean = { angle: 0.04, x: x / length, z: z / length, fallen: true };
    this.shake({ tree, time: 0, rest: 1.5, swing: 0, turning: 0.5 + pace * 0.03 });
    this.stumpsOf.push(tree);
    if (this.stumpsOf.length > this.stumps.instanceMatrix.count) this.stumpsOf.shift();
    this.drawStumps();
    this.shed(tree, thin ? 50 : 90, 1);
    this.noteBroken(item, () => {
      tree.lean = undefined;
      this.hurt.delete(tree);
      this.forget(this.stumpsOf, tree);
      this.forget(this.shaking, this.shaking.find((other) => other.tree === tree));
      this.drawStumps();
      this.set.props.moveTree(tree);
      physics.setObstacle(item, true);
    });
    player.slowBy(Math.min(pace * 0.65, (thin ? 8 : 20) / player.mass));
    onSmash('tree', pace / 20);
  }

  private forget<T>(list: T[], item: T | undefined): void {
    const at = item === undefined ? -1 : list.indexOf(item);
    if (at >= 0) list.splice(at, 1);
  }

  private shake(how: Shaking): void {
    this.forget(this.shaking, this.shaking.find(({ tree }) => tree === how.tree));
    this.shaking.push(how);
  }

  private drawStumps(): void {
    this.stumpsOf.forEach((tree, i) => {
      const wide = TREE_SHAPE[tree.kind].trunk * tree.size * 1.1;
      this.stumps.setMatrixAt(i, m.compose(v.set(tree.x, 0, tree.z), turnBy.setFromAxisAngle(up, tree.yaw), new THREE.Vector3(wide, STUMP, wide)));
    });
    this.stumps.count = this.stumpsOf.length;
    this.stumps.instanceMatrix.needsUpdate = true;
  }

  /** Leaves come down from the crown, or along the whole length of a `lying` one. */
  private shed(tree: TreePoint, count: number, lying: number): void {
    const { height, spread } = TREE_SHAPE[tree.kind];
    const ground = this.set.ground(tree.x, tree.z) + 0.02;
    for (let i = 0; i < count; i++) {
      if (this.leaves.length >= LEAVES) this.leaves.shift();
      const [a, r] = [Math.random() * Math.PI * 2, Math.sqrt(Math.random()) * spread * 0.75 * tree.size];
      const along = tree.lean && lying > 1 ? height * tree.size * (0.4 + Math.random() * 0.6) : 0;
      this.leaves.push({
        x: tree.x + Math.cos(a) * r * (along ? 0.5 : 1) + (tree.lean?.x ?? 0) * along, z: tree.z + Math.sin(a) * r * (along ? 0.5 : 1) + (tree.lean?.z ?? 0) * along,
        y: along ? 0.5 + Math.random() * 2.5 : height * tree.size * (0.3 + Math.random() * 0.45),
        vx: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 1.6, vy: along ? 1 + Math.random() * 2 : -Math.random() * 1.5,
        phase: Math.random() * 6, age: 0, ground,
      });
    }
  }

  /** Takes a post and all that hangs on it out of its layers, to fall over. Returns how to put it back. */
  private uproot({ x, z }: Point2D, vx: number, vz: number): () => void {
    const undo: (() => void)[] = [];
    const pieces: Piece[] = [];
    const take = (layer: THREE.Group, wanted: (range: number, y: number) => boolean, keep: boolean) => {
      for (const child of layer.children) {
        const mesh = child as THREE.InstancedMesh;
        const bounds = mesh.boundingSphere;
        if (!bounds || Math.hypot(bounds.center.x - x, bounds.center.z - z) > bounds.radius + 3) continue;
        const { array } = mesh.instanceMatrix;
        for (let i = 0; i < mesh.count; i++) {
          const at = i * 16;
          if (array[at + 15] === 0 || !wanted(Math.hypot(array[at + 12] - x, array[at + 14] - z), array[at + 13])) continue;
          const matrix = new THREE.Matrix4();
          mesh.getMatrixAt(i, matrix);
          if (keep) {
            // Drawn the same way as before, so no new shader has to be built in the middle of a crash
            const piece = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1);
            if (mesh.instanceColor) {
              mesh.getColorAt(i, tone);
              piece.setColorAt(0, tone);
            }
            piece.receiveShadow = mesh.receiveShadow;
            piece.frustumCulled = false;
            pieces.push({ mesh: piece, matrix });
          }
          mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
          mesh.instanceMatrix.needsUpdate = true;
          undo.push(() => {
            mesh.setMatrixAt(i, matrix);
            mesh.instanceMatrix.needsUpdate = true;
          });
        }
      }
    };
    for (const layer of this.set.standing) take(layer, (range, y) => y > 0.3 && (range < 0.3 || (range < 1.05 && y > 2)), true);
    take(this.set.pools, (range) => range < 3, false);
    const speed = Math.hypot(vx, vz) || 1;
    const fall: Falling = { pieces, x, z, dirX: vx / speed, dirZ: vz / speed, angle: 0.03, turning: 0.6 + speed * 0.05, slide: Math.min(7, speed * 0.32), gone: 0, lying: false };
    this.falling.push(fall);
    this.layOut(fall);
    for (const { mesh } of pieces) this.group.add(mesh);
    if (this.falling.length > KEPT) this.clearFallen(this.falling[0]);
    return () => {
      undo.forEach((back) => back());
      this.clearFallen(fall);
    };
  }

  private clearFallen(fall: Falling): void {
    for (const { mesh } of fall.pieces) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.forget(this.falling, fall);
  }

  private layOut({ pieces, x, z, dirX, dirZ, angle, gone }: Falling): void {
    const foot = 0.16;
    turnBy.setFromAxisAngle(v.set(dirZ, 0, -dirX), angle);
    pose.compose(v.set(x + dirX * gone, foot, z + dirZ * gone), turnBy, one).multiply(m.makeTranslation(-x, -foot, -z));
    for (const { mesh, matrix } of pieces) {
      mesh.setMatrixAt(0, m.multiplyMatrices(pose, matrix));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Everything a stall is made of flies apart, the small things furthest. */
  private shatter(layer: NearbyModels, items: readonly Placed[], vx: number, vz: number): void {
    const speed = Math.hypot(vx, vz);
    for (const item of items) {
      layer.setGone(item, true);
      const source = item.model.near.geometry;
      const geometry = source.clone();
      const position = geometry.getAttribute('position') as THREE.BufferAttribute;
      geometry.applyMatrix4(m.compose(v.set(item.x, item.y, item.z), turnBy.setFromAxisAngle(up, item.yaw), new THREE.Vector3(...item.scale)));
      position.setUsage(THREE.DynamicDrawUsage);
      const parts = (source.userData.parts as number[] | undefined) ?? [0];
      const bits = parts.map((from, i): Bit => {
        const to = parts[i + 1] ?? position.count;
        const box = new THREE.Box3();
        for (let k = from; k < to; k++) box.expandByPoint(v.fromBufferAttribute(position, k));
        const size = box.getSize(new THREE.Vector3());
        const big = Math.max(size.x, size.y, size.z);
        const least = Math.min(size.x, size.y, size.z);
        const light = THREE.MathUtils.clamp(1.25 - big * 0.45, 0.3, 1.1);
        const push = 0.35 + light * (0.25 + Math.random() * 0.45);
        return {
          from, to, at: box.getCenter(new THREE.Vector3()),
          speed: new THREE.Vector3(vx * push + (Math.random() - 0.5) * (1.5 + speed * 0.3) * light, 1 + Math.random() * (1.5 + speed * 0.28) * light, vz * push + (Math.random() - 0.5) * (1.5 + speed * 0.3) * light),
          turn: new THREE.Quaternion(), axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: (Math.random() - 0.5) * 16 * light,
          thin: Math.max(0.012, least / 2), flat: new THREE.Vector3(size.x === least ? 1 : 0, size.x !== least && size.y === least ? 1 : 0, size.x !== least && size.y !== least ? 1 : 0), still: false,
        };
      });
      const rest = new Float32Array(position.array);
      for (const { from, to, at } of bits) for (let k = from; k < to; k++) {
        rest[k * 3] -= at.x;
        rest[k * 3 + 1] -= at.y;
        rest[k * 3 + 2] -= at.z;
      }
      const mesh = new THREE.InstancedMesh(geometry, layer.material, 1);
      mesh.setMatrixAt(0, m.identity());
      mesh.setColorAt(0, tone.set(item.tint));
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.wrecks.push({ mesh, rest, bits, age: 0, lying: false });
      if (this.wrecks.length > KEPT) this.clearWreck(this.wrecks[0]);
    }
  }

  private clearWreck(wreck: Wreck): void {
    wreck.mesh.removeFromParent();
    wreck.mesh.geometry.dispose();
    wreck.mesh.dispose();
    this.forget(this.wrecks, wreck);
  }

  private tumble(wreck: Wreck, dt: number): void {
    const position = wreck.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const out = position.array as Float32Array;
    wreck.age += dt;
    wreck.lying = true;
    for (const bit of wreck.bits) {
      if (bit.still) continue;
      wreck.lying = false;
      const { at, speed, turn } = bit;
      speed.y -= 9.8 * dt;
      at.addScaledVector(speed, dt);
      turn.premultiply(turnBy.setFromAxisAngle(bit.axis, bit.spin * dt));
      const floor = at.y < 1 ? this.set.ground(at.x, at.z) + bit.thin : -1;
      if (at.y <= floor) {
        at.y = floor;
        speed.set(speed.x * 0.62, speed.y < -2 ? -speed.y * 0.28 : 0, speed.z * 0.62);
        bit.spin *= 0.5;
        // Settles on its broad side
        v.copy(bit.flat).applyQuaternion(turn);
        turnBy.setFromUnitVectors(v, one.set(0, v.y < 0 ? -1 : 1, 0));
        one.set(1, 1, 1);
        turn.premultiply(turnBy.slerp(still, 0.55));
        if (speed.lengthSq() < 0.05 && Math.abs(v.y) > 0.97) bit.still = true;
      }
      if (wreck.age > 6) bit.still = true;
      for (let k = bit.from * 3; k < bit.to * 3; k += 3) {
        v.set(wreck.rest[k], wreck.rest[k + 1], wreck.rest[k + 2]).applyQuaternion(turn);
        out[k] = v.x + at.x;
        out[k + 1] = v.y + at.y;
        out[k + 2] = v.z + at.z;
      }
    }
    position.needsUpdate = true;
  }

  update(dt: number, x: number, z: number): void {
    for (const wreck of this.wrecks) if (!wreck.lying) this.tumble(wreck, dt);
    for (const fall of this.falling) {
      if (fall.lying) continue;
      fall.turning += 2.6 * Math.sin(fall.angle) * dt;
      fall.angle += fall.turning * dt;
      fall.gone += fall.slide * dt;
      fall.slide *= Math.exp(-2.2 * dt);
      const flat = Math.PI / 2 - 0.02;
      if (fall.angle > flat) {
        fall.angle = flat;
        fall.turning = fall.turning > 0.9 ? -fall.turning * 0.14 : 0;
        if (!fall.turning && fall.slide < 0.1) fall.lying = true;
      }
      this.layOut(fall);
    }
    for (const how of [...this.shaking]) {
      const lean = how.tree.lean!;
      how.time += dt;
      if (lean.fallen) {
        how.turning += 1.5 * Math.sin(lean.angle) * dt;
        lean.angle = Math.min(how.rest, lean.angle + how.turning * dt);
        if (lean.angle === how.rest) {
          this.shed(how.tree, 60, 2);
          this.set.props.onLanding(7);
          this.forget(this.shaking, how);
        }
      } else {
        const before = lean.angle;
        lean.angle = how.rest + (how.time < 0.12 ? (before - how.rest) * 0.5 : 0) + how.swing * Math.exp(-2.4 * how.time) * Math.sin(how.time * 11);
        if (how.time > 2.6) {
          lean.angle = how.rest;
          this.forget(this.shaking, how);
        }
      }
      this.set.props.moveTree(how.tree);
    }
    this.drawLeaves(dt);
    for (const item of [...this.broken]) {
      if (Math.hypot(item.x - x, item.z - z) < MENDED) continue;
      item.mend();
      this.forget(this.broken, item);
    }
  }

  private drawLeaves(dt: number): void {
    if (!this.leaves.length && !this.leafMesh.count) return;
    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const leaf = this.leaves[i];
      leaf.age += dt;
      if (leaf.age > 13) {
        this.leaves.splice(i, 1);
        continue;
      }
      if (leaf.y <= leaf.ground) continue;
      leaf.vy += (-1.15 - leaf.vy) * Math.min(1, dt * 2.5);
      leaf.x += (leaf.vx + Math.sin(leaf.age * 3.1 + leaf.phase) * 0.8) * dt;
      leaf.z += (leaf.vz + Math.cos(leaf.age * 2.6 + leaf.phase) * 0.8) * dt;
      leaf.y = Math.max(leaf.ground, leaf.y + leaf.vy * dt);
    }
    this.leaves.forEach((leaf, i) => {
      const airborne = leaf.y > leaf.ground;
      turnBy.setFromEuler(new THREE.Euler(airborne ? Math.sin(leaf.age * 5 + leaf.phase) * 1.1 - 1.2 : -Math.PI / 2, leaf.phase + (airborne ? leaf.age * 1.7 : 0), 0, 'YXZ'));
      const scale = Math.min(1, (13 - leaf.age) * 0.7);
      this.leafMesh.setMatrixAt(i, m.compose(v.set(leaf.x, leaf.y, leaf.z), turnBy, shrink.setScalar(scale)));
    });
    this.leafMesh.count = this.leaves.length;
    this.leafMesh.instanceMatrix.needsUpdate = true;
  }

  /** A new drive: the town is whole again. */
  mendAll(): void {
    for (const { mend } of this.broken.splice(0)) mend();
    for (const { tree } of this.shaking.splice(0)) this.straighten(tree);
    for (const tree of this.hurt.keys()) this.straighten(tree);
    this.hurt.clear();
    while (this.wrecks.length) this.clearWreck(this.wrecks[0]);
    this.leaves.length = 0;
    this.drawLeaves(0);
  }

  private straighten(tree: TreePoint): void {
    tree.lean = undefined;
    this.set.props.moveTree(tree);
  }
}

const still = new THREE.Quaternion();
const shrink = new THREE.Vector3();
