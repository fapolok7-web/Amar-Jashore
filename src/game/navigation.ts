import * as THREE from 'three';
import type { OsmRoad } from '../world/osmLoader';
import type { GeoProjection, Point2D } from '../world/projection';

interface GraphEdge {
  to: number;
  cost: number;
}

interface GraphNode {
  id: number;
  x: number;
  z: number;
  edges: GraphEdge[];
}

const DRIVABLE_HIGHWAYS = new Set([
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'residential',
  'unclassified',
  'living_street',
  'road',
  'service',
  'track',
]);

const MAJOR_HIGHWAYS = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
]);

class MinHeap<T> {
  private data: Array<{ item: T; score: number }> = [];

  get size(): number {
    return this.data.length;
  }

  push(item: T, score: number): void {
    this.data.push({ item, score });
    let idx = this.data.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.data[parent].score <= this.data[idx].score) break;
      [this.data[parent], this.data[idx]] = [this.data[idx], this.data[parent]];
      idx = parent;
    }
  }

  pop(): T | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      let idx = 0;
      const len = this.data.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && this.data[left].score < this.data[smallest].score) smallest = left;
        if (right < len && this.data[right].score < this.data[smallest].score) smallest = right;
        if (smallest === idx) break;
        [this.data[idx], this.data[smallest]] = [this.data[smallest], this.data[idx]];
        idx = smallest;
      }
    }
    return top?.item;
  }
}

export class RoadNavigation {
  private readonly nodes = new Map<number, GraphNode>();
  private mainComponentIds: number[] = [];
  readonly drivablePolylines: Point2D[][] = [];
  readonly drivableRoads: { points: Point2D[]; major: boolean }[] = [];

  constructor(roads: OsmRoad[], projection: GeoProjection) {
    for (const road of roads) {
      if (!DRIVABLE_HIGHWAYS.has(road.highway)) continue;
      if (road.coords.length < 2 || road.nodeIds.length !== road.coords.length) continue;

      const pts: Point2D[] = [];
      const weightMult = MAJOR_HIGHWAYS.has(road.highway) ? 0.85 : 1.0;

      for (let i = 0; i < road.coords.length; i++) {
        const [lat, lon] = road.coords[i];
        const nid = road.nodeIds[i];
        const pt = projection.project(lat, lon);
        pts.push(pt);

        if (!this.nodes.has(nid)) {
          this.nodes.set(nid, { id: nid, x: pt.x, z: pt.z, edges: [] });
        }
      }
      this.drivablePolylines.push(pts);
      this.drivableRoads.push({ points: pts, major: MAJOR_HIGHWAYS.has(road.highway) });

      for (let i = 0; i < road.nodeIds.length - 1; i++) {
        const aId = road.nodeIds[i];
        const bId = road.nodeIds[i + 1];
        if (aId === bId) continue;
        const a = this.nodes.get(aId)!;
        const b = this.nodes.get(bId)!;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist < 0.05) continue;
        const cost = dist * weightMult;
        a.edges.push({ to: bId, cost });
        b.edges.push({ to: aId, cost });
      }
    }

    this.extractMainConnectedComponent();
  }

  private extractMainConnectedComponent(): void {
    const visited = new Set<number>();
    let bestComp: number[] = [];

    for (const id of this.nodes.keys()) {
      if (visited.has(id)) continue;
      const comp: number[] = [];
      const queue: number[] = [id];
      visited.add(id);
      for (let q = 0; q < queue.length; q++) {
        const curr = queue[q];
        comp.push(curr);
        const node = this.nodes.get(curr)!;
        for (const e of node.edges) {
          if (!visited.has(e.to)) {
            visited.add(e.to);
            queue.push(e.to);
          }
        }
      }
      if (comp.length > bestComp.length) {
        bestComp = comp;
      }
    }
    this.mainComponentIds = bestComp;
  }

  findNearestRoadPoint(x: number, z: number): Point2D {
    const id = this.findNearestNodeId(x, z);
    if (id === null) return { x, z };
    const n = this.nodes.get(id)!;
    return { x: n.x, z: n.z };
  }

  private findNearestNodeId(x: number, z: number): number | null {
    let bestId: number | null = null;
    let bestDistSq = Infinity;
    for (const id of this.mainComponentIds) {
      const n = this.nodes.get(id)!;
      const dx = n.x - x;
      const dz = n.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestId = id;
      }
    }
    return bestId;
  }

  findShortestRoute(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
  ): { points: Point2D[]; distanceM: number } {
    const startId = this.findNearestNodeId(startX, startZ);
    const goalId = this.findNearestNodeId(goalX, goalZ);

    if (startId === null || goalId === null) {
      return {
        points: [{ x: startX, z: startZ }, { x: goalX, z: goalZ }],
        distanceM: Math.hypot(goalX - startX, goalZ - startZ),
      };
    }

    const goalNode = this.nodes.get(goalId)!;
    const gScore = new Map<number, number>([[startId, 0]]);
    const cameFrom = new Map<number, number>();
    const open = new MinHeap<number>();
    const closed = new Set<number>();

    const startNode = this.nodes.get(startId)!;
    open.push(
      startId,
      Math.hypot(goalNode.x - startNode.x, goalNode.z - startNode.z) * 0.85,
    );

    let found = false;
    let steps = 0;
    while (open.size > 0 && steps < 45000) {
      steps++;
      const current = open.pop()!;
      if (current === goalId) {
        found = true;
        break;
      }
      if (closed.has(current)) continue;
      closed.add(current);

      const currNode = this.nodes.get(current)!;
      const currG = gScore.get(current)!;

      for (const edge of currNode.edges) {
        if (closed.has(edge.to)) continue;
        const tentativeG = currG + edge.cost;
        const prevG = gScore.get(edge.to);
        if (prevG === undefined || tentativeG < prevG) {
          cameFrom.set(edge.to, current);
          gScore.set(edge.to, tentativeG);
          const nextNode = this.nodes.get(edge.to)!;
          const h = Math.hypot(goalNode.x - nextNode.x, goalNode.z - nextNode.z) * 0.85;
          open.push(edge.to, tentativeG + h);
        }
      }
    }

    if (!found) {
      return {
        points: [{ x: startX, z: startZ }, { x: goalX, z: goalZ }],
        distanceM: Math.hypot(goalX - startX, goalZ - startZ),
      };
    }

    const pathNodes: Point2D[] = [];
    let cur: number | undefined = goalId;
    while (cur !== undefined) {
      const n = this.nodes.get(cur)!;
      pathNodes.push({ x: n.x, z: n.z });
      cur = cameFrom.get(cur);
    }
    pathNodes.reverse();

    const points: Point2D[] = [{ x: startX, z: startZ }, ...pathNodes, { x: goalX, z: goalZ }];
    let distanceM = 0;
    for (let i = 0; i < points.length - 1; i++) {
      distanceM += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    }

    return { points, distanceM };
  }
}

export class RouteLine3D {
  readonly line: THREE.Line;

  constructor() {
    const geom = new THREE.BufferGeometry();
    const mat = new THREE.LineBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.85,
    });
    this.line = new THREE.Line(geom, mat);
    this.line.visible = false;
    this.line.frustumCulled = false;
  }

  setRoute(points: Point2D[] | null): void {
    if (!points || points.length < 2) {
      this.line.visible = false;
      return;
    }
    const arr = new Float32Array(points.length * 3);
    for (let i = 0; i < points.length; i++) {
      arr[i * 3] = points[i].x;
      arr[i * 3 + 1] = 0.32;
      arr[i * 3 + 2] = points[i].z;
    }
    this.line.geometry.dispose();
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.line.geometry = geom;
    this.line.visible = true;
  }
}
