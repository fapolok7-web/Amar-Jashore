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

  addPost(x: number, z: number, radius: number, height: number): void {
    if (this.roads?.isOnRoad(x, z, radius * 0.5)) return;
    this.insert({ id: this.nextId++, x, z, radius, halfW: 0, halfD: 0, yaw: 0, height });
  }

  addBox(x: number, z: number, width: number, depth: number, yaw: number, height: number): void {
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
    this.insert({ id: this.nextId++, x, z, radius: 0, halfW, halfD, yaw, height });
  }

  private insert(item: Obstacle): void {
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
