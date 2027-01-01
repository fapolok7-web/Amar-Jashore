import * as THREE from 'three';
import type { Point2D } from '../world/projection';
import type { PublicPlot } from '../world/publicSpaces';
import type { GraphicsQuality } from '../store/save';
import { Crowd, townsperson, type PersonLook } from './people';

/** Games going on at the grounds near the player: football with a ball that is really passed and shot, and cricket, over by over. */

const SIDE = 7;
const WATCHING = 10;
const PER_GROUND = SIDE * 2 + WATCHING;
/** Two grounds at a time. */
const GROUNDS = 2;
const SEEN = 260;

interface Player { id: number; x: number; z: number; yaw: number; phase: number; homeX: number; homeZ: number; pace: number; fall?: Fall }
/** Run over: through the air, a while on the ground, and up again. Speeds are along the ground of the pitch. */
interface Fall { y: number; vx: number; vy: number; vz: number; yaw: number; pitch: number; spin: number; down: number }
interface Match {
  plot: PublicPlot; players: Player[]; time: number;
  ball: THREE.Vector3; speed: THREE.Vector3;
  /** Who has the ball, or last touched it. */
  holder: number; wait: number;
  /** Cricket: running up, bowled, hit, or the ball on its way back. */
  stage: 'ready' | 'run' | 'bowled' | 'hit' | 'back';
  batting: number;
}

const KITS = [[0xc23a32, 0xf1efe6], [0x1f6fb5, 0xf2c83a], [0x1f8a55, 0xe9e9ea], [0xe0762a, 0x2b2f6b]];
const SKINS = [0x8a5a3c, 0xa06a45, 0x75482f, 0xb27b54];
const player = (shirt: number, pants: number, i: number, helmet = false): PersonLook => ({ shirt, pants, skin: SKINS[i % SKINS.length], helmet });

export class SportsGrounds {
  readonly group = new THREE.Group();
  private readonly crowd = new Crowd(GROUNDS * PER_GROUND * 2);
  private readonly fields: PublicPlot[];
  private readonly matches: (Match | null)[] = [null, null];
  private readonly balls: THREE.InstancedMesh;
  private readonly bats: THREE.InstancedMesh;
  /** People dressed for each place and game. */
  private readonly teams: { football: number[]; cricket: number[] }[] = [];
  private check = 0;

  constructor(plots: readonly PublicPlot[], private readonly ground: (x: number, z: number) => number) {
    this.group.name = 'Football and cricket';
    this.fields = plots.filter(({ usage }) => usage === 'football' || usage === 'cricket' || usage === 'court');
    for (let g = 0; g < GROUNDS; g++) {
      const [one, two] = [KITS[g * 2], KITS[g * 2 + 1]];
      const watching = Array.from({ length: WATCHING }, (_, i) => this.crowd.add(townsperson(i * 3 + g * 7 + 1)));
      this.teams.push({
        football: [...Array.from({ length: SIDE * 2 }, (_, i) => this.crowd.add(player(i < SIDE ? one[0] : two[0], i < SIDE ? 0x1d2026 : 0xf0f0ec, i + g))), ...watching],
        cricket: [...Array.from({ length: SIDE * 2 }, (_, i) => this.crowd.add(player(i < 2 ? one[0] : i === 13 ? 0xf4f4f0 : 0xf2f1ea, i === 13 ? 0x1d2026 : 0xeeede4, i + g, i < 2))), ...watching],
      });
    }
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), GROUNDS);
    this.bats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.86, 0.05).translate(0, -0.43, 0), new THREE.MeshLambertMaterial({ color: 0xdcb878 }), GROUNDS * 2);
    for (const mesh of [this.balls, this.bats]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
    }
    for (let g = 0; g < GROUNDS; g++) this.balls.setColorAt(g, new THREE.Color(0xffffff));
    this.group.add(this.crowd.mesh, this.balls, this.bats);
  }

  private begin(slot: number, plot: PublicPlot): Match {
    const team = this.teams[slot];
    const cricket = plot.usage === 'cricket';
    for (const id of [...team.football, ...team.cricket]) this.crowd.hide(id);
    const [w, l] = [plot.width / 2 - 1.8, plot.length / 2 - 2];
    const crease = Math.min(l, 9.85);
    const home = (i: number): [number, number] => {
      if (i >= SIDE * 2) {
        // Along the touchline, in twos and threes
        const k = i - SIDE * 2;
        return [(k % 2 ? 1 : -1) * (w + 1.2), ((k >> 1) * 0.24 - 0.5 + (k % 3) * 0.05) * l * 1.6];
      }
      if (cricket) {
        // Two at the wickets, the bowler, the keeper, then the field, and the umpire
        return ([[0.45, -crease + 0.9], [-0.9, crease - 0.9], [0.5, crease - 0.4], [0, -crease - 1.6]] as [number, number][])[i]
          ?? (i === 13 ? [-1.3, crease + 0.6] : [Math.cos(i * 2.4) * w * (0.62 + (i % 3) * 0.16), Math.sin(i * 2.4) * l * (0.55 + (i % 3) * 0.18)]);
      }
      const [end, k] = [i < SIDE ? -1 : 1, i % SIDE];
      return k ? [((k * 2) % 5 - 2) / 2.4 * w, end * l * [0.1, 0.55, 0.3, 0.6, 0.12, 0.35][k - 1]] : [0, end * (l - 0.5)];
    };
    const players = (cricket ? team.cricket : team.football).map((id, i): Player => {
      const [homeX, homeZ] = home(i);
      return { id, x: homeX, z: homeZ, yaw: 0, phase: i * 1.3, homeX, homeZ, pace: 4.2 + (i * 7 % 5) * 0.25 };
    });
    const match: Match = { plot, players, time: slot * 3, ball: new THREE.Vector3(0, 0.11, 0), speed: new THREE.Vector3(), holder: cricket ? 2 : 3, wait: 1, stage: 'ready', batting: 0 };
    this.balls.setColorAt(slot, new THREE.Color(cricket ? 0xb32421 : 0xf6f6f2));
    this.balls.instanceColor!.needsUpdate = true;
    return match;
  }

  /** Runs towards a spot; returns how far it still is. */
  private run(p: Player, x: number, z: number, dt: number, pace = p.pace): number {
    if (p.fall) return 99;
    const [dx, dz] = [x - p.x, z - p.z];
    const far = Math.hypot(dx, dz);
    if (far > 0.15) {
      const step = Math.min(far, pace * dt);
      p.x += dx / far * step;
      p.z += dz / far * step;
      this.face(p, p.x + dx, p.z + dz, dt);
      p.phase += dt * pace * 3;
    }
    return far;
  }

  private face(p: Player, x: number, z: number, dt: number): void {
    const yaw = Math.atan2(-(x - p.x), -(z - p.z));
    p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * (1 - Math.exp(-8 * dt));
  }

  private draw(match: Match, p: Player, stride: number, arms = 0): void {
    if (p.fall) return; // drawn by lieDown
    const { center, yaw } = match.plot;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const x = center.x + p.x * c + p.z * s;
    const z = center.z - p.x * s + p.z * c;
    this.crowd.place(p.id, x, this.ground(x, z) + 0.04, z, p.yaw + yaw, p.phase, stride, 0.94 + (p.id * 7 % 10) * 0.012, arms);
  }

  /** A car among the players. Returns the fastest blow in m/s, 0 if nobody was touched. */
  strike(x: number, z: number, heading: number, halfW: number, halfL: number, velocity: { x: number; z: number }): number {
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed < 3) return 0;
    let hardest = 0;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    for (const match of this.matches) {
      if (!match || Math.hypot(match.plot.center.x - x, match.plot.center.z - z) > 45) continue;
      const { center, yaw } = match.plot;
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      for (const p of match.players) {
        if (p.fall) continue;
        const [dx, dz] = [center.x + p.x * c + p.z * s - x, center.z - p.x * s + p.z * c - z];
        if (Math.abs(dx * cos - dz * sin) > halfW + 0.28 || Math.abs(dx * sin + dz * cos) > halfL + 0.3) continue;
        const flung = Math.min(20, speed * 0.85) / speed;
        p.fall = {
          y: 0.9, vx: (velocity.x * c - velocity.z * s) * flung, vz: (velocity.x * s + velocity.z * c) * flung,
          vy: Math.min(9.5, 2.8 + speed * 0.28), yaw: heading, pitch: 0, spin: -(4 + Math.min(9, speed * 0.4)), down: 0,
        };
        hardest = speed;
      }
    }
    return hardest;
  }

  private lieDown(match: Match, p: Player, f: Fall, dt: number): void {
    if (f.y > 0.16 || f.vy > 0) {
      f.vy -= 14 * dt;
      f.y += f.vy * dt;
      f.pitch += f.spin * dt;
      if (f.y <= 0.16) {
        const bounces = f.vy < -4;
        f.y = 0.16;
        f.vy = bounces ? -f.vy * 0.32 : 0;
        f.spin *= 0.4;
        f.vx *= 0.55;
        f.vz *= 0.55;
        if (!bounces) f.pitch = Math.round((f.pitch - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
      }
    } else {
      f.vx *= Math.exp(-5 * dt);
      f.vz *= Math.exp(-5 * dt);
      f.down += dt;
    }
    p.x += f.vx * dt;
    p.z += f.vz * dt;
    const rise = THREE.MathUtils.smoothstep(f.down, 3.5, 4.5);
    const upright = Math.round(f.pitch / (Math.PI * 2)) * Math.PI * 2;
    const pitch = f.pitch + (upright - f.pitch) * rise;
    const middle = f.y + (0.9 - f.y) * rise;
    const { center, yaw } = match.plot;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const back = 0.9 * Math.sin(pitch);
    const [x, z] = [center.x + p.x * c + p.z * s, center.z - p.x * s + p.z * c];
    this.crowd.place(p.id, x + Math.sin(f.yaw) * back, this.ground(x, z) + middle - 0.9 * Math.cos(pitch), z + Math.cos(f.yaw) * back, f.yaw, p.phase, f.down ? 0.1 : 0.9, 1, f.down ? -0.5 : -2.3, pitch);
    if (rise === 1) {
      p.fall = undefined;
      p.yaw = f.yaw - yaw;
    }
  }

  private football(match: Match, dt: number): void {
    const { players, ball, speed, plot } = match;
    const [w, l] = [plot.width / 2 - 1.7, plot.length / 2 - 1.9];
    // The ball rolls, bounces and slows down on the grass
    speed.y -= 9.8 * dt;
    ball.addScaledVector(speed, dt);
    if (ball.y < 0.11) {
      ball.y = 0.11;
      speed.y = speed.y < -1.2 ? -speed.y * 0.5 : 0;
      speed.x *= Math.exp(-0.75 * dt);
      speed.z *= Math.exp(-0.75 * dt);
    }
    match.wait -= dt;
    const goal = Math.abs(ball.z) > l && Math.abs(ball.x) < 1.8 && ball.y < 2.1;
    if (goal || Math.abs(ball.z) > l + 1 || Math.abs(ball.x) > w + 1) {
      // Kick-off after a goal, otherwise back in from where it went out
      ball.set(goal ? 0 : THREE.MathUtils.clamp(ball.x, -w, w), 0.11, goal ? 0 : THREE.MathUtils.clamp(ball.z, -l, l));
      speed.set(0, 0, 0);
      match.wait = goal ? 2.5 : 0.8;
    }
    const nearest = [0, SIDE].map((from) => {
      let best = from;
      for (let i = from; i < from + SIDE; i++) if (Math.hypot(players[i].x - ball.x, players[i].z - ball.z) < Math.hypot(players[best].x - ball.x, players[best].z - ball.z)) best = i;
      return best;
    });
    for (let i = 0; i < SIDE * 2; i++) {
      const p = players[i];
      const end = i < SIDE ? -1 : 1; // the goal they defend
      const keeper = i % SIDE === 0;
      let far: number;
      if (keeper) far = this.run(p, THREE.MathUtils.clamp(ball.x * 0.3, -1.6, 1.6), end * (l - 0.5), dt, 2.6);
      else if (nearest.includes(i)) far = this.run(p, ball.x + speed.x * 0.25, ball.z + speed.z * 0.25, dt);
      // The others move up and back with the play
      else far = this.run(p, p.homeX + ball.x * 0.22 + Math.sin(match.time * 0.5 + i * 2) * 1.4, THREE.MathUtils.clamp(p.homeZ + ball.z * 0.55, -l, l), dt, 3);
      if (far < 0.4) this.face(p, ball.x, ball.z, dt);
      if (match.wait < 0 && !p.fall && ball.y < 1.2 && Math.hypot(p.x - ball.x, p.z - ball.z) < (keeper ? 1.1 : 0.65)) {
        const toGoal = Math.hypot(ball.x, -end * l - ball.z);
        const mates = players.slice(i < SIDE ? 0 : SIDE, i < SIDE ? SIDE : SIDE * 2).filter((mate) => mate !== p);
        const mate = mates[Math.floor(Math.random() * mates.length)];
        const shoots = toGoal < l * 0.75 && Math.random() < 0.55;
        const dribbles = !shoots && !keeper && Math.random() < 0.6;
        const [tx, tz] = shoots ? [(Math.random() - 0.5) * 5, -end * (l + 0.5)] : dribbles ? [ball.x * 0.9 + (Math.random() - 0.5) * 3, ball.z - end * 4] : [mate.x, mate.z];
        const range = Math.hypot(tx - ball.x, tz - ball.z) || 1;
        const pace = shoots ? 15 : dribbles ? 5.2 : Math.min(14, 4 + range * 0.75);
        speed.set((tx - ball.x) / range * pace, shoots ? 1 + Math.random() * 3 : !dribbles && range > 12 ? 4.2 : 0.3, (tz - ball.z) / range * pace);
        match.wait = dribbles ? 0.3 : 0.45;
      }
      this.draw(match, p, far > 0.4 ? 0.9 : 0.05, keeper && far < 0.4 ? -0.5 : 0);
    }
  }

  private cricket(match: Match, dt: number, slot: number): void {
    const { players, ball, speed, plot } = match;
    const crease = Math.min(plot.length / 2 - 2, 9.85);
    const [striker, other, bowler] = players;
    const mark = crease + Math.min(5, plot.length / 2 - crease - 0.5);
    let arms = 0;
    let bat = 0.35;
    let chaser = -1;
    match.wait -= dt;
    if (match.stage === 'ready') {
      const far = this.run(bowler, bowler.homeX, mark, dt, 2);
      if (far < 0.3) this.face(bowler, 0, -crease, dt);
      ball.set(bowler.x + 0.2, 1, bowler.z);
      if (match.wait < 0 && far < 0.3) match.stage = 'run';
    } else if (match.stage === 'run') {
      const far = this.run(bowler, bowler.homeX, crease - 0.6, dt, 5.4);
      arms = far < 2 ? -2.6 : 0;
      ball.set(bowler.x + 0.2, far < 2 ? 2.1 : 1.1, bowler.z);
      if (far < 0.3) {
        match.stage = 'bowled';
        match.wait = 0.95;
        const flight = (bowler.z + crease - 0.9) / 0.85;
        speed.set((0.2 - ball.x) / 0.85, 0.6, -flight);
      }
    } else {
      speed.y -= 9.8 * dt;
      ball.addScaledVector(speed, dt);
      if (ball.y < 0.05) {
        ball.y = 0.05;
        speed.y = speed.y < -1 ? -speed.y * 0.55 : 0;
        if (match.stage === 'hit') { speed.x *= 0.93; speed.z *= 0.93; }
      }
    }
    if (match.stage === 'bowled') {
      bat = match.wait < 0.3 ? 1.9 : 0.9;
      if (ball.z < -crease + 1.1) {
        // Anything from a push into the off side to one over the rope
        const way = Math.random() * 2.4 - 1.2;
        const power = 7 + Math.random() * 9;
        speed.set(Math.sin(way) * power, Math.random() < 0.4 ? 5 + Math.random() * 3 : 1, Math.cos(way) * power);
        match.stage = 'hit';
        match.wait = 7;
      }
    } else if (match.stage === 'hit') {
      bat = 2.2;
      const [w, l] = [plot.width / 2 - 1, plot.length / 2 - 1];
      if (Math.abs(ball.x) > w || Math.abs(ball.z) > l) speed.set(0, Math.min(0, speed.y), 0);
      ball.x = THREE.MathUtils.clamp(ball.x, -w, w);
      ball.z = THREE.MathUtils.clamp(ball.z, -l, l);
      let best = Infinity;
      for (let i = 2; i < 13; i++) {
        const far = Math.hypot(players[i].x - ball.x, players[i].z - ball.z);
        if (far < best) [best, chaser] = [far, i];
      }
      if (best < 0.7 && ball.y < 1.9 || match.wait < 0) {
        // Thrown back to the bowler
        match.stage = 'back';
        match.wait = 1.1;
        speed.set((bowler.homeX - ball.x) / 1.1, 5, (crease - ball.z) / 1.1);
      }
    } else if (match.stage === 'back' && match.wait < 0) {
      match.stage = 'ready';
      match.wait = 1.5;
    }
    // The batsmen run for it while the ball is away
    const running = match.stage === 'hit' && match.wait < 6.2;
    const ends: [Player, number, number][] = [[striker, striker.homeX, striker.homeZ], [other, other.homeX, other.homeZ]];
    const over = running && match.wait > 3 ? 1 : 0;
    for (const [p, x, z] of ends) {
      const far = this.run(p, x, over ? -z * 0.96 : z, dt, 5.2);
      if (far < 0.3) this.face(p, 0, -Math.sign(z) * crease * 2, dt);
      this.draw(match, p, far > 0.3 ? 0.9 : 0.02, -0.45);
    }
    this.draw(match, bowler, match.stage === 'run' ? 0.9 : match.stage === 'ready' && Math.abs(bowler.z - mark) > 0.4 ? 0.5 : 0.03, arms);
    for (let i = 3; i < SIDE * 2; i++) {
      const p = players[i];
      const far = i === chaser ? this.run(p, ball.x, ball.z, dt, 5.5) : this.run(p, p.homeX, p.homeZ, dt, 2.2);
      if (far < 0.4) this.face(p, ball.x, ball.z, dt);
      this.draw(match, p, far > 0.4 ? (i === chaser ? 0.95 : 0.5) : 0.03, i === 3 ? 0.55 : i === chaser && far < 2 ? 0.5 : 0);
    }
    // A bat in the right hand of each batsman
    const { center, yaw } = plot;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    for (const [k, p] of [striker, other].entries()) {
      const facing = p.yaw + yaw;
      const [x, z] = [center.x + p.x * c + p.z * s, center.z - p.x * s + p.z * c];
      const swing = k ? 0.3 : bat;
      dummy.position.set(x - Math.sin(facing) * 0.34 + Math.cos(facing) * 0.14, this.ground(x, z) + 0.98, z - Math.cos(facing) * 0.34 - Math.sin(facing) * 0.14);
      dummy.rotation.set(swing, facing, 0.12, 'YXZ');
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.bats.setMatrixAt(slot * 2 + k, dummy.matrix);
    }
  }

  update(dt: number, x: number, z: number, quality: GraphicsQuality): void {
    this.check -= dt;
    if (this.check <= 0) {
      this.check = 1;
      const near = this.fields.map((plot) => ({ plot, range: Math.hypot(plot.center.x - x, plot.center.z - z) }))
        .filter(({ range }) => range < SEEN).sort((a, b) => a.range - b.range).slice(0, quality === 'low' ? 1 : GROUNDS).map(({ plot }) => plot);
      this.matches.forEach((match, slot) => {
        if (!match || near.includes(match.plot)) return;
        for (const { id } of match.players) this.crowd.hide(id);
        this.matches[slot] = null;
      });
      for (const plot of near) {
        const slot = this.matches.indexOf(null);
        if (slot >= 0 && !this.matches.some((match) => match?.plot === plot)) this.matches[slot] = this.begin(slot, plot);
      }
    }
    if (!this.playing) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    dt = Math.min(dt, 0.1);
    this.matches.forEach((match, slot) => {
      if (!match) {
        this.balls.setMatrixAt(slot, nothing);
        for (const k of [0, 1]) this.bats.setMatrixAt(slot * 2 + k, nothing);
        return;
      }
      match.time += dt;
      for (const p of match.players) if (p.fall) this.lieDown(match, p, p.fall, dt);
      const { ball, players, plot } = match;
      const cricket = plot.usage === 'cricket';
      if (cricket) this.cricket(match, dt, slot);
      else {
        this.football(match, dt);
        for (const k of [0, 1]) this.bats.setMatrixAt(slot * 2 + k, nothing);
      }
      for (let i = SIDE * 2; i < players.length; i++) {
        const p = players[i];
        if (p.fall) continue;
        this.run(p, p.homeX, p.homeZ, dt, 2); // back to their place after a fall
        this.face(p, ball.x, ball.z, dt);
        // Now and then somebody cheers
        const cheer = Math.sin(match.time * 0.7 + i * 1.9) > 0.86;
        p.phase += dt * 4;
        this.draw(match, p, 0.02, cheer ? -2.4 + Math.sin(match.time * 9 + i) * 0.2 : 0);
      }
      const [s, c] = [Math.sin(plot.yaw), Math.cos(plot.yaw)];
      const at = { x: plot.center.x + ball.x * c + ball.z * s, z: plot.center.z - ball.x * s + ball.z * c };
      dummy.position.set(at.x, this.ground(at.x, at.z) + 0.05 + ball.y, at.z);
      dummy.rotation.set(match.time * 5, match.time * 3, 0);
      dummy.scale.setScalar(cricket ? 0.05 : 0.13);
      dummy.updateMatrix();
      this.balls.setMatrixAt(slot, dummy.matrix);
    });
    this.balls.count = GROUNDS;
    this.bats.count = GROUNDS * 2;
    this.balls.instanceMatrix.needsUpdate = this.bats.instanceMatrix.needsUpdate = true;
    this.crowd.commit(x, z, SEEN + 40);
  }

  /** How many games are on. */
  get playing(): number {
    return this.matches.filter(Boolean).length;
  }

  /** Where the grounds are. */
  get places(): readonly (Point2D & { usage: string })[] {
    return this.fields.map(({ center, usage }) => ({ ...center, usage }));
  }
}

const dummy = new THREE.Object3D();
const nothing = new THREE.Matrix4().makeScale(0, 0, 0);
