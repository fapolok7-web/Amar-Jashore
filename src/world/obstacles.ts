import type { Point2D } from './projection';
import type { RoadSpatialGrid } from './roads';

/** Upright solid prop the player car can hit: a post/trunk (radius) or an oriented box (halfW x halfD). */
export interface Obstacle {
  id: number;
  x: number;
  z: number;
  radius: number;
  halfW: number;
  halfD: number;
  yaw: number;
  height: number;
  /** A hard enough blow from a car breaks it, and it is no longer in the way. */
  gives?: 'post' | 'tree' | 'stall';
  /** The very tree or stall, for whoever has to break it. */
  thing?: unknown;
}

/** Spatial index of trunks, poles, walls and rails. Physics streams nearby entries in as colliders. */
export class ObstacleIndex {
  private readonly cellSize = 32;
  private readonly cells = new Map<string, Obstacle[]>();
  private nextId = 0;

  constructor(private readonly roads?: RoadSpatialGrid) {}

  get count(): number {
    return this.nextId;
  }

  addPost(x: number, z: number, radius: number, height: number, gives?: Obstacle['gives'], thing?: unknown): void {
    if (this.roads?.isOnRoad(x, z, radius * 0.5)) return;
    this.insert({ id: this.nextId++, x, z, radius, halfW: 0, halfD: 0, yaw: 0, height, gives, thing });
  }

  addBox(x: number, z: number, width: number, depth: number, yaw: number, height: number, gives?: Obstacle['gives'], thing?: unknown): void {
    const halfW = width * 0.5;
    const halfD = depth * 0.5;
    // Never let a mapped prop wall off a carriageway: test the centre and both ends of the long axis
    const alongX = halfW >= halfD;
    const reach = alongX ? halfW : halfD;
    const ux = alongX ? Math.cos(yaw) : Math.sin(yaw);
    const uz = alongX ? -Math.sin(yaw) : Math.cos(yaw);
    for (const t of [-1, -0.5, 0, 0.5, 1]) {
      if (this.roads?.isOnRoad(x + ux * reach * t, z + uz * reach * t, -0.05)) return;
    }
    this.insert({ id: this.nextId++, x, z, radius: 0, halfW, halfD, yaw, height, gives, thing });
  }

  remove(item: Obstacle): void {
    const cell = this.cells.get(`${Math.floor(item.x / this.cellSize)},${Math.floor(item.z / this.cellSize)}`);
    const at = cell?.indexOf(item) ?? -1;
    if (at >= 0) cell!.splice(at, 1);
  }

  /** Puts something new here, or something removed back where it was. */
  insert(item: Obstacle): void {
    const key = `${Math.floor(item.x / this.cellSize)},${Math.floor(item.z / this.cellSize)}`;
    const cell = this.cells.get(key);
    if (cell) cell.push(item);
    else this.cells.set(key, [item]);
  }

  query(point: Point2D, radius: number): Obstacle[] {
    const found: Obstacle[] = [];
    const size = this.cellSize;
    for (let cx = Math.floor((point.x - radius) / size); cx <= Math.floor((point.x + radius) / size); cx++) {
      for (let cz = Math.floor((point.z - radius) / size); cz <= Math.floor((point.z + radius) / size); cz++) {
        const cell = this.cells.get(`${cx},${cz}`);
        if (cell) found.push(...cell);
      }
    }
    return found;
  }
}
