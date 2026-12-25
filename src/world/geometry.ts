import type { Point2D } from './projection';

export interface Segment2D {
  a: Point2D;
  b: Point2D;
}

export function polygonArea(points: readonly Point2D[]): number {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j].x * points[i].z - points[i].x * points[j].z;
  }
  return area * 0.5;
}

export function pointInPolygon(point: Point2D, points: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j];
    const b = points[i];
    if ((a.z > point.z) !== (b.z > point.z) && point.x < a.x + (b.x - a.x) * (point.z - a.z) / (b.z - a.z)) {
      inside = !inside;
    }
  }
  return inside;
}

export function segmentFraction(point: Point2D, { a, b }: Segment2D): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const square = dx * dx + dz * dz;
  return square < 1e-8 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / square));
}

export function segmentDistanceSquared(point: Point2D, segment: Segment2D): number {
  const { a, b } = segment;
  const t = segmentFraction(point, segment);
  return (point.x - a.x - (b.x - a.x) * t) ** 2 + (point.z - a.z - (b.z - a.z) * t) ** 2;
}

function crosses(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const turn = (p: Point2D, q: Point2D, r: Point2D) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

export function rectangle(center: Point2D, width: number, depth: number, yaw = 0): Point2D[] {
  const x = Math.cos(yaw);
  const z = Math.sin(yaw);
  return [
    [-width * 0.5, -depth * 0.5], [width * 0.5, -depth * 0.5],
    [width * 0.5, depth * 0.5], [-width * 0.5, depth * 0.5],
  ].map(([u, v]) => ({ x: center.x + u * x + v * z, z: center.z - u * z + v * x }));
}

export function polygonsOverlap(a: readonly Point2D[], b: readonly Point2D[], margin = 0.025): boolean {
  if (a.length < 3 || b.length < 3) return false;
  if (pointInPolygon(a[0], b)) return true;
  for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
    if (polygonIntersectsCapsule(a, { a: b[j], b: b[i] }, margin)) return true;
  }
  return false;
}

export function polygonContainsPolygon(outer: readonly Point2D[], inner: readonly Point2D[]): boolean {
  if (inner.some((point) => !pointInPolygon(point, outer))) return false;
  for (let i = 0, j = inner.length - 1; i < inner.length; j = i++) {
    for (let k = 0, l = outer.length - 1; k < outer.length; l = k++) {
      if (crosses(inner[j], inner[i], outer[l], outer[k])) return false;
    }
  }
  return true;
}

export function polygonIntersectsCapsule(points: readonly Point2D[], centerline: Segment2D, radius: number): boolean {
  const square = radius * radius;
  const { a, b } = centerline;
  // Most pairs are nowhere near each other
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { x, z } of points) {
    if (x < left) left = x;
    if (x > right) right = x;
    if (z < top) top = z;
    if (z > bottom) bottom = z;
  }
  if (Math.max(a.x, b.x) + radius < left || Math.min(a.x, b.x) - radius > right ||
      Math.max(a.z, b.z) + radius < top || Math.min(a.z, b.z) - radius > bottom) return false;
  if (pointInPolygon(a, points) || pointInPolygon(b, points)) return true;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const p = points[j];
    const q = points[i];
    const edge = { a: p, b: q };
    if (segmentDistanceSquared(p, centerline) < square ||
        segmentDistanceSquared(a, edge) < square ||
        segmentDistanceSquared(b, edge) < square ||
        crosses(a, b, p, q)) return true;
  }
  return false;
}

function clipHalfPlane(points: readonly Point2D[], x: number, z: number, offset: number): Point2D[] {
  const clipped: Point2D[] = [];
  let previous = points[points.length - 1];
  let previousSide = previous.x * x + previous.z * z - offset;
  for (const point of points) {
    const side = point.x * x + point.z * z - offset;
    if ((side > 0) !== (previousSide > 0)) {
      const fraction = previousSide / (previousSide - side);
      clipped.push({ x: previous.x + (point.x - previous.x) * fraction, z: previous.z + (point.z - previous.z) * fraction });
    }
    if (side > 0) clipped.push(point);
    previous = point;
    previousSide = side;
  }
  return clipped;
}

export function trimOutsideCapsule(points: Point2D[], centerline: Segment2D, radius: number, minimumArea: number): Point2D[] {
  if (!polygonIntersectsCapsule(points, centerline, radius)) return points;
  const { a, b } = centerline;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  if (length < 1e-5) return [];
  const angle = Math.atan2(b.z - a.z, b.x - a.x);
  let largest: Point2D[] = [];
  let largestArea = minimumArea;
  // Candidate tangents include both road shoulders and diagonals around each cap.
  for (let side = 0; side < 8; side++) {
    const direction = angle + side * Math.PI / 4;
    const x = Math.cos(direction);
    const z = Math.sin(direction);
    const limit = Math.max(a.x * x + a.z * z, b.x * x + b.z * z) + radius + 0.025;
    const clipped = clipHalfPlane(points, x, z, limit);
    if (clipped.length < 3) continue;
    const area = Math.abs(polygonArea(clipped));
    if (area <= largestArea) continue;
    largest = clipped;
    largestArea = area;
  }
  return largest;
}

/** One number for a square of a lookup grid; far quicker to look up than text. */
export const cellKey = (x: number, z: number): number => (x << 16) | (z & 0xffff);
