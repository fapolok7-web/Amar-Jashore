import { drawSpanner } from '../world/repairShops';
import type { Point2D } from '../world/projection';

/** Everything the 2D maps draw, already projected to world metres. */
export interface MapLayers {
  roads: { points: Point2D[]; major: boolean }[];
  water: Point2D[][];
  streams: Point2D[][];
  parks: Point2D[][];
  runway?: { a: Point2D; b: Point2D; width: number };
}

export const MAP_COLORS = {
  land: '#1a2326',
  park: '#23423a',
  water: '#1d5570',
  minor: '#56676d',
  major: '#c3cdc8',
  casing: '#0f1618',
  runway: '#93a3a8',
  route: '#2fe0c2',
  target: '#ff6a55',
} as const;

const TILE = 320;

interface Shape {
  path: Path2D;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function shapes(lines: Point2D[][], closed: boolean): Shape[] {
  return lines.filter((points) => points.length > 1).map((points) => {
    const path = new Path2D();
    const shape: Shape = { path, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    points.forEach(({ x, z }, i) => {
      if (i) path.lineTo(x, z);
      else path.moveTo(x, z);
      shape.minX = Math.min(shape.minX, x);
      shape.maxX = Math.max(shape.maxX, x);
      shape.minZ = Math.min(shape.minZ, z);
      shape.maxZ = Math.max(shape.maxZ, z);
    });
    if (closed) path.closePath();
    return shape;
  });
}

function tiles(roads: { points: Point2D[] }[]): Map<string, Path2D> {
  const paths = new Map<string, Path2D>();
  for (const { points } of roads) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / TILE));
    for (let part = 0; part < count; part++) {
      const x = a.x + (b.x - a.x) * part / count;
      const z = a.z + (b.z - a.z) * part / count;
      const nextX = a.x + (b.x - a.x) * (part + 1) / count;
      const nextZ = a.z + (b.z - a.z) * (part + 1) / count;
      const key = `${Math.floor((x + nextX) / (2 * TILE))},${Math.floor((z + nextZ) / (2 * TILE))}`;
      let path = paths.get(key);
      if (!path) paths.set(key, path = new Path2D());
      path.moveTo(x, z);
      path.lineTo(nextX, nextZ);
    }
  }
  return paths;
}

/** Shared look of the minimap and the full map. Geometry is cached as paths, so a redraw only strokes what is near. */
export class MapPainter {
  private readonly minor: Map<string, Path2D>;
  private readonly major: Map<string, Path2D>;
  private readonly water: Shape[];
  private readonly streams: Shape[];
  private readonly parks: Shape[];

  readonly runway: MapLayers['runway'];

  constructor(layers: MapLayers) {
    this.runway = layers.runway;
    this.minor = tiles(layers.roads.filter((road) => !road.major));
    this.major = tiles(layers.roads.filter((road) => road.major));
    this.water = shapes(layers.water, true);
    this.streams = shapes(layers.streams, false);
    this.parks = shapes(layers.parks, true);
  }

  /** The context must already be translated (and rotated) so that the origin is the map centre in pixels. */
  paint(ctx: CanvasRenderingContext2D, x: number, z: number, scale: number, radius: number, detail = 1): void {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-x, -z);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const near = (shape: Shape) => shape.maxX > x - radius && shape.minX < x + radius &&
      shape.maxZ > z - radius && shape.minZ < z + radius;
    ctx.fillStyle = MAP_COLORS.park;
    for (const shape of this.parks) if (near(shape)) ctx.fill(shape.path);
    ctx.fillStyle = MAP_COLORS.water;
    for (const shape of this.water) if (near(shape)) ctx.fill(shape.path);
    ctx.strokeStyle = MAP_COLORS.water;
    ctx.lineWidth = Math.max(9, 2.2 / scale);
    for (const shape of this.streams) if (near(shape)) ctx.stroke(shape.path);

    const reach = radius + TILE * 0.5;
    const stroke = (paths: Map<string, Path2D>) => {
      for (let tx = Math.floor((x - reach) / TILE); tx <= Math.floor((x + reach) / TILE); tx++) {
        for (let tz = Math.floor((z - reach) / TILE); tz <= Math.floor((z + reach) / TILE); tz++) {
          const path = paths.get(`${tx},${tz}`);
          if (path) ctx.stroke(path);
        }
      }
    };
    if (this.runway) {
      const { a, b, width } = this.runway;
      ctx.beginPath();
      ctx.moveTo(a.x, a.z);
      ctx.lineTo(b.x, b.z);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = MAP_COLORS.runway;
      ctx.lineWidth = Math.max(width, 5 * detail / scale);
      ctx.stroke();
      ctx.strokeStyle = MAP_COLORS.casing;
      ctx.lineWidth = Math.max(width * 0.08, detail / scale);
      ctx.setLineDash([60, 45]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
    }
    const minorWidth = Math.max(5.5, 1.5 * detail / scale);
    const majorWidth = Math.max(10, 2.6 * detail / scale);
    ctx.strokeStyle = MAP_COLORS.casing;
    ctx.lineWidth = majorWidth + 2.4 * detail / scale;
    stroke(this.major);
    ctx.strokeStyle = MAP_COLORS.minor;
    ctx.lineWidth = minorWidth;
    stroke(this.minor);
    ctx.strokeStyle = MAP_COLORS.major;
    ctx.lineWidth = majorWidth;
    stroke(this.major);
    ctx.restore();
  }

  route(ctx: CanvasRenderingContext2D, points: Point2D[], x: number, z: number, scale: number, width: number): void {
    if (points.length < 2) return;
    ctx.beginPath();
    points.forEach((point, i) => {
      const px = (point.x - x) * scale;
      const pz = (point.z - z) * scale;
      if (i) ctx.lineTo(px, pz);
      else ctx.moveTo(px, pz);
    });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = MAP_COLORS.casing;
    ctx.lineWidth = width + 3;
    ctx.stroke();
    ctx.strokeStyle = MAP_COLORS.route;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** Yellow disc with a spanner: a repair shop. */
export function drawShopBadge(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.fillStyle = '#f5b921';
  ctx.strokeStyle = '#0b1012';
  ctx.lineWidth = radius * 0.2;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawSpanner(ctx, x, y, radius * 1.35, '#14283c', '#f5b921');
}

/** Map pin whose tip sits on (x, y). */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = MAP_COLORS.target;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.16;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - size * 0.7, y - size * 0.75, x - size * 0.62, y - size * 1.15);
  ctx.arc(x, y - size * 1.2, size * 0.62, Math.PI, 0);
  ctx.quadraticCurveTo(x + size * 0.7, y - size * 0.75, x, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y - size * 1.2, size * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, heading: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b1012';
  ctx.lineWidth = size * 0.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.74, size * 0.85);
  ctx.lineTo(0, size * 0.45);
  ctx.lineTo(-size * 0.74, size * 0.85);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
