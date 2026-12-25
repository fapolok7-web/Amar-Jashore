import * as THREE from 'three';
import type { OsmPark, OsmWaterway } from './osmLoader';
import type { BBox, GeoProjection, Point2D } from './projection';
import type { RoadSpatialGrid, TrafficRoad } from './roads';
import { polygonArea } from './geometry';
import { seeded } from './foliage';
import { restrictInstances, restrictTiles, StreetInstances, tileMesh } from './instances';
import { WATER_LEVEL, WaterIndex, waterwayWidth } from './waterIndex';

const BED_LEVEL = -1.7;

function repeating(size: number, srgb: boolean, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Tileable value noise (0..1) with `cells` lattice cells across the texture. */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  const random = seeded(seed);
  const lattice = Float32Array.from({ length: cells * cells }, () => random());
  const out = new Float32Array(size * size);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * cells;
    const v = y / size * cells;
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = smooth(u - x0);
    const fy = smooth(v - y0);
    const at = (ix: number, iy: number) => lattice[(iy % cells) * cells + ix % cells];
    out[y * size + x] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
      (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  return out;
}

/** RGB = short grass; alpha channel unused. Fine blades over mottled soil. */
function grassTexture(): THREE.CanvasTexture {
  const size = 512;
  return repeating(size, true, (ctx) => {
    const broad = tileNoise(size, 7, 3);
    const mid = tileNoise(size, 26, 8);
    const image = ctx.createImageData(size, size);
    const random = seeded(391);
    for (let i = 0; i < size * size; i++) {
      const mix = broad[i] * 0.55 + mid[i] * 0.45;
      const grain = (random() - 0.5) * 26;
      image.data.set([88 + (mix - 0.5) * 46 + grain, 100 + (mix - 0.5) * 34 + grain, 52 + (mix - 0.5) * 24 + grain * 0.7, 255], i * 4);
    }
    ctx.putImageData(image, 0, 0);
    for (let i = 0; i < 9000; i++) {
      const x = random() * size;
      const y = random() * size;
      ctx.strokeStyle = `hsla(${64 + random() * 34}, ${26 + random() * 20}%, ${20 + random() * 28}%, 0.5)`;
      ctx.lineWidth = 0.8 + random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 7, y - 3 - random() * 7);
      ctx.stroke();
    }
  });
}

/** Normal map of small wind ripples, baked from summed tileable noise. */
function rippleNormals(): THREE.CanvasTexture {
  const size = 256;
  return repeating(size, false, (ctx) => {
    const height = new Float32Array(size * size);
    for (const [cells, weight, seed] of [[6, 1, 5], [13, 0.55, 21], [29, 0.28, 34], [61, 0.12, 55]]) {
      const layer = tileNoise(size, cells, seed);
      for (let i = 0; i < height.length; i++) height[i] += layer[i] * weight;
    }
    const image = ctx.createImageData(size, size);
    const at = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 5;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 5;
      const inverse = 1 / Math.hypot(dx, dy, 1);
      image.data.set([(dx * inverse * 0.5 + 0.5) * 255, (dy * inverse * 0.5 + 0.5) * 255, (inverse * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
    ctx.putImageData(image, 0, 0);
  });
}

/**
 * Ponds are real hollows below ground level. The flat ground is skipped wherever the water mask has marked
 * the stencil buffer, which avoids cutting 700+ polygons out of the terrain mesh.
 */
function cutByWater(material: THREE.Material): void {
  material.stencilWrite = true;
  material.stencilRef = 1;
  material.stencilFunc = THREE.NotEqualStencilFunc;
}

/** Grass with bare-soil patches and large-scale colour drift, so the texture never visibly repeats. */
function groundMaterial(map: THREE.Texture, lushness: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.97, envMapIntensity: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec2 vGround;
      float groundHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float groundNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), f.x),
                   mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + 1.0), f.x), f.y);
      }
    `).replace('#include <map_fragment>', `
      vec3 fine = texture2D(map, vGround / 3.4).rgb;
      vec3 coarse = texture2D(map, vGround.yx / 23.0 + 0.37).rgb;
      float drift = groundNoise(vGround / 41.0) * 0.6 + groundNoise(vGround / 11.0) * 0.4;
      vec3 turf = fine * (0.55 + coarse.g * 3.1) * mix(vec3(0.82, 0.95, 0.72), vec3(1.2, 1.12, 0.94), drift);
      float bare = smoothstep(${(0.6 + lushness * 0.2).toFixed(2)}, ${(0.78 + lushness * 0.2).toFixed(2)}, drift + (fine.g - 0.12) * 0.9);
      vec3 soil = vec3(0.235, 0.165, 0.098) * (0.62 + fine.r * 3.4);
      diffuseColor.rgb *= mix(turf, soil, bare * 0.85);
    `);
  };
  material.customProgramCacheKey = () => `ground-${lushness}`;
  cutByWater(material);
  return material;
}

function waterMaterial(ripples: THREE.Texture, time: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0x24382a, roughness: 0.07, metalness: 0, transparent: true, opacity: 0.86, envMapIntensity: 1.25, depthWrite: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = time;
    shader.uniforms.rippleMap = { value: ripples };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater;\nuniform float waterTime;\nuniform sampler2D rippleMap;')
      .replace('#include <normal_fragment_maps>', `
        vec2 waveA = texture2D(rippleMap, vWater / 7.0 + waterTime * vec2(0.021, 0.013)).xy - 0.5;
        vec2 waveB = texture2D(rippleMap, vWater / 2.3 - waterTime * vec2(0.028, -0.034)).xy - 0.5;
        vec2 gust = texture2D(rippleMap, vWater / 61.0 + waterTime * 0.004).xy;
        float waterRange = length(vViewPosition);
        float calm = (0.1 + 0.34 * smoothstep(0.42, 0.62, gust.x)) / (1.0 + waterRange * 0.012);
        vec2 slope = (waveA * 1.2 + waveB * 0.8) * calm;
        normal = normalize((viewMatrix * vec4(slope.x, 1.0, slope.y, 0.0)).xyz);
      `)
      .replace('#include <opaque_fragment>', `
        // Glancing views show reflection, steep views let the muddy green bed through
        float facing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        diffuseColor.a = mix(0.97, 0.7, facing);
        #include <opaque_fragment>
      `);
  };
  material.customProgramCacheKey = () => 'pond-water';
  return material;
}

function cleanRing(raw: Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const p of raw) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.2) {
      out.push(p);
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= 0.2) {
      out.pop();
    }
  }
  return out;
}

function appendFlatPolygon(
  positions: number[],
  normals: number[],
  indices: number[],
  pts: Point2D[],
  y: number,
): void {
  const cleaned = cleanRing(pts);
  if (cleaned.length < 3) return;

  const contour2D = cleaned.map((p) => new THREE.Vector2(p.x, p.z));
  const faces = THREE.ShapeUtils.triangulateShape(contour2D, []);
  if (faces.length === 0) return;

  const base = positions.length / 3;
  for (const p of cleaned) {
    positions.push(p.x, y, p.z);
    normals.push(0, 1, 0);
  }
  for (const [i0, i1, i2] of faces) {
    const a = cleaned[i0];
    const b = cleaned[i1];
    const c = cleaned[i2];
    const crossY = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    if (crossY < 0) {
      indices.push(base + i0, base + i1, base + i2);
    } else {
      indices.push(base + i0, base + i2, base + i1);
    }
  }
}

interface BankBuffers { positions: number[]; normals: number[]; colors: number[]; indices: number[] }

/** Vertex-coloured earth, roughened with clods and grass flecks so shorelines do not look moulded. */
function bankMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBank;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBank = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vBank;
      float bankHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float bankNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(bankHash(i), bankHash(i + vec2(1.0, 0.0)), f.x),
                   mix(bankHash(i + vec2(0.0, 1.0)), bankHash(i + 1.0), f.x), f.y);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      float clods = bankNoise(vBank.xz * 1.3) * 0.5 + bankNoise(vBank.xz * 5.7) * 0.3 + bankNoise(vBank.xz * 19.0) * 0.2;
      diffuseColor.rgb *= 0.45 + clods * 0.95;
      float tufts = smoothstep(0.5, 0.62, clods + (vBank.y + 0.16) * 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.135, 0.045) * (0.6 + clods), tufts * 0.85);
    `);
  };
  material.customProgramCacheKey = () => 'pond-bank';
  return material;
}

const WET_MUD = [0.2, 0.155, 0.095];
const DEEP = [0.07, 0.085, 0.05];
const DRY_EARTH = [0.34, 0.25, 0.15];
const BANK_GRASS = [0.17, 0.2, 0.075];

/** Earth bank profile along one shoreline edge: grassy lip, wet mud at the waterline, slope to the bed. */
function appendBankEdge(
  out: BankBuffers, a: Point2D, b: Point2D, aOut: Point2D, bOut: Point2D, inward: number, lip: boolean,
): void {
  const rows: { offset: number; y: number; color: number[] }[] = [
    { offset: 1.5, y: 0.012, color: BANK_GRASS },
    { offset: 0.35, y: 0.13, color: BANK_GRASS },
    { offset: -0.05, y: 0.02, color: DRY_EARTH },
    { offset: -inward * 0.34, y: WATER_LEVEL + 0.06, color: WET_MUD },
    { offset: -inward, y: BED_LEVEL, color: DEEP },
  ];
  if (!lip) rows.splice(0, 2);
  const base = out.positions.length / 3;
  rows.forEach(({ offset, y, color }, i) => {
    const next = rows[Math.min(rows.length - 1, i + 1)];
    const prior = rows[Math.max(0, i - 1)];
    const run = prior.offset - next.offset;
    const drop = prior.y - next.y;
    const length = Math.hypot(run, drop) || 1;
    for (const [point, normal] of [[a, aOut], [b, bOut]] as const) {
      const shade = 0.82 + 0.36 * Math.abs(Math.sin(point.x * 1.7 + point.z * 2.3 + i));
      out.positions.push(point.x + normal.x * offset, y, point.z + normal.z * offset);
      out.normals.push(-normal.x * drop / length, run / length, -normal.z * drop / length);
      out.colors.push(color[0] * shade, color[1] * shade, color[2] * shade);
    }
    if (i === 0) return;
    const p = base + (i - 1) * 2;
    // Always wind towards the sky: shorelines arrive in either direction and a flipped face would light as black
    const at = (index: number, axis: number) => out.positions[index * 3 + axis];
    for (const [i0, i1, i2] of [[p, p + 1, p + 2], [p + 1, p + 3, p + 2]]) {
      const up = (at(i1, 2) - at(i0, 2)) * (at(i2, 0) - at(i0, 0)) - (at(i1, 0) - at(i0, 0)) * (at(i2, 2) - at(i0, 2));
      if (up >= 0) out.indices.push(i0, i1, i2);
      else out.indices.push(i0, i2, i1);
    }
  });
}

function appendPolygonBank(out: BankBuffers, raw: Point2D[], water: WaterIndex, roads?: RoadSpatialGrid): void {
  const pts = cleanRing(raw);
  if (pts.length < 3) return;
  const area = polygonArea(pts);
  const winding = Math.sign(area) || 1;
  let perimeter = 0;
  const edges = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    perimeter += length;
    return { x: (b.z - a.z) / length * winding, z: -(b.x - a.x) / length * winding };
  });
  // Shared corner normals keep neighbouring bank pieces joined, for concave ponds too
  const corners = pts.map((_, i) => {
    const p = edges[(i + edges.length - 1) % edges.length];
    const q = edges[i];
    const x = p.x + q.x;
    const z = p.z + q.z;
    const scale = Math.min(1.5, 2 / Math.max(0.6, x * x + z * z));
    return { x: x * scale, z: z * scale };
  });
  const inward = Math.min(3.1, Math.abs(area) / perimeter * 0.85);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(length / 6));
    const lerp = (p: Point2D, q: Point2D, t: number) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
    const na = corners[i];
    const nb = corners[(i + 1) % pts.length];
    for (let k = 0; k < steps; k++) {
      const p = lerp(a, b, k / steps);
      const q = lerp(a, b, (k + 1) / steps);
      const middle = lerp(p, q, 0.5);
      // Open water continues past this edge (a river mapped in pieces): no bank between them
      if (water.contains(middle.x + edges[i].x * 1.2, middle.z + edges[i].z * 1.2)) continue;
      const onRoad = [p, q, middle].some((point) => roads?.blocksPlacement(point, 1.7));
      const blend = (t: number) => {
        const n = k === 0 && t === 0 ? na : k === steps - 1 && t === 1 ? nb : edges[i];
        return n;
      };
      appendBankEdge(out, p, q, blend(0), blend(1), inward, !onRoad);
    }
  }
}

/** Flat strip along a canal or river with mitred joints. Returns the matching left/right shoreline. */
function appendWaterRibbon(
  positions: number[], normals: number[], indices: number[], raw: Point2D[], width: number, y: number,
): { left: Point2D[]; right: Point2D[]; side: Point2D[] } {
  const pts = raw.filter((p, i) => i === 0 || Math.hypot(p.x - raw[i - 1].x, p.z - raw[i - 1].z) > 0.1);
  const half = width * 0.5;
  const side = pts.map((_, i) => {
    const direction = (a: Point2D, b: Point2D) => {
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: -(b.z - a.z) / length, z: (b.x - a.x) / length };
    };
    const p = direction(pts[Math.max(0, i - 1)], pts[Math.max(1, i)]);
    const q = direction(pts[Math.min(pts.length - 2, i)], pts[Math.min(pts.length - 1, i + 1)]);
    const x = p.x + q.x;
    const z = p.z + q.z;
    const scale = Math.min(1.6, 2 / Math.max(0.5, x * x + z * z));
    return { x: x * scale, z: z * scale };
  });
  const left = pts.map((p, i) => ({ x: p.x + side[i].x * half, z: p.z + side[i].z * half }));
  const right = pts.map((p, i) => ({ x: p.x - side[i].x * half, z: p.z - side[i].z * half }));
  const base = positions.length / 3;
  pts.forEach((_, i) => {
    positions.push(left[i].x, y, left[i].z, right[i].x, y, right[i].z);
    normals.push(0, 1, 0, 0, 1, 0);
    if (i === 0) return;
    const k = base + (i - 1) * 2;
    indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  });
  return { left, right, side };
}

function flatGeometry(positions: number[], normals: number[], indices: number[], y?: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const data = new Float32Array(positions);
  if (y !== undefined) for (let i = 1; i < data.length; i += 3) data[i] = y;
  geometry.setAttribute('position', new THREE.BufferAttribute(data, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Floating leaves and lotus flowers near pond margins. */
function buildLilies(ponds: Point2D[][], roads?: RoadSpatialGrid): StreetInstances {
  const parts = new StreetInstances();
  const pad = new THREE.CircleGeometry(0.5, 11, 0.25, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2);
  const padMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, side: THREE.DoubleSide });
  const petal = new THREE.ConeGeometry(0.5, 1, 6, 1, true).rotateX(Math.PI);
  const petalMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide });
  const random = seeded(808);
  for (const raw of ponds) {
    const pts = cleanRing(raw);
    if (pts.length < 3) continue;
    const winding = Math.sign(polygonArea(pts)) || 1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 5) continue;
      for (let d = 2 + random() * 9; d < length - 2; d += 9 + random() * 22) {
        const cluster = 4 + Math.floor(random() * 9);
        for (let k = 0; k < cluster; k++) {
          const along = d + (random() - 0.5) * 4;
          const out = -(1.9 + random() * 2.6);
          const x = a.x + (b.x - a.x) * along / length + (b.z - a.z) / length * winding * out;
          const z = a.z + (b.z - a.z) * along / length - (b.x - a.x) / length * winding * out;
          if (roads?.blocksPlacement({ x, z }, 1)) continue;
          const size = 0.34 + random() * 0.5;
          parts.add('lily pad', pad, padMaterial, x, WATER_LEVEL + 0.012 + k * 0.0015, z, size, 1, size, random() * 6.28,
            [0x4b7a35, 0x3f6b33, 0x678b3c][k % 3]);
          if (k % 5 === 1) {
            parts.add('lotus', petal, petalMaterial, x, WATER_LEVEL + 0.11, z, 0.2, 0.17, 0.2, 0, random() < 0.5 ? 0xe58fb4 : 0xf6eef2);
            parts.add('lotus', petal, petalMaterial, x, WATER_LEVEL + 0.13, z, 0.12, 0.19, 0.12, 0.5, 0xf3c6d6);
          }
        }
      }
    }
  }
  return parts;
}

export function buildEnvironmentGroup(
  bbox: BBox,
  waterways: OsmWaterway[],
  parks: OsmPark[],
  projection: GeoProjection,
  roads?: RoadSpatialGrid,
  corridors: TrafficRoad[] = [],
): { group: THREE.Group; updateWater: (time: number) => void; update: (x: number, z: number) => void } {
  const group = new THREE.Group();
  group.name = 'Environment';
  const turf = grassTexture();

  // Ground plane
  const { width, depth } = projection.getBoundsMeters(bbox);
  const groundGeom = new THREE.PlaneGeometry(width + 1200, depth + 1200);
  groundGeom.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeom, groundMaterial(turf, 0));
  groundMesh.name = 'Ground';
  groundMesh.renderOrder = 6; // after everything standing on it, so hidden grass is never shaded
  const centre = projection.project((bbox.south + bbox.north) / 2, (bbox.west + bbox.east) / 2);
  groundMesh.position.set(centre.x, 0, centre.z);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  const parkPos: number[] = [];
  const parkNorm: number[] = [];
  const parkIdx: number[] = [];
  for (const park of parks) {
    const pts = park.coords.map(([lat, lon]) => projection.project(lat, lon));
    appendFlatPolygon(parkPos, parkNorm, parkIdx, pts, 0.02);
  }
  if (parkIdx.length > 0) {
    const material = groundMaterial(turf, 1);
    material.color.setHex(0xd4f0c0);
    material.polygonOffset = true;
    material.polygonOffsetFactor = material.polygonOffsetUnits = -1;
    const mesh = new THREE.Mesh(flatGeometry(parkPos, parkNorm, parkIdx), material);
    mesh.name = 'Parks';
    mesh.renderOrder = 5;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const waterPos: number[] = [];
  const waterNorm: number[] = [];
  const waterIdx: number[] = [];
  const bank: BankBuffers = { positions: [], normals: [], colors: [], indices: [] };
  const ponds: Point2D[][] = [];
  const allWater = new WaterIndex(waterways, projection);
  for (const w of waterways) {
    const pts = w.coords.map(([lat, lon]) => projection.project(lat, lon));
    if (w.isArea) {
      appendFlatPolygon(waterPos, waterNorm, waterIdx, pts, 0);
      appendPolygonBank(bank, pts, allWater, roads);
      ponds.push(pts);
      continue;
    }
    if (pts.length < 2) continue;
    const span = waterwayWidth(w.waterway);
    const { left, right, side } = appendWaterRibbon(waterPos, waterNorm, waterIdx, pts, span, 0);
    for (let i = 1; i < left.length; i++) {
      const dry = !roads?.blocksPlacement(left[i], 2) && !roads?.blocksPlacement(left[i - 1], 2);
      const flip = (p: Point2D) => ({ x: -p.x, z: -p.z });
      const length = Math.hypot(left[i].x - left[i - 1].x, left[i].z - left[i - 1].z);
      const steps = Math.max(1, Math.ceil(length / 8));
      const lerp = (p: Point2D, q: Point2D, t: number) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
      for (const [shore, normalA, normalB] of [
        [left, side[i - 1], side[i]], [right, flip(side[i - 1]), flip(side[i])],
      ] as const) for (let k = 0; k < steps; k++) {
        const p = lerp(shore[i - 1], shore[i], k / steps);
        const q = lerp(shore[i - 1], shore[i], (k + 1) / steps);
        const np = lerp(normalA, normalB, k / steps);
        const nq = lerp(normalA, normalB, (k + 1) / steps);
        if (allWater.contains((p.x + q.x) / 2 + np.x * 1.2, (p.z + q.z) / 2 + np.z * 1.2)) continue;
        appendBankEdge(bank, p, q, np, nq, span * 0.3, dry);
      }
    }
  }

  const time = { value: 0 };
  let shores: THREE.Group | null = null;
  const lilies = buildLilies(ponds, roads).build('Water lilies');
  if (waterIdx.length > 0) {
    // 1. Mark the stencil wherever a pond or river opens the ground
    const mask = new THREE.Mesh(flatGeometry(waterPos, waterNorm, waterIdx, 0), new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    }));
    mask.name = 'Water mask';
    mask.renderOrder = -50;
    // 2. Bed and banks inside the hollow, 3. the surface itself
    const bed = new THREE.Mesh(flatGeometry(waterPos, waterNorm, waterIdx, BED_LEVEL),
      new THREE.MeshLambertMaterial({ color: new THREE.Color(DEEP[0], DEEP[1], DEEP[2]) }));
    bed.name = 'Pond bed';
    const bankGeometry = flatGeometry(bank.positions, bank.normals, bank.indices);
    bankGeometry.setAttribute('color', new THREE.Float32BufferAttribute(bank.colors, 3));
    const banks = new THREE.Mesh(bankGeometry, bankMaterial());
    banks.name = 'WaterBanks';
    banks.receiveShadow = true;
    const surface = new THREE.Mesh(flatGeometry(waterPos, waterNorm, waterIdx, WATER_LEVEL), waterMaterial(rippleNormals(), time));
    // Overlapping river pieces must blend once, not twice
    surface.material.stencilWrite = true;
    surface.material.stencilRef = 1;
    surface.material.stencilFunc = THREE.EqualStencilFunc;
    surface.material.stencilZPass = THREE.IncrementStencilOp;
    surface.name = 'Waterways';
    surface.receiveShadow = true;
    shores = tileMesh(banks);
    group.add(mask, bed, shores, surface, lilies);
  }

  // Earth embankments carry streets that cross a mapped pond
  const water = new WaterIndex(waterways.filter((way) => way.isArea), projection);
  const fill = new StreetInstances();
  const block = new THREE.BoxGeometry(1, 1, 1);
  const earth = new THREE.MeshLambertMaterial({ color: 0x77613f });
  for (const road of corridors) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.3) continue;
      const steps = Math.ceil(length / 4);
      const span = length / steps;
      for (let k = 0; k < steps; k++) {
        const x = a.x + (b.x - a.x) * (k + 0.5) / steps;
        const z = a.z + (b.z - a.z) * (k + 0.5) / steps;
        if (!water.contains(x, z, Math.min(5.9, road.width * 0.5 + 1))) continue;
        const top = road.elevation - 0.03;
        fill.add('road embankment', block, earth, x, (top + BED_LEVEL) / 2, z, road.width + 2.2, top - BED_LEVEL, span + 0.5,
          Math.atan2(b.x - a.x, b.z - a.z));
      }
    }
  }
  group.add(fill.build('Road embankments'));

  return {
    group,
    updateWater(now: number) { time.value = now; },
    update(x: number, z: number) {
      if (shores) restrictTiles(shores, x, z, 520);
      restrictInstances(lilies, x, z, 130);
    },
  };
}
