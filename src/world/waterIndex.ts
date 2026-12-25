import { pointInPolygon, segmentDistanceSquared } from './geometry';
import type { OsmWaterway } from './osmLoader';
import type { GeoProjection, Point2D } from './projection';

/** Still-water level below the surrounding ground plane (y = 0). */
export const WATER_LEVEL = -0.62;

export function waterwayWidth(kind: string | undefined): number {
  return kind === 'river' ? 18 : kind === 'canal' ? 8 : 4;
}

interface WaterShape {
  points: Point2D[];
  isArea: boolean;
  halfWidth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Fast "is this point over a pond, canal or river?" lookup used by planting and by the car. */
export class WaterIndex {
  private readonly cellSize = 64;
  private readonly cells = new Map<string, WaterShape[]>();

  constructor(waterways: OsmWaterway[], projection: GeoProjection) {
    for (const water of waterways) {
      const points = water.coords.map(([lat, lon]) => projection.project(lat, lon));
      if (points.length < (water.isArea ? 3 : 2)) continue;
      const halfWidth = water.isArea ? 0 : waterwayWidth(water.waterway) * 0.5;
      const shape: WaterShape = {
        points, isArea: water.isArea, halfWidth,
        minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity,
      };
      for (const { x, z } of points) {
        shape.minX = Math.min(shape.minX, x - halfWidth);
        shape.maxX = Math.max(shape.maxX, x + halfWidth);
        shape.minZ = Math.min(shape.minZ, z - halfWidth);
        shape.maxZ = Math.max(shape.maxZ, z + halfWidth);
      }
      const size = this.cellSize;
      const reach = 6; // allows a margin query without touching neighbouring cells
      for (let cx = Math.floor((shape.minX - reach) / size); cx <= Math.floor((shape.maxX + reach) / size); cx++) {
        for (let cz = Math.floor((shape.minZ - reach) / size); cz <= Math.floor((shape.maxZ + reach) / size); cz++) {
          const key = `${cx},${cz}`;
          const cell = this.cells.get(key);
          if (cell) cell.push(shape);
          else this.cells.set(key, [shape]);
        }
      }
    }
  }

  /** True when the point is over water, or within `margin` metres (max 6) of it. */
  contains(x: number, z: number, margin = 0): boolean {
    const cell = this.cells.get(`${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`);
    if (!cell) return false;
    const point = { x, z };
    for (const shape of cell) {
      if (x < shape.minX - margin || x > shape.maxX + margin || z < shape.minZ - margin || z > shape.maxZ + margin) continue;
      const { points } = shape;
      if (shape.isArea) {
        if (pointInPolygon(point, points)) return true;
        if (margin > 0) {
          for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
            if (segmentDistanceSquared(point, { a: points[j], b: points[i] }) <= margin * margin) return true;
          }
        }
      } else {
        const radius = shape.halfWidth + margin;
        for (let i = 1; i < points.length; i++) {
          if (segmentDistanceSquared(point, { a: points[i - 1], b: points[i] }) <= radius * radius) return true;
        }
      }
    }
    return false;
  }
}
