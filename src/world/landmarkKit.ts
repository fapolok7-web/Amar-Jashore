import * as THREE from 'three';
import { tradeOf, type ShopOpening } from './shops';
import type { Point2D } from './projection';

/** What a surface is made of; each becomes one draw call per landmark. */
export type Finish = 'plaster' | 'brick' | 'flood' | 'glass' | 'tin';

export interface SignStyle {
  title: string;
  subtitle?: string;
  /** Left out: bare letters fixed to the wall. */
  background?: string;
  color: string;
  poster?: number;
  /** Edge around the letters, for those standing free. */
  outline?: string;
  /** Painted at half the size, to save room on the sheet. */
  small?: boolean;
}

/** A wall seen from outside: u runs to the viewer's right, y up, d out of the wall. */
export interface Face {
  index: number;
  length: number;
  ox: number; oz: number;
  ux: number; uz: number;
  nx: number; nz: number;
}

/**
 * Numbers for the graphics card, in a typed array that grows. Every kit writes into the same few and copies out what it
 * used: over a thousand houses on ordinary arrays kept the browser clearing memory for half of the time they took.
 */
export class Pad<T extends Float32Array | Int8Array | Uint16Array | Uint32Array> {
  length = 0;
  constructor(private data: T) {}
  /** Makes room for `count` more and returns where they go. */
  room(count: number): T {
    if (this.length + count > this.data.length) {
      const bigger = new (this.data.constructor as new (size: number) => T)(Math.max(this.data.length * 2, this.length + count));
      bigger.set(this.data);
      this.data = bigger;
    }
    return this.data;
  }
  push(...values: number[]): void {
    const data = this.room(values.length);
    for (const value of values) data[this.length++] = value;
  }
  taken(): T { return this.data.slice(0, this.length) as T; }
}
class Surface {
  private readonly positions = new Pad(new Float32Array(6144));
  private readonly normals = new Pad(new Int8Array(6144));
  private readonly colors = new Pad(new Uint16Array(6144));
  add(x: number, y: number, z: number, nx: number, ny: number, nz: number, tone: THREE.Color): void {
    const { positions, normals, colors } = this;
    const i = positions.length;
    const [p, n, c] = [positions.room(3), normals.room(3), colors.room(3)];
    p[i] = x; p[i + 1] = y; p[i + 2] = z;
    n[i] = Math.round(nx * 127); n[i + 1] = Math.round(ny * 127); n[i + 2] = Math.round(nz * 127);
    c[i] = Math.round(tone.r * 65535); c[i + 1] = Math.round(tone.g * 65535); c[i + 2] = Math.round(tone.b * 65535);
    positions.length = normals.length = colors.length = i + 3;
  }
  /** The shape so far; the surface is empty again afterwards. */
  take(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions.taken(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals.taken(), 3, true));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors.taken(), 3, true));
    this.positions.length = this.normals.length = this.colors.length = 0;
    return geometry;
  }
}
/** Surfaces no kit is writing to. */
const spare: Surface[] = [];

const ATLAS_W = 2048;
const ATLAS_H = 4096;

/** Lettering for every landmark, in one picture. */
export class SignAtlas {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  /** Rows of signs, each filled from the left. */
  private readonly shelves: { x: number; y: number; height: number }[] = [];
  private used = 0;
  readonly material: THREE.MeshStandardMaterial;

  constructor() {
    this.canvas.width = ATLAS_W;
    this.canvas.height = ATLAS_H;
    this.ctx = this.canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(this.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    this.material = new THREE.MeshStandardMaterial({
      map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.06, roughness: 0.6, transparent: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
  }

  private readonly drawn = new Map<string, [number, number, number, number]>();

  /** Where a sign is on the sheet: left, bottom, right, top as texture coordinates. Repeated signs are drawn once. */
  draw(style: SignStyle, aspect: number): [number, number, number, number] {
    const key = `${JSON.stringify(style)} ${aspect.toFixed(1)}`;
    let place = this.drawn.get(key);
    if (!place) this.drawn.set(key, place = this.paint(style, aspect));
    return place;
  }

  private paint({ title, subtitle, background, color, poster, outline, small }: SignStyle, aspect: number): [number, number, number, number] {
    const { ctx } = this;
    let h = small ? 46 : poster === undefined ? 92 : 116;
    let w = Math.round(h * aspect);
    if (w > 820) [w, h] = [820, Math.round(820 / aspect)];
    let shelf = this.shelves.find((row) => row.height >= h && row.height < h * 1.3 && row.x + w <= ATLAS_W);
    if (!shelf) {
      if (this.used + h > ATLAS_H) throw new Error(`No room left on the landmark sign sheet for "${title}"`);
      this.shelves.push(shelf = { x: 0, y: this.used, height: h });
      this.used += h + 4;
    }
    const { x, y } = shelf;
    shelf.x += w + 4;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(x, y, w, h);
    }
    if (poster !== undefined) {
      const sky = ctx.createLinearGradient(x, y, x + w, y + h);
      const tones = [['#f4a340', '#a3162a'], ['#2d7fb8', '#1a1440'], ['#e4d049', '#17774c']][poster % 3];
      sky.addColorStop(0, tones[0]);
      sky.addColorStop(1, tones[1]);
      ctx.fillStyle = sky;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#1c1118c0';
      for (let i = 0; i < 4; i++) {
        const cx = x + w * (0.14 + i * 0.24);
        const r = h * (i % 2 ? 0.17 : 0.22);
        ctx.beginPath();
        ctx.arc(cx, y + h * 0.36, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - r * 1.5, y + h * 0.36 + r * 0.9, r * 3, h);
      }
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = subtitle ? h * 0.46 : h * (poster === undefined ? 0.66 : 0.34);
    ctx.font = `800 ${size}px Anek, "Nirmala UI", "Noto Sans Bengali", sans-serif`;
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = h * 0.09;
      ctx.lineJoin = 'round';
      ctx.strokeText(title, x + w / 2, y + h * 0.54, w * 0.95);
    }
    ctx.fillText(title, x + w / 2, y + h * (poster !== undefined ? 0.8 : subtitle ? 0.36 : 0.54), w * 0.95);
    if (subtitle) {
      ctx.font = `700 ${h * 0.25}px Anek, "Nirmala UI", sans-serif`;
      ctx.fillText(subtitle, x + w / 2, y + h * 0.78, w * 0.95);
    }
    return [x / ATLAS_W, 1 - (y + h) / ATLAS_H, (x + w) / ATLAS_W, 1 - y / ATLAS_H];
  }
}

/** Moves every wall inwards (or outwards if negative), keeping corners sharp. */
export function inset(outline: readonly Point2D[], distance: number): Point2D[] {
  const count = outline.length;
  return outline.map((p, i) => {
    const before = outline[(i + count - 1) % count];
    const after = outline[(i + 1) % count];
    const l1 = Math.hypot(p.x - before.x, p.z - before.z);
    const l2 = Math.hypot(after.x - p.x, after.z - p.z);
    const n1 = { x: (p.z - before.z) / l1, z: (before.x - p.x) / l1 };
    const n2 = { x: (after.z - p.z) / l2, z: (p.x - after.x) / l2 };
    const scale = distance / Math.max(0.35, 1 + n1.x * n2.x + n1.z * n2.z);
    return { x: p.x - (n1.x + n2.x) * scale, z: p.z - (n1.z + n2.z) * scale };
  });
}

const TONES = new Map<number, THREE.Color>();
/** Paint as the renderer wants it; the conversion is dear and the same few hundred colours come back all the time. */
function toneOf(color: number): THREE.Color {
  let tone = TONES.get(color);
  if (!tone) TONES.set(color, tone = new THREE.Color(color));
  return tone;
}

/** Collects the parts of one landmark. */
export class LandmarkKit {
  readonly faces: Face[];
  private readonly surfaces = new Map<Finish, Surface>();
  private readonly signs = { positions: [] as number[], normals: [] as number[], uv: [] as number[], index: [] as number[] };
  private tone = new THREE.Color();
  /** Power poles: they are drawn on their own, since a car can knock them over. */
  readonly poles: { x: number; z: number; yaw: number }[] = [];

  /** Ground-floor openings left dark: somebody trades there. */
  private readonly openings: { face: Face; u0: number; u1: number; y0: number; y1: number }[] = [];
  private readonly titles: { face: Face; u0: number; u1: number; y: number; title: string }[] = [];

  constructor(readonly outline: readonly Point2D[], private readonly atlas: SignAtlas) {
    this.faces = LandmarkKit.facesOf(outline);
  }

  static facesOf(outline: readonly Point2D[]): Face[] {
    return outline.map((a, index) => {
      const b = outline[(index + 1) % outline.length];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const ux = (a.x - b.x) / length;
      const uz = (a.z - b.z) / length;
      return { index, length, ox: b.x, oz: b.z, ux, uz, nx: -uz, nz: ux };
    });
  }

  /** The wall that looks most nearly towards (nx, nz), longer walls first. */
  facing(nx: number, nz: number): Face {
    return this.faces.reduce((best, face) =>
      (face.nx * nx + face.nz * nz) * Math.min(face.length, 40) > (best.nx * nx + best.nz * nz) * Math.min(best.length, 40) ? face : best);
  }

  point(face: Face, u: number, d: number): Point2D {
    return { x: face.ox + face.ux * u + face.nx * d, z: face.oz + face.uz * u + face.nz * d };
  }

  private surface(finish: Finish): Surface {
    let surface = this.surfaces.get(finish);
    if (!surface) this.surfaces.set(finish, surface = spare.pop() ?? new Surface());
    return surface;
  }

  /** Four corners, anticlockwise as seen from the front. */
  quad(corners: number[][], color: number, finish: Finish = 'plaster'): void {
    const [a, b, c, d] = corners;
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const out = this.surface(finish);
    const tone = toneOf(color);
    out.add(a[0], a[1], a[2], nx, ny, nz, tone);
    out.add(b[0], b[1], b[2], nx, ny, nz, tone);
    out.add(c[0], c[1], c[2], nx, ny, nz, tone);
    out.add(a[0], a[1], a[2], nx, ny, nz, tone);
    out.add(c[0], c[1], c[2], nx, ny, nz, tone);
    out.add(d[0], d[1], d[2], nx, ny, nz, tone);
  }

  private at(face: Face, u: number, y: number, d: number): number[] {
    return [face.ox + face.ux * u + face.nx * d, y, face.oz + face.uz * u + face.nz * d];
  }

  /** A flat pane on a wall. */
  pane(face: Face, u0: number, u1: number, y0: number, y1: number, d: number, color: number, finish: Finish = 'glass'): void {
    const dark = (color >> 16) < 0x22 && ((color >> 8) & 255) < 0x22 && (color & 255) < 0x22;
    if (dark && finish === 'plaster' && d > 0 && d < 0.04 && y0 < 0.4 && y1 > 2 && y1 < 3.3 && u1 - u0 > 1.3) this.openings.push({ face, u0, u1, y0, y1 });
    this.quad([this.at(face, u0, y0, d), this.at(face, u1, y0, d), this.at(face, u1, y1, d), this.at(face, u0, y1, d)], color, finish);
  }

  /** A block standing on a wall; its hidden back is left out. `lean` pushes the top outwards. */
  box(face: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, color: number, finish: Finish = 'plaster', lean = 0): void {
    const p = (u: number, y: number, d: number) => this.at(face, u, y, d + (y === y1 ? lean : 0));
    this.quad([p(u0, y0, d1), p(u1, y0, d1), p(u1, y1, d1), p(u0, y1, d1)], color, finish);
    this.quad([p(u1, y0, d1), p(u1, y0, d0), p(u1, y1, d0), p(u1, y1, d1)], color, finish);
    this.quad([p(u0, y0, d0), p(u0, y0, d1), p(u0, y1, d1), p(u0, y1, d0)], color, finish);
    this.quad([p(u0, y1, d1), p(u1, y1, d1), p(u1, y1, d0), p(u0, y1, d0)], color, finish);
    if (y0 > 0.05) this.quad([p(u0, y0, d0), p(u1, y0, d0), p(u1, y0, d1), p(u0, y0, d1)], color, finish);
  }

  geometry(source: THREE.BufferGeometry, matrix: THREE.Matrix4, color: number, finish: Finish = 'plaster', skipBack = false): void {
    const flat = source.index ? source.toNonIndexed() : source;
    const position = flat.getAttribute('position');
    const normal = flat.getAttribute('normal');
    const turn = new THREE.Matrix3().getNormalMatrix(matrix);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const out = this.surface(finish);
    this.tone = toneOf(color);
    for (let i = 0; i < position.count; i++) {
      if (skipBack && normal.getZ(i) < -0.9) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
      out.add(v.x, v.y, v.z, n.x, n.y, n.z, this.tone);
    }
  }

  frame(face: Face, u = 0, y = 0, d = 0): THREE.Matrix4 {
    const [x, , z] = this.at(face, u, y, d);
    return new THREE.Matrix4().set(face.ux, 0, face.nx, x, 0, 1, 0, y, face.uz, 0, face.nz, z, 0, 0, 0, 1);
  }

  /** A cut-out drawn in wall coordinates, from d0 to d1. The side towards the building is left out. */
  plate(face: Face, shape: THREE.Shape, d0: number, d1: number, color: number, finish: Finish = 'plaster', bend?: (u: number) => number): void {
    const solid = d1 - d0 > 0.001;
    const source: THREE.BufferGeometry = solid
      ? new THREE.ExtrudeGeometry(shape, { depth: d1 - d0, bevelEnabled: false, curveSegments: 8 })
      : new THREE.ShapeGeometry(shape, 6);
    if (bend) {
      const position = source.getAttribute('position');
      for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) + bend(position.getX(i)));
    }
    this.geometry(source, this.frame(face, 0, 0, d0), color, finish, true);
  }

  /** A whole floor or roof plate with its edge. */
  slab(outline: readonly Point2D[], y0: number, y1: number, color: number, finish: Finish = 'plaster', underside = true): void {
    const triangles = THREE.ShapeUtils.triangulateShape(outline.map(({ x, z }) => new THREE.Vector2(x, z)), []);
    const out = this.surface(finish);
    this.tone = toneOf(color);
    for (const [a, b, c] of triangles) {
      const [p, q, r] = [outline[a], outline[b], outline[c]];
      const up = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z) > 0;
      for (const [y, ny] of underside ? [[y1, 1], [y0, -1]] : [[y1, 1]]) {
        for (const s of up === (ny > 0) ? [p, q, r] : [p, r, q]) out.add(s.x, y, s.z, 0, ny, 0, this.tone);
      }
    }
    if (y1 - y0 > 0.01) this.walls(outline, y0, y1, color, finish);
  }

  walls(outline: readonly Point2D[], y0: number, y1: number, color: number, finish: Finish = 'plaster'): void {
    for (const face of LandmarkKit.facesOf(outline)) this.pane(face, 0, face.length, y0, y1, 0, color, finish);
  }

  /** A run of arches open to the floor behind them. Returns the width of one bay. */
  arcade(face: Face, u0: number, u1: number, y0: number, y1: number, options: {
    bay: number; pier: number; spring: number; rise: number; thick: number;
    color: number; trim?: number; finish?: Finish; trimWidth?: number;
  }): number {
    const { pier, spring, rise, thick, color, trim, finish = 'plaster', trimWidth = 0.24 } = options;
    const count = Math.max(1, Math.round((u1 - u0) / options.bay));
    const bay = (u1 - u0) / count;
    const half = bay / 2 - pier;
    const steps = 6;
    const wall: THREE.Vector2[] = [new THREE.Vector2(u0, y1), new THREE.Vector2(u0, y0)];
    for (let i = 0; i < count; i++) {
      const middle = u0 + (i + 0.5) * bay;
      const curve = (grow: number) => Array.from({ length: steps + 1 }, (_, k) => {
        const angle = Math.PI * (1 - k / steps);
        return new THREE.Vector2(middle + Math.cos(angle) * (half + grow), spring + Math.sin(angle) * (rise + grow));
      });
      wall.push(new THREE.Vector2(middle - half, y0), ...curve(0), new THREE.Vector2(middle + half, y0));
      if (trim !== undefined) this.plate(face, new THREE.Shape([...curve(0), ...curve(trimWidth).reverse()]), 0, 0.09, trim, finish);
    }
    wall.push(new THREE.Vector2(u1, y0), new THREE.Vector2(u1, y1));
    this.plate(face, new THREE.Shape(wall), -thick, 0, color, finish);
    return bay;
  }

  sign(face: Face, u0: number, u1: number, y0: number, y1: number, d: number, style: SignStyle, lean = 0): void {
    if (style.title) this.titles.push({ face, u0, u1, y: y0, title: style.title });
    const [left, bottom, right, top] = this.atlas.draw(style, (u1 - u0) / (y1 - y0));
    const base = this.signs.positions.length / 3;
    this.signs.positions.push(...this.at(face, u0, y0, d), ...this.at(face, u1, y0, d), ...this.at(face, u1, y1, d + lean), ...this.at(face, u0, y1, d + lean));
    for (let i = 0; i < 4; i++) this.signs.normals.push(face.nx, 0, face.nz);
    this.signs.uv.push(left, bottom, right, bottom, right, top, left, top);
    this.signs.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** The shops of this house, each selling what the board above it says. */
  shops(): ShopOpening[] {
    return this.openings.flatMap(({ face, u0, u1, y0, y1 }) => {
      const count = Math.max(1, Math.round((u1 - u0) / 2.9));
      const width = (u1 - u0) / count;
      return Array.from({ length: count }, (_, i): ShopOpening => {
        const u = u0 + (i + 0.5) * width;
        const board = this.titles.find((sign) => sign.face.index === face.index && u > sign.u0 - 0.6 && u < sign.u1 + 0.6 && sign.y > 1.9 && sign.y < 5.5);
        const middle = this.point(face, u, 0.045);
        return { ...middle, y: y0, yaw: Math.atan2(face.nx, face.nz), width: width - (count > 1 ? 0.14 : 0), height: y1 - y0,
          kind: tradeOf(board?.title, Math.abs(middle.x * 0.37 + middle.z * 0.53)), glass: false, front: true };
      });
    });
  }

  build(materials: Record<Finish, THREE.Material>): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [finish, surface] of this.surfaces) {
      const mesh = new THREE.Mesh(surface.take(), materials[finish]);
      spare.push(surface);
      mesh.name = `landmark ${finish}`;
      mesh.castShadow = finish !== 'glass';
      mesh.receiveShadow = true;
      meshes.push(mesh);
    }
    this.surfaces.clear();
    const { positions, normals, uv, index } = this.signs;
    if (index.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, this.atlas.material);
      mesh.name = 'landmark lettering';
      meshes.push(mesh);
    }
    return meshes;
  }
}

const NOISE = `
  varying vec3 vPlace;
  varying float vAlong;
  uniform float cityNight;
  float markHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float markNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(markHash(i), markHash(i + vec2(1.0, 0.0)), f.x), mix(markHash(i + vec2(0.0, 1.0)), markHash(i + 1.0), f.x), f.y);
  }
`;

export function landmarkMaterials(night: { value: number }): Record<Finish, THREE.MeshStandardMaterial> {
  const make = (finish: Finish): THREE.MeshStandardMaterial => {
    const glass = finish === 'glass';
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: glass ? 0.08 : 0.88, metalness: glass ? 0.25 : 0 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.cityNight = night;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying float vAlong;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;\nvAlong = dot(position.xz, vec2(normal.z, -normal.x) / max(length(normal.xz), 0.01));');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`);
      if (glass) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          float lit = step(0.62, markHash(floor(vec2((vPlace.x + vPlace.z) / 2.3, vPlace.y / 3.2))));
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * (0.05 + lit * 0.5) * cityNight;
        `);
        return;
      }
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float along = vPlace.x + vPlace.z;
        float streak = markNoise(vec2(along * 2.3, vPlace.y * 0.18)) * 0.55 + markNoise(vec2(along * 0.4, vPlace.y * 0.35)) * 0.45;
        diffuseColor.rgb *= 0.82 + streak * 0.3;
        float foot = 1.0 - smoothstep(0.0, 1.1, vPlace.y + (streak - 0.5) * 0.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.52, 0.42), foot * 0.6);
        ${finish === 'brick' ? `
        float row = vPlace.y / 0.085;
        vec2 cell = vec2(vAlong / 0.26 + 0.5 * mod(floor(row), 2.0), row);
        vec2 soft = fwidth(cell);
        vec2 edge = min(fract(cell), 1.0 - fract(cell));
        float joint = 1.0 - min(smoothstep(0.02, 0.05 + soft.x, edge.x), smoothstep(0.05, 0.12 + soft.y, edge.y));
        float near = 1.0 - smoothstep(0.25, 0.8, soft.y);
        diffuseColor.rgb *= mix(1.0, 0.84 + 0.32 * markHash(floor(cell)), near);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.37, 0.32), joint * 0.55 * near);` : ''}
        ${finish === 'tin' ? `
        // Corrugated iron: ribs, overlapping sheets, and rust creeping from the edges
        float wave = vAlong / 0.12;
        float soft = fwidth(wave);
        diffuseColor.rgb *= 1.0 + 0.26 * sin(wave * 6.2832) * (1.0 - smoothstep(0.2, 0.6, soft));
        float panel = markHash(vec2(floor(vAlong / 0.82), floor(vPlace.y / 1.9)));
        float rust = smoothstep(0.45, 0.8, markNoise(vec2(vAlong * 0.9, vPlace.y * 0.8)) * 0.6 + panel * 0.4);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.85 + panel * 0.3), vec3(0.23, 0.09, 0.045), rust * 0.6);` : ''}
      `);
      if (finish === 'flood') {
        // The Collectorate is lit up along its walls every evening
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          float lamp = 0.25 + 0.75 * exp(-1.1 * fract((vPlace.y - 0.8) / 3.9) * 3.0);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.66, 0.32) * lamp * 0.9 * cityNight;
        `);
      }
    };
    material.customProgramCacheKey = () => `landmark-${finish}`;
    return material;
  };
  return { plaster: make('plaster'), brick: make('brick'), flood: make('flood'), glass: make('glass'), tin: make('tin') };
}
