import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TREE_KINDS = ['rain', 'coconut', 'palm', 'neem', 'mango', 'banyan', 'debdaru'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

/** Metres at size 1, plus trunk radius at bumper height for collisions. */
export const TREE_SHAPE: Record<TreeKind, { height: number; spread: number; trunk: number }> = {
  rain: { height: 10.5, spread: 5.6, trunk: 0.36 },
  coconut: { height: 11, spread: 3.3, trunk: 0.17 },
  palm: { height: 9.6, spread: 2.5, trunk: 0.25 },
  neem: { height: 8.8, spread: 3.3, trunk: 0.24 },
  mango: { height: 7.8, spread: 3.7, trunk: 0.29 },
  banyan: { height: 10.2, spread: 5.9, trunk: 0.62 },
  debdaru: { height: 10.4, spread: 1.35, trunk: 0.16 },
};

export function seeded(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function canvasTexture(size: number, paint: (ctx: CanvasRenderingContext2D) => void, srgb: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Colour and cut-out are separate textures: the colour stays opaque right past leaf edges, which avoids the
 * dark fringe that a transparent canvas produces when it is filtered.
 */
interface CutoutMaps { map: THREE.CanvasTexture; alphaMap: THREE.CanvasTexture }

function leafMaps(): CutoutMaps {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, mask: boolean) => {
    const random = seeded(77);
    ctx.fillStyle = mask ? '#000000' : '#435428';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 235; i++) {
      const radius = Math.sqrt(random()) * 104;
      const angle = random() * Math.PI * 2;
      const x = size / 2 + Math.cos(angle) * radius;
      const y = size / 2 + Math.sin(angle) * radius;
      const length = 10 + random() * 11;
      const tilt = angle + (random() - 0.5) * 2.1;
      const light = 26 + i / 235 * 20 + random() * 9;
      const hue = 78 + random() * 26;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.fillStyle = mask ? '#ffffff' : `hsl(${hue.toFixed(0)}, 34%, ${(light * 0.86).toFixed(0)}%)`;
      ctx.beginPath();
      ctx.moveTo(-length, 0);
      ctx.quadraticCurveTo(0, -length * 0.52, length, 0);
      ctx.quadraticCurveTo(0, length * 0.52, -length, 0);
      ctx.fill();
      if (!mask) {
        ctx.strokeStyle = `hsla(${hue.toFixed(0)}, 38%, ${(light + 13).toFixed(0)}%, 0.6)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-length * 0.9, 0);
        ctx.lineTo(length * 0.9, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
  return {
    map: canvasTexture(size, (ctx) => draw(ctx, false), true),
    alphaMap: canvasTexture(size, (ctx) => draw(ctx, true), false),
  };
}

/** One pinnate frond, rib along +U. `fan` draws the palmyra's round fan leaf instead. */
function frondMaps(fan: boolean): CutoutMaps {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, mask: boolean) => {
    const random = seeded(fan ? 19 : 41);
    ctx.fillStyle = mask ? '#000000' : fan ? '#5c6e3a' : '#5a7032';
    ctx.fillRect(0, 0, size, size);
    const stroke = (x0: number, y0: number, x1: number, y1: number, width: number, color: string) => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length * width;
      const ny = dx / length * width;
      ctx.fillStyle = mask ? '#ffffff' : color;
      ctx.beginPath();
      ctx.moveTo(x0 + nx * 0.5, y0 + ny * 0.5);
      ctx.quadraticCurveTo((x0 + x1) / 2 + nx, (y0 + y1) / 2 + ny, x1, y1);
      ctx.quadraticCurveTo((x0 + x1) / 2 - nx, (y0 + y1) / 2 - ny, x0 - nx * 0.5, y0 - ny * 0.5);
      ctx.fill();
    };
    if (fan) {
      stroke(0, 128, 120, 128, 5, '#8b8a4f');
      for (let i = 0; i <= 30; i++) {
        const angle = -1.95 + i / 30 * 3.9;
        const reach = 120 + random() * 12;
        stroke(112, 128, 112 + Math.cos(angle) * reach, 128 + Math.sin(angle) * reach, 8.5,
          `hsl(${76 + random() * 14}, 34%, ${29 + random() * 17}%)`);
      }
      return;
    }
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      const reach = Math.sin(Math.min(1, t * 1.16 + 0.12) * Math.PI) ** 0.6 * 112 + 8;
      for (const side of [-1, 1]) {
        const x = 12 + t * 222;
        stroke(x, 128, Math.min(254, x + reach * 0.42), 128 + side * reach * (0.9 + random() * 0.1), 4.6,
          `hsl(${72 + random() * 22}, 45%, ${27 + random() * 17}%)`);
      }
    }
    stroke(0, 128, 250, 128, 3.8, '#93924f');
  };
  return {
    map: canvasTexture(size, (ctx) => draw(ctx, false), true),
    alphaMap: canvasTexture(size, (ctx) => draw(ctx, true), false),
  };
}

export function grassMaps(): CutoutMaps {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, mask: boolean) => {
    const random = seeded(15);
    ctx.fillStyle = mask ? '#000000' : '#5b6d34';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 82; i++) {
      const x = 40 + random() * 176;
      const height = (60 + random() * 186) * (1 - Math.abs(x - 128) / 230);
      const lean = (random() - 0.5) * 70 + (x - 128) * 0.25;
      const width = 2.3 + random() * 2.2;
      ctx.fillStyle = mask ? '#ffffff' : `hsl(${60 + random() * 32}, ${26 + random() * 14}%, ${22 + random() * 20}%)`;
      ctx.beginPath();
      ctx.moveTo(x - width, size);
      ctx.quadraticCurveTo(x + lean * 0.2 - width, size - height * 0.6, x + lean, size - height);
      ctx.quadraticCurveTo(x + lean * 0.2 + width, size - height * 0.6, x + width, size);
      ctx.fill();
    }
  };
  return {
    map: canvasTexture(size, (ctx) => draw(ctx, false), true),
    alphaMap: canvasTexture(size, (ctx) => draw(ctx, true), false),
  };
}

function barkTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(128, (ctx) => {
    const random = seeded(9);
    ctx.fillStyle = '#8f8272';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 420; i++) {
      const tone = random();
      ctx.fillStyle = tone < 0.55 ? '#4a3d3066' : tone < 0.8 ? '#b8ab9855' : '#6d7a5a3d';
      ctx.fillRect(random() * 128, random() * 128, 1 + random() * 3, 6 + random() * 24);
    }
  }, true);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Collects quads and tubes, then emits one geometry with baked occlusion in the vertex colours. */
class Sculpt {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  /** Leaf card facing `out`, shaded with the soft crown normal rather than its own flat one. */
  card(center: THREE.Vector3, out: THREE.Vector3, size: number, roll: number, shade: number, soft: THREE.Vector3): void {
    const side = new THREE.Vector3(0, 1, 0).cross(out);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const up = out.clone().cross(side).normalize();
    const u = side.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
    const v = up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(side, -Math.sin(roll));
    const base = this.position.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = center.clone().addScaledVector(u, a * size * 0.5).addScaledVector(v, b * size * 0.5);
      this.position.push(p.x, p.y, p.z);
      this.normal.push(soft.x, soft.y, soft.z);
      this.uv.push((a + 1) / 2, (b + 1) / 2);
      this.color.push(shade, shade, shade);
    }
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Arching palm leaf: two half-blades folded along the rib. */
  frond(origin: THREE.Vector3, yaw: number, rise: number, length: number, width: number, droop: number, shade: number): void {
    const steps = 6;
    const dir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const base = this.position.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const out = length * (t - 0.13 * t * t * droop);
      const height = length * (rise * t - droop * t * t * 0.62);
      for (const edge of [-1, 0, 1]) {
        const fold = Math.abs(edge) * width * 0.5;
        const p = origin.clone().addScaledVector(dir, out).addScaledVector(side, edge * fold);
        this.position.push(p.x, p.y + height - fold * 0.42, p.z);
        this.normal.push(dir.x * 0.32 + side.x * edge * 0.35, 0.88, dir.z * 0.32 + side.z * edge * 0.35);
        this.uv.push(t, 0.5 + edge * 0.5);
        const tone = shade * (0.68 + 0.32 * Math.min(1, t * 2.4));
        this.color.push(tone, tone, tone);
      }
      if (i === 0) continue;
      const a = base + (i - 1) * 3;
      const b = base + i * 3;
      this.index.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }

  tube(points: THREE.Vector3[], radii: number[], sides: number, tint: [number, number, number]): void {
    const base = this.position.length / 3;
    let along = 0;
    points.forEach((p, i) => {
      if (i) along += p.distanceTo(points[i - 1]);
      const next = points[Math.min(points.length - 1, i + 1)];
      const prior = points[Math.max(0, i - 1)];
      const axis = next.clone().sub(prior).normalize();
      const u = new THREE.Vector3(0, 0, 1).cross(axis);
      if (u.lengthSq() < 1e-3) u.set(1, 0, 0);
      u.normalize();
      const v = axis.clone().cross(u);
      for (let s = 0; s <= sides; s++) {
        const angle = s / sides * Math.PI * 2;
        const n = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
        this.position.push(p.x + n.x * radii[i], p.y + n.y * radii[i], p.z + n.z * radii[i]);
        this.normal.push(n.x, n.y, n.z);
        this.uv.push(s / sides * 2, along / 1.6);
        const dirt = Math.min(1, 0.62 + p.y * 0.3);
        this.color.push(tint[0] * dirt, tint[1] * dirt, tint[2] * dirt);
      }
      if (i === 0) return;
      const row = sides + 1;
      const a = base + (i - 1) * row;
      const b = base + i * row;
      for (let s = 0; s < sides; s++) this.index.push(a + s, a + s + 1, b + s, a + s + 1, b + s + 1, b + s);
    });
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setIndex(this.index);
    return geometry;
  }
}

interface Lobe { x: number; y: number; z: number; rx: number; ry: number; cards: number; size: number }

/** Broadleaf crown made of leafy lobes around a dark core that stops the sky showing through the middle. */
function crown(random: () => number, lobes: Lobe[], center: THREE.Vector3, height: number): THREE.BufferGeometry {
  const sculpt = new Sculpt();
  const lowest = Math.min(...lobes.map((lobe) => lobe.y - lobe.ry));
  for (const lobe of lobes) {
    const middle = new THREE.Vector3(lobe.x, lobe.y, lobe.z);
    for (let i = 0; i < lobe.cards; i++) {
      // Fibonacci sphere keeps cards evenly spread; jitter hides the pattern
      const y = 1 - (i + 0.5) / lobe.cards * 1.72;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = i * 2.39996 + random() * 0.7;
      const out = new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
      const depth = 0.6 + random() * 0.32;
      const p = middle.clone().add(new THREE.Vector3(out.x * lobe.rx * depth, out.y * lobe.ry * depth, out.z * lobe.rx * depth));
      const soft = p.clone().sub(center).normalize().multiplyScalar(0.75).add(out.clone().multiplyScalar(0.35));
      soft.y += 0.55;
      soft.normalize();
      const facing = out.clone().add(new THREE.Vector3(random() - 0.5, random() * 0.5, random() - 0.5)).normalize();
      const lift = THREE.MathUtils.clamp((p.y - lowest) / Math.max(1, height - lowest), 0, 1);
      sculpt.card(p, facing, lobe.size * (0.82 + random() * 0.42), random() * Math.PI * 2, 0.62 + lift * 0.36 + random() * 0.14, soft);
    }
  }
  return sculpt.build();
}

function coreGeometry(lobes: Lobe[]): THREE.BufferGeometry {
  const merged = mergeGeometries(lobes.map((lobe) => new THREE.IcosahedronGeometry(1, 1)
    .scale(lobe.rx * 0.62, lobe.ry * 0.62, lobe.rx * 0.62).translate(lobe.x, lobe.y, lobe.z)))!;
  const count = merged.getAttribute('position').count;
  merged.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(0.58), 3));
  // Round normals, and the dense middle of the leaf texture wrapped around each core
  const normal = merged.getAttribute('normal');
  const facets = count / lobes.length;
  const at = merged.getAttribute('position');
  for (let i = 0; i < count; i++) {
    const lobe = lobes[Math.floor(i / facets)];
    const n = new THREE.Vector3(at.getX(i) - lobe.x, at.getY(i) - lobe.y + lobe.ry * 0.3, at.getZ(i) - lobe.z).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  const uv = merged.getAttribute('uv');
  for (let i = 0; i < count; i++) uv.setXY(i, 0.28 + (uv.getX(i) * 4 % 1) * 0.44, 0.28 + (uv.getY(i) * 2 % 1) * 0.44);
  const index = new Uint32Array(count);
  for (let i = 0; i < count; i++) index[i] = i;
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  return merged;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface TreeModel { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry; foliage: 'leaf' | 'frond' | 'fan' }

function buildTree(kind: TreeKind): TreeModel {
  const random = seeded(TREE_KINDS.indexOf(kind) * 971 + 13);
  const { height, spread, trunk } = TREE_SHAPE[kind];
  const wood = new Sculpt();
  if (kind === 'coconut' || kind === 'palm') {
    const lean = kind === 'coconut' ? 0.95 : 0.12;
    const top = v3(lean, height * 0.93, 0);
    const steps = 8;
    const points: THREE.Vector3[] = [];
    const radii: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      points.push(v3(lean * t * t, top.y * t, Math.sin(t * 2.6) * lean * 0.12));
      radii.push(trunk * (kind === 'coconut' ? 1.45 - Math.min(1, t * 3.4) * 0.55 - t * 0.22 : 1.18 - t * 0.38));
    }
    wood.tube(points, radii, 9, kind === 'coconut' ? [1.05, 1, 0.9] : [0.72, 0.68, 0.62]);
    const leaves = new Sculpt();
    if (kind === 'coconut') {
      for (let i = 0; i < 17; i++) {
        const tier = i / 17;
        leaves.frond(top, i * 2.39996, 0.75 - tier * 0.95, spread * (0.98 + random() * 0.2), 1.05, 0.85 + tier * 0.45, 1.06 - tier * 0.28);
      }
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        const p = top.clone().add(v3(Math.cos(a) * 0.27, -0.26 - (i % 2) * 0.12, Math.sin(a) * 0.27));
        wood.tube([p.clone().add(v3(0, 0.16, 0)), p, p.clone().add(v3(0, -0.16, 0))], [0.02, 0.15, 0.02], 6, [0.62, 0.78, 0.34]);
      }
    } else {
      for (let i = 0; i < 24; i++) {
        const tier = i / 24;
        leaves.frond(top, i * 2.39996, 1.05 - tier * 1.55, spread * (0.84 + random() * 0.16), 1.9, 0.3 + tier * 0.32, 1.04 - tier * 0.34);
      }
    }
    return { wood: wood.build(), leaves: leaves.build(), foliage: kind === 'coconut' ? 'frond' : 'fan' };
  }

  const lobes: Lobe[] = [];
  const bark: [number, number, number] = kind === 'neem' ? [0.72, 0.64, 0.55] : kind === 'debdaru' ? [0.7, 0.62, 0.52] : [0.82, 0.76, 0.68];
  if (kind === 'debdaru') {
    // Mast tree: a narrow drooping column, common along Bangladeshi school and office drives
    wood.tube([v3(0, 0, 0), v3(0.04, height * 0.5, 0), v3(0, height * 0.94, 0)], [trunk * 1.3, trunk * 0.8, 0.03], 7, bark);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      lobes.push({ x: 0, y: 1.9 + t * (height - 2.8), z: 0, rx: spread * (1 - t * 0.68), ry: height * 0.13, cards: 15 - i, size: 1.55 - t * 0.55 });
    }
  } else {
    const fork = height * (kind === 'mango' ? 0.24 : kind === 'neem' ? 0.33 : 0.32);
    const bend = (random() - 0.5) * 0.5;
    wood.tube([v3(0, -0.1, 0), v3(0, 0.45, 0), v3(bend * 0.5, fork * 0.6, 0.05), v3(bend, fork, 0.1)],
      [trunk * 1.75, trunk * 1.12, trunk, trunk * 0.94], 9, bark);
    const flat = kind === 'rain' ? 0.36 : kind === 'banyan' ? 0.5 : kind === 'mango' ? 0.68 : 0.66;
    const outer = kind === 'rain' || kind === 'banyan' ? 7 : 5;
    const lobeRadius = spread * (kind === 'rain' ? 0.46 : 0.52);
    const crownY = height - lobeRadius * flat * 1.25;
    for (let i = 0; i < outer; i++) {
      const angle = i / outer * Math.PI * 2 + random() * 0.5;
      const reach = spread * (0.5 + random() * 0.12);
      const y = crownY - (kind === 'rain' ? 0.35 : height * 0.12) - random() * height * 0.07;
      const x = Math.cos(angle) * reach + bend;
      const z = Math.sin(angle) * reach;
      lobes.push({ x, y, z, rx: lobeRadius * (0.9 + random() * 0.2), ry: lobeRadius * (flat + 0.16), cards: kind === 'banyan' ? 22 : 21, size: spread * 0.36 });
      wood.tube([v3(bend, fork - 0.12, 0.1), v3(x * 0.45 + bend * 0.4, fork + (y - fork) * 0.58, z * 0.45), v3(x * 0.92, y - 0.1, z * 0.92)],
        [trunk * 0.62, trunk * 0.36, trunk * 0.12], 6, bark);
      if (kind === 'banyan' && i % 2 === 0) {
        wood.tube([v3(x * 0.72, 0, z * 0.72), v3(x * 0.7, y * 0.5, z * 0.7), v3(x * 0.62, y - 0.3, z * 0.62)], [0.13, 0.07, 0.09], 5, [0.74, 0.66, 0.56]);
      }
    }
    lobes.push({ x: bend, y: crownY + 0.1, z: 0, rx: lobeRadius * 1.12, ry: lobeRadius * (flat + 0.32), cards: 28, size: spread * 0.36 });
  }
  const middle = v3(0, lobes.reduce((sum, lobe) => sum + lobe.y, 0) / lobes.length - spread * 0.25, 0);
  const leaves = mergeGeometries([crown(random, lobes, middle, height), coreGeometry(lobes)])!;
  return { wood: wood.build(), leaves, foliage: 'leaf' };
}

export interface FoliageMaterials {
  wood: THREE.MeshLambertMaterial;
  leaf: THREE.MeshLambertMaterial;
  frond: THREE.MeshLambertMaterial;
  fan: THREE.MeshLambertMaterial;
}

/** Adds wind sway, sunlight glowing through leaves, and a dithered fade for leaves right at the lens. */
export function applyFoliageShader(material: THREE.MeshLambertMaterial, wind: { value: number }, strength: number, nearFade: boolean): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime;')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 root = instanceMatrix[3].xz;
          float bendAmount = transformed.y * ${strength.toFixed(4)};
          transformed.x += (sin(windTime * 1.3 + root.x * 0.11 + root.y * 0.07) + 0.4 * sin(windTime * 3.7 + position.z * 1.3 + root.x)) * bendAmount;
          transformed.z += (cos(windTime * 1.1 + root.y * 0.13) + 0.4 * sin(windTime * 3.1 + position.x * 1.7 + root.y)) * bendAmount * 0.7;
        #endif
      `);
    // Leaves scatter light into the shaded side of a crown: soften the terminator and lift the ambient share
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse *= 2.0;
      reflectedLight.directDiffuse *= 0.8;
    `);
    if (!nearFade) return;
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      #include <alphatest_fragment>
      float lensDistance = length(vViewPosition);
      if (lensDistance < 7.0) {
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (grain > smoothstep(2.5, 7.0, lensDistance)) discard;
      }
    `);
  };
  material.customProgramCacheKey = () => `foliage-${strength}-${nearFade}`;
}

export function createFoliageMaterials(wind: { value: number }): FoliageMaterials {
  const cutout = ({ map, alphaMap }: CutoutMaps, strength: number) => {
    const material = new THREE.MeshLambertMaterial({
      map, alphaMap, alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide,
    });
    // Leaves are lit by the crown normal on both faces, so undo the usual back-face flip
    applyFoliageShader(material, wind, strength, true);
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      base.call(material, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    };
    return material;
  };
  const wood = new THREE.MeshLambertMaterial({ map: barkTexture(), vertexColors: true });
  applyFoliageShader(wood, wind, 0.0035, true);
  return { wood, leaf: cutout(leafMaps(), 0.0045), frond: cutout(frondMaps(false), 0.0065), fan: cutout(frondMaps(true), 0.004) };
}

export function createTreeModels(): Record<TreeKind, TreeModel> {
  return Object.fromEntries(TREE_KINDS.map((kind) => [kind, buildTree(kind)])) as Record<TreeKind, TreeModel>;
}

const ATLAS_COLUMNS = 4;
const ATLAS_ROWS = 2;
const ATLAS_CELL = 256;

/** Width and height in metres of the square photographed for each distant-tree card. */
export function impostorFrame(kind: TreeKind): number {
  const { height, spread } = TREE_SHAPE[kind];
  return Math.max(height * 1.1, spread * 2.45);
}

/** Photographs every detailed tree once; distant trees are single camera-facing cards using these pictures. */
export function bakeImpostors(
  renderer: THREE.WebGLRenderer, models: Record<TreeKind, TreeModel>, materials: FoliageMaterials,
): THREE.Texture {
  const target = new THREE.WebGLRenderTarget(ATLAS_COLUMNS * ATLAS_CELL, ATLAS_ROWS * ATLAS_CELL, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const flat = (source: THREE.MeshLambertMaterial) => new THREE.MeshBasicMaterial({
    map: source.map, alphaMap: source.alphaMap, alphaTest: source.alphaTest, vertexColors: true, side: source.side, toneMapped: false,
  });
  const baked = { wood: flat(materials.wood), leaf: flat(materials.leaf), frond: flat(materials.frond), fan: flat(materials.fan) };
  const scene = new THREE.Scene();
  const priorTarget = renderer.getRenderTarget();
  const priorColor = renderer.getClearColor(new THREE.Color());
  const priorAlpha = renderer.getClearAlpha();
  const priorAuto = renderer.autoClear;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.autoClear = false;
  TREE_KINDS.forEach((kind, i) => {
    const frame = impostorFrame(kind);
    const camera = new THREE.OrthographicCamera(-frame / 2, frame / 2, frame, 0, 0.1, 80);
    camera.position.set(0, 0, 40);
    const model = models[kind];
    const wood = new THREE.Mesh(model.wood, baked.wood);
    const leaves = new THREE.Mesh(model.leaves, baked[model.foliage]);
    scene.add(wood, leaves);
    target.viewport.set((i % ATLAS_COLUMNS) * ATLAS_CELL, Math.floor(i / ATLAS_COLUMNS) * ATLAS_CELL, ATLAS_CELL, ATLAS_CELL);
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    scene.remove(wood, leaves);
  });
  renderer.setRenderTarget(priorTarget);
  renderer.setClearColor(priorColor, priorAlpha);
  renderer.autoClear = priorAuto;
  for (const material of Object.values(baked)) material.dispose();
  return target.texture;
}

/** Camera-facing card material reading one species cell per instance (`cell` attribute). */
export function createImpostorMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, alphaTest: 0.38, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float cell;\nvarying vec2 vCard;')
      .replace('#include <beginnormal_vertex>', `
        vec3 cardRoot = instanceMatrix[3].xyz;
        vec3 toCamera = normalize(vec3(cameraPosition.x - cardRoot.x, 0.0, cameraPosition.z - cardRoot.z));
        vec3 objectNormal = normalize(toCamera * 0.55 + vec3(0.0, 0.8, 0.0));
      `)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * objectNormal;')
      .replace('#include <begin_vertex>', `
        vec3 cardSide = vec3(toCamera.z, 0.0, -toCamera.x);
        vec3 transformed = cardSide * position.x + vec3(0.0, position.y, 0.0);
        vCard = (vec2(mod(cell, ${ATLAS_COLUMNS}.0), floor(cell / ${ATLAS_COLUMNS}.0)) + mix(vec2(0.006), vec2(0.994), uv)) / vec2(${ATLAS_COLUMNS}.0, ${ATLAS_ROWS}.0);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCard;')
      .replace('#include <map_fragment>', `
        vec4 photo = texture2D(map, vCard);
        diffuseColor.a = photo.a;
        diffuseColor.rgb *= photo.rgb / max(photo.a, 0.02); // undo the blend with the empty background
      `)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= 2.0;\nreflectedLight.directDiffuse *= 0.8;');
  };
  return material;
}
