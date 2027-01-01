import * as THREE from 'three';
import type { OsmPark, OsmWaterway } from './osmLoader';
import type { GeoProjection, Point2D } from './projection';
import type { RoadSpatialGrid, TrafficRoad } from './roads';
import { restrictInstances, StreetInstances } from './instances';
import type { ObstacleIndex } from './obstacles';

function makeGateSignTexture(titleEn: string, titleBn: string, bgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 768, 192);

  ctx.strokeStyle = '#e8c468';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 748, 172);

  ctx.fillStyle = '#fff9eb';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(titleEn, 384, 82);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 38px "Nirmala UI", "Noto Sans Bengali", sans-serif';
  ctx.fillText(titleBn, 384, 144);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addArchGate(
  parts: StreetInstances,
  group: THREE.Group,
  cx: number,
  cz: number,
  yaw: number,
  spanWidth: number,
  titleEn: string,
  titleBn: string,
  bgHex: string,
): void {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.48, metalness: 0.25 });
  const lintelMat = new THREE.MeshStandardMaterial({ color: 0x1b3340, roughness: 0.52 });

  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const halfSpan = spanWidth * 0.5;

  for (const side of [-1, 1] as const) {
    const px = cx + rx * halfSpan * side;
    const pz = cz + rz * halfSpan * side;
    parts.add('gate plinth', cube, stoneMat, px, 0.4, pz, 0.92, 0.8, 0.92, yaw);
    parts.add('gate pillar', cube, stoneMat, px, 2.35, pz, 0.68, 3.9, 0.68, yaw);
    parts.add('gate cap', cube, trimMat, px, 4.45, pz, 0.88, 0.28, 0.88, yaw);
  }

  parts.add('gate lintel', cube, lintelMat, cx, 4.55, cz, spanWidth + 1.0, 1.05, 0.64, yaw);
  parts.add('gate cornice', cube, trimMat, cx, 5.14, cz, spanWidth + 1.25, 0.18, 0.76, yaw);

  const signTex = makeGateSignTexture(titleEn, titleBn, bgHex);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.45,
    side: THREE.FrontSide,
  });
  const signPlane = new THREE.PlaneGeometry(spanWidth * 0.86, 0.92);
  for (const face of [-1, 1] as const) {
    const sign = new THREE.Mesh(signPlane, signMat);
    const fx = Math.sin(yaw) * 0.35 * face;
    const fz = Math.cos(yaw) * 0.35 * face;
    sign.position.set(cx + fx, 4.55, cz + fz);
    sign.rotation.y = yaw + (face < 0 ? Math.PI : 0);
    group.add(sign);
  }
}

function addFlowerAndPlaygroundCluster(
  parts: StreetInstances,
  cx: number,
  cz: number,
  yaw: number,
  roads: RoadSpatialGrid,
): void {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const sphere = new THREE.IcosahedronGeometry(0.32, 0);
  const tube = new THREE.CylinderGeometry(0.06, 0.06, 1, 8);

  const planterStone = new THREE.MeshStandardMaterial({ color: 0xe6decb, roughness: 0.88 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.95 });
  const leafBush = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.88, flatShading: true });
  const flowerColors = [0xff4f7b, 0xffbe2e, 0xff6d2e, 0xc05cff, 0xffffff];
  const flowerMats = flowerColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, flatShading: true }),
  );
  const sandPadMat = new THREE.MeshStandardMaterial({ color: 0xe3ca94, roughness: 0.94 });
  const slideYellow = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42 });
  const frameBlue = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.3 });
  const swingRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48 });

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const localToWorld = (lx: number, lz: number): Point2D => ({
    x: cx + lx * cosY + lz * sinY,
    z: cz - lx * sinY + lz * cosY,
  });

  // Colorful flowerbeds
  const bedOffsets = [
    [-7.5, -2.5],
    [7.5, -2.5],
    [-7.5, 3.2],
    [7.5, 3.2],
  ];
  bedOffsets.forEach(([bx, bz], idx) => {
    const p = localToWorld(bx, bz);
    if (roads.blocksPlacement(p, 2.5, true)) return;
    parts.add('flower planter', cube, planterStone, p.x, 0.14, p.z, 3.2, 0.24, 1.5, yaw);
    parts.add('flower soil', cube, soilMat, p.x, 0.27, p.z, 2.9, 0.04, 1.2, yaw);
    for (let k = -1; k <= 1; k++) {
      const fp = localToWorld(bx + k * 0.85, bz);
      parts.add('flower bush', sphere, leafBush, fp.x, 0.40, fp.z, 1.15, 0.72, 1.15, yaw);
      parts.add('flower bloom', sphere, flowerMats[(idx + k + 5) % flowerMats.length], fp.x, 0.56, fp.z + 0.12, 0.78, 0.52, 0.78, yaw);
      parts.add('flower bloom 2', sphere, flowerMats[(idx + k + 2) % flowerMats.length], fp.x - 0.18, 0.54, fp.z - 0.12, 0.65, 0.48, 0.65, yaw);
    }
  });

  // Children's Playground (বাচ্চাদের খেলার জায়গা): sand pad + slide + swing set + see-saw
  const pg = localToWorld(0, -1.2);
  if (!roads.blocksPlacement(pg, 6.5, true)) {
    parts.add('playground pad', cube, sandPadMat, pg.x, 0.05, pg.z, 9.6, 0.06, 6.2, yaw);

    // Slide
    const sl = localToWorld(-2.8, -1.2);
    parts.add('slide tower', cube, frameBlue, sl.x, 1.05, sl.z, 0.9, 2.0, 0.9, yaw);
    parts.add('slide roof', cube, swingRed, sl.x, 2.15, sl.z, 1.1, 0.22, 1.1, yaw);
    const chutePos = localToWorld(-1.7, -1.2);
    parts.add('slide chute', cube, slideYellow, chutePos.x, 0.92, chutePos.z, 2.2, 0.14, 0.72, yaw);

    // Swing Set
    const sw = localToWorld(1.2, -1.4);
    parts.add('swing bar', tube, frameBlue, sw.x, 2.25, sw.z, 1.0, 2.9, 1.0, yaw);
    const swL = localToWorld(0.0, -1.4);
    const swR = localToWorld(2.4, -1.4);
    parts.add('swing post L', tube, frameBlue, swL.x, 1.15, swL.z, 1.2, 2.3, 1.2, yaw);
    parts.add('swing post R', tube, frameBlue, swR.x, 1.15, swR.z, 1.2, 2.3, 1.2, yaw);
    const seat1 = localToWorld(0.7, -1.4);
    const seat2 = localToWorld(1.7, -1.4);
    parts.add('swing seat 1', cube, swingRed, seat1.x, 0.65, seat1.z, 0.55, 0.08, 0.35, yaw);
    parts.add('swing seat 2', cube, slideYellow, seat2.x, 0.65, seat2.z, 0.55, 0.08, 0.35, yaw);

    // See-Saw
    const ss = localToWorld(3.4, 0.2);
    parts.add('seesaw pivot', cube, frameBlue, ss.x, 0.35, ss.z, 0.35, 0.62, 0.45, yaw);
    parts.add('seesaw plank', cube, swingRed, ss.x, 0.68, ss.z, 2.6, 0.12, 0.36, yaw);
  }
}

function pointNearWaterSegment(px: number, pz: number, a: Point2D, b: Point2D, radius: number): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-4) return Math.hypot(px - a.x, pz - a.z) <= radius;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq));
  const cx = a.x + dx * t;
  const cz = a.z + dz * t;
  return Math.hypot(px - cx, pz - cz) <= radius;
}

export function buildCollectorateAndCulverts(
  parks: OsmPark[],
  waterways: OsmWaterway[],
  corridors: TrafficRoad[],
  roads: RoadSpatialGrid,
  projection: GeoProjection,
  obstacles?: ObstacleIndex,
): { group: THREE.Group; update: (x: number, z: number) => void } {
  const group = new THREE.Group();
  group.name = 'Collectorate, Riverside Park & Culverts';
  const parts = new StreetInstances(obstacles, /gate plinth|culvert parapet|slide tower|flower planter|swing post/);

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x22292f, roughness: 0.45, metalness: 0.65 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc9c1ae, roughness: 0.88 });
  const culvertWallMat = new THREE.MeshStandardMaterial({ color: 0x6f6a5d, roughness: 0.92 });

  // 1. Jashore Collectorate Bhaban Park flowers, playground
  const collectoratePark = parks.find((p) => p.id === 'way/268859408');
  if (collectoratePark && collectoratePark.coords.length >= 3) {
    const pts = collectoratePark.coords.map(([lat, lon]) => projection.project(lat, lon));
    let cx = 0;
    let cz = 0;
    for (const p of pts) {
      cx += p.x;
      cz += p.z;
    }
    cx /= pts.length;
    cz /= pts.length;
    addFlowerAndPlaygroundCluster(parts, cx, cz, 0.45, roads);
  }

  // 1b. Jashore 250 Bed General Hospital Main Gate across hospital entrance road (-591.0, 162.7 -> -598.4, 178.5)
  const hGateX = -594.7;
  const hGateZ = 170.6;
  const hGateYaw = Math.atan2(-598.4 - -591.0, 178.5 - 162.7) + Math.PI / 2;
  addArchGate(
    parts,
    group,
    hGateX,
    hGateZ,
    hGateYaw,
    8.2,
    'JASHORE 250 BED GENERAL HOSPITAL',
    'যশোর ২৫০ শয্যা জেনারেল হাসপাতাল',
    '#7f1d1d',
  );

  // 2. Elevated Road Culverts & Bridge Parapets where roads cross rivers/canals
  const culvertDeckMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.72 });
  const culvertStripeMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d0, roughness: 0.85 });
  // Waterway stretches by 60 m square, each listed wherever a point could be within its radius
  const CELL = 60;
  const waterCells = new Map<string, Array<{ a: Point2D; b: Point2D; radius: number }>>();
  for (const w of waterways) {
    if (w.isArea) continue;
    const pts = w.coords.map(([lat, lon]) => projection.project(lat, lon));
    const radius = w.waterway === 'river' ? 12 : w.waterway === 'canal' ? 6.5 : 3.5;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const stretch = { a, b, radius };
      for (let cx = Math.floor((Math.min(a.x, b.x) - radius) / CELL); cx <= Math.floor((Math.max(a.x, b.x) + radius) / CELL); cx++) {
        for (let cz = Math.floor((Math.min(a.z, b.z) - radius) / CELL); cz <= Math.floor((Math.max(a.z, b.z) + radius) / CELL); cz++) {
          const cell = waterCells.get(`${cx},${cz}`);
          if (cell) cell.push(stretch);
          else waterCells.set(`${cx},${cz}`, [stretch]);
        }
      }
    }
  }

  const painted = [[23.17194, 89.22012], [23.17592, 89.20655]].map(([lat, lon]) => projection.project(lat, lon));
  const paintRed = new THREE.MeshStandardMaterial({ color: 0x8a2a24, roughness: 0.85 });
  const paintYellow = new THREE.MeshStandardMaterial({ color: 0xe0a82a, roughness: 0.85 });
  for (const road of corridors) {
    if (road.tier === 'path') continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 2) continue;

      const ux = dx / segLen;
      const uz = dz / segLen;
      const yaw = Math.atan2(dx, dz);
      const railYaw = yaw + Math.PI / 2;

      const samples = Math.max(2, Math.ceil(segLen / 5));
      for (let s = 0; s < samples; s++) {
        const t = (s + 0.5) / samples;
        const mx = a.x + dx * t;
        const mz = a.z + dz * t;

        const crossesWater = waterCells.get(`${Math.floor(mx / CELL)},${Math.floor(mz / CELL)}`)
          ?.some((water) => pointNearWaterSegment(mx, mz, water.a, water.b, water.radius));
        if (!crossesWater) continue;

        const span = Math.min(6.4, segLen / samples + 0.6);
        // Elevated concrete culvert bridge deck well above water (y = 0.24)
        parts.add('culvert deck', cube, culvertDeckMat, mx, -0.08, mz, span, 0.66, road.width + 0.4, railYaw);
        parts.add('culvert centerline', cube, culvertStripeMat, mx, 0.258, mz, span * 0.52, 0.015, 0.16, railYaw);

        const edgeOffset = road.width * 0.5 + 0.35;
        for (const side of [-1, 1] as const) {
          const cx = mx - uz * edgeOffset * side;
          const cz = mz + ux * edgeOffset * side;
          parts.add('culvert abutment', cube, culvertWallMat, cx, -0.55, cz, span, 1.68, 0.52, railYaw);
          if (road.tier === 'major' && painted.some((p) => Math.hypot(p.x - mx, p.z - mz) < 110)) {
            // Both bridges of the New Market bypass wear red and yellow bands
            const bands = Math.max(2, Math.round(span / 0.9));
            for (let k = 0; k < bands; k++) {
              const along = ((k + 0.5) / bands - 0.5) * span;
              parts.add(k % 2 ? 'culvert parapet red' : 'culvert parapet yellow', cube, k % 2 ? paintRed : paintYellow, cx + ux * along, 0.72, cz + uz * along, span / bands, 0.96, 0.34, railYaw);
            }
            continue;
          }
          parts.add('culvert parapet', cube, concreteMat, cx, 0.54, cz, span, 0.56, 0.38, railYaw);
          parts.add('culvert rail', cube, ironMat, cx, 1.12, cz, span, 0.09, 0.09, railYaw);
          parts.add('culvert post', cube, ironMat, cx, 0.92, cz, 0.13, 0.42, 0.13, railYaw);
        }
      }
    }
  }

  const built = parts.build('Collectorate Park, Riverside Park & Road Culverts');
  group.add(built);
  return { group, update: (x, z) => restrictInstances(built, x, z, 420) };
}
