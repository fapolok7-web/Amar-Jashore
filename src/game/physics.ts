import type RAPIER from '@dimforge/rapier3d-compat';
import type { BuildingFootprint, BuildingSpatialGrid } from '../world/buildings';
import type { Obstacle, ObstacleIndex } from '../world/obstacles';
import type { Point2D } from '../world/projection';

function buildingCollider(rapier: typeof RAPIER, footprint: BuildingFootprint): RAPIER.ColliderDesc {
  const { outline, cx, cz, height, roof } = footprint;
  const count = outline.length;
  const vertices = new Float32Array(count * 6);
  const triangles: number[] = [];
  for (let i = 0; i < count; i++) {
    const point = outline[i];
    vertices.set([point.x - cx, 0, point.z - cz], i * 3);
    vertices.set([point.x - cx, height, point.z - cz], (count + i) * 3);
    const next = (i + 1) % count;
    triangles.push(i, count + next, next, i, count + i, count + next);
  }
  for (const face of roof) {
    const [a, b, c] = face;
    const p = outline[a], q = outline[b], r = outline[c];
    const up = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z);
    triangles.push(a + count, (up > 0 ? b : c) + count, (up > 0 ? c : b) + count);
  }
  return rapier.ColliderDesc.trimesh(vertices, Uint32Array.from(triangles), rapier.TriMeshFlags.FIX_INTERNAL_EDGES)
    .setTranslation(cx, 0, cz);
}

/** Simulation rate. Rendering interpolates between steps, so handling is identical at any frame rate. */
export const FIXED_STEP = 1 / 60;
const MAX_STEPS_PER_FRAME = 8;

export class PhysicsWorld {
  readonly rapier: typeof RAPIER;
  readonly world: RAPIER.World;
  private readonly buildingGrid: BuildingSpatialGrid;
  private readonly staticBody: RAPIER.RigidBody;
  private readonly activeColliders = new Map<string, RAPIER.Collider>();
  private readonly activeObstacles = new Map<number, RAPIER.Collider>();
  private readonly obstacles?: ObstacleIndex;
  private lastSyncX = Infinity;
  private lastSyncZ = Infinity;
  private lastObstacleX = Infinity;
  private lastObstacleZ = Infinity;
  private accumulator = 0;

  private constructor(
    rapier: typeof RAPIER,
    buildingGrid: BuildingSpatialGrid,
    ground: { center: Point2D; width: number; depth: number },
    obstacles?: ObstacleIndex,
  ) {
    this.rapier = rapier;
    this.buildingGrid = buildingGrid;
    this.obstacles = obstacles;
    this.world = new rapier.World({ x: 0, y: -9.81, z: 0 });

    const groundBody = this.world.createRigidBody(rapier.RigidBodyDesc.fixed());
    const groundCol = rapier.ColliderDesc.cuboid(ground.width * 0.5 + 620, 0.5, ground.depth * 0.5 + 620)
      .setTranslation(ground.center.x, -0.5, ground.center.z)
      .setFriction(0.05)
      .setRestitution(0.0);
    this.world.createCollider(groundCol, groundBody);

    // Fixed parent body for streamed building and street-prop colliders
    this.staticBody = this.world.createRigidBody(rapier.RigidBodyDesc.fixed());
  }

  static async create(
    buildingGrid: BuildingSpatialGrid,
    ground: { center: Point2D; width: number; depth: number },
    obstacles?: ObstacleIndex,
  ): Promise<PhysicsWorld> {
    const { default: RAPIER } = await import('@dimforge/rapier3d-compat');
    await RAPIER.init();
    return new PhysicsWorld(RAPIER, buildingGrid, ground, obstacles);
  }

  syncNearbyBuildings(px: number, pz: number, force = false): void {
    this.syncObstacles(px, pz, force);
    if (!force && Math.hypot(px - this.lastSyncX, pz - this.lastSyncZ) < 45) {
      return;
    }
    this.lastSyncX = px;
    this.lastSyncZ = pz;

    const nearby = this.buildingGrid.queryRadius(px, pz, 145);
    const wanted = new Map<string, BuildingFootprint>();
    for (const box of nearby) {
      wanted.set(box.id, box);
    }

    // Remove distant colliders
    for (const [id, col] of this.activeColliders.entries()) {
      if (!wanted.has(id)) {
        this.world.removeCollider(col, false);
        this.activeColliders.delete(id);
      }
    }

    // Add newly entered building colliders
    for (const [id, box] of wanted.entries()) {
      if (this.activeColliders.has(id)) continue;
      const desc = buildingCollider(this.rapier, box)
        .setFriction(0.35)
        .setRestitution(0.12);
      const col = this.world.createCollider(desc, this.staticBody);
      this.activeColliders.set(id, col);
    }
  }

  /** Streams tree trunks, lamp posts, walls and guardrails around the car. */
  private syncObstacles(px: number, pz: number, force: boolean): void {
    if (!this.obstacles) return;
    if (!force && Math.hypot(px - this.lastObstacleX, pz - this.lastObstacleZ) < 20) return;
    this.lastObstacleX = px;
    this.lastObstacleZ = pz;
    const wanted = new Set<number>();
    for (const item of this.obstacles.query({ x: px, z: pz }, 62)) {
      wanted.add(item.id);
      if (this.activeObstacles.has(item.id)) continue;
      const half = Math.max(0.25, item.height * 0.5);
      const desc = item.radius > 0
        ? this.rapier.ColliderDesc.cylinder(half, item.radius)
        : this.rapier.ColliderDesc.cuboid(item.halfW, half, item.halfD)
          .setRotation({ x: 0, y: Math.sin(item.yaw * 0.5), z: 0, w: Math.cos(item.yaw * 0.5) });
      desc.setTranslation(item.x, half, item.z).setFriction(0.3).setRestitution(0.1);
      this.activeObstacles.set(item.id, this.world.createCollider(desc, this.staticBody));
    }
    for (const [id, collider] of this.activeObstacles) {
      if (wanted.has(id)) continue;
      this.world.removeCollider(collider, false);
      this.activeObstacles.delete(id);
    }
  }

  /** What gave way is no longer there, or stands again. */
  setObstacle(item: Obstacle, standing: boolean): void {
    this.obstacles?.remove(item);
    if (standing) this.obstacles?.insert(item);
    const collider = this.activeObstacles.get(item.id);
    if (standing || !collider) {
      this.lastObstacleX = Infinity; // look again at the next step
      return;
    }
    this.world.removeCollider(collider, false);
    this.activeObstacles.delete(item.id);
  }

  /** Solid moving body for a traffic vehicle; its pose and velocity are driven by TrafficManager. */
  createMover(halfW: number, halfH: number, halfL: number): RAPIER.RigidBody {
    const body = this.world.createRigidBody(this.rapier.RigidBodyDesc.kinematicVelocityBased());
    this.world.createCollider(
      this.rapier.ColliderDesc.cuboid(halfW, halfH, halfL).setTranslation(0, halfH + 0.15, 0)
        .setFriction(0.3).setRestitution(0.15),
      body,
    );
    return body;
  }

  removeMover(body: RAPIER.RigidBody): void {
    this.world.removeRigidBody(body);
  }

  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  /**
   * Advances the world in fixed steps and returns the leftover fraction (0..1) for render interpolation.
   */
  advance(dt: number, before: (step: number) => void, after: (step: number) => void): number {
    this.accumulator = Math.min(this.accumulator + dt, FIXED_STEP * MAX_STEPS_PER_FRAME);
    while (this.accumulator >= FIXED_STEP - 1e-9) {
      this.accumulator -= FIXED_STEP;
      before(FIXED_STEP);
      this.step(FIXED_STEP);
      after(FIXED_STEP);
    }
    return Math.max(0, this.accumulator / FIXED_STEP);
  }
}
