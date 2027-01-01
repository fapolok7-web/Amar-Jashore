import * as THREE from 'three';
import type { GraphicsQuality } from '../store/save';
import { Crowd, setCrowdView, townsperson } from '../game/people';
import type { BuildingSpatialGrid } from './buildings';
import { heap, LAMP, Shape, STEEL, stallMaterial, WOOD, type StallPost } from './hawkers';
import { NearbyModels } from './instances';
import type { ObstacleIndex } from './obstacles';
import type { Point2D } from './projection';
import type { RoadSpatialGrid } from './roads';

/**
 * Open shops in the ground floors. What lies behind the opening is worked out for every pixel from where the camera is, so
 * one flat rectangle shows a room with full shelves, a counter, the keeper behind it and a customer inside.
 */

const KINDS = ['grocery', 'fruit', 'food', 'pharmacy', 'clothes', 'electronics', 'sweets', 'hardware', 'books', 'shoes', 'furniture', 'lobby'] as const;
export type ShopKind = (typeof KINDS)[number];

/** An opening in a wall: its middle at the bottom, and where it looks. */
export interface ShopOpening extends Point2D {
  y: number;
  /** The wall looks towards (sin yaw, cos yaw). */
  yaw: number;
  width: number;
  height: number;
  kind: ShopKind;
  /** Behind glass instead of open to the street. */
  glass: boolean;
  /** Goods and people stand in front of it. */
  front: boolean;
}

const TRADES: [ShopKind, RegExp][] = [
  ['pharmacy', /ফার্মা|ফার্মেস|মেডি|ড্রাগ|ঔষধ|সার্জিক|ডেন্টাল|pharma|medic/i],
  ['sweets', /মিষ্টি|সুইট|বেকারি|দই|sweet|bakery|bekary/i],
  ['food', /হোটেল|রেস্টু|রেস্তো|বিরিয়ানি|ভোজনালয়|কফি|কাচ্চি|চা |খানা|hotel|restaurant|cafe|biriyani/i],
  ['books', /বই|বুক|লাইব্রের|বর্ণমালা|প্রেস|book|library/i],
  ['clothes', /বস্ত্র|ফ্যাশন|শাড়ি|পাঞ্জাব|পানজাব|টেইলার|গার্মেন্ট|ম্যাক্স|বাজার|cloth|fashion/i],
  ['furniture', /ফার্নিচার|furniture/i],
  ['electronics', /মোবাইল|ইলেক|টেলিকম|বাংলালিংক|রবি|গ্রামীণ|কম্পিউটার|বিকাশ|konka|electro/i],
  ['shoes', /জুতা|বাটা|সুজ|shoe|bata/i],
  ['hardware', /হার্ডওয়্যার|মটরস|অটো|ব্যাটারি|এ্যালুমিনিয়াম|টাইলস|স্যানিটারি|kai|hardware|motor/i],
  ['grocery', /স্টোর|মুদি|store|grocer/i],
];
const ORDER: ShopKind[] = ['grocery', 'clothes', 'pharmacy', 'food', 'electronics', 'shoes', 'sweets', 'grocery', 'hardware', 'books', 'clothes', 'fruit'];

/** What is sold here: what the board above says, otherwise one trade after another. */
export function tradeOf(title: string | undefined, seed: number): ShopKind {
  return (title && TRADES.find(([, words]) => words.test(title))?.[0]) || ORDER[Math.abs(Math.floor(seed)) % ORDER.length];
}

const CELL = 512;
const WALL = 384;
const ACROSS = 4;
const DOWN = 3;

/** The shelves of every trade on top, its counter below. */
function paintRooms(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * ACROSS;
  canvas.height = CELL * DOWN;
  const ctx = canvas.getContext('2d')!;
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list: readonly string[]) => list[Math.floor(random() * list.length)];
  const rect = (x: number, y: number, w: number, h: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const disc = (x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
  const BRIGHT = ['#c8322b', '#e2b02c', '#2f7f4f', '#2f63a8', '#d9702a', '#8a3a8a', '#e9e3d2', '#1f9aa0', '#d65a8a'];
  const SOFT = ['#f2f0ea', '#9fd0c4', '#e8b9a0', '#c4d6ea', '#f0dfa0', '#ffffff', '#b9dcb0'];

  /** Shelves from wall to wall; `goods` fills one of them, standing on `floor`. */
  const shelves = (x: number, y: number, rows: number, back: string, board: string, goods: (x0: number, floor: number, high: number, row: number) => void) => {
    rect(x, y, CELL, WALL, back);
    const high = (WALL - 40) / rows;
    for (let row = 0; row < rows; row++) {
      const floor = y + 30 + (row + 1) * high;
      rect(x, floor - high + 4, CELL, 12, '#00000038');
      goods(x, floor, high - 10, row);
      rect(x, floor, CELL, 7, board);
      rect(x, floor + 7, CELL, 4, '#00000050');
    }
    for (let i = 0; i <= 3; i++) rect(x + i * (CELL - 8) / 3, y + 20, 8, WALL - 20, board);
  };
  const packets = (colors: readonly string[], small: number, large: number, label = true) => (x0: number, floor: number, high: number) => {
    for (let x = x0 + 10; x < x0 + CELL - large;) {
      const w = small + random() * (large - small);
      const h = high * (0.5 + random() * 0.42);
      const color = pick(colors);
      const same = 1 + Math.floor(random() * 3);
      for (let i = 0; i < same && x < x0 + CELL - large; i++, x += w + 2) {
        rect(x, floor - h, w, h, color);
        if (label) rect(x + 2, floor - h * 0.68, w - 4, h * 0.3, '#ffffffb0');
        rect(x + w - 3, floor - h, 3, h, '#00000030');
      }
    }
  };

  const draw: Record<ShopKind, (x: number, y: number) => void> = {
    grocery: (x, y) => shelves(x, y, 5, '#5a4632', '#8a6a44', packets(BRIGHT, 14, 32)),
    fruit: (x, y) => shelves(x, y, 4, '#4a5a3a', '#7d6238', (x0, floor, high) => {
      for (let i = 0; i < 4; i++) {
        const color = pick(['#e58a24', '#b3261e', '#86a93c', '#e3c02f', '#7b2f55', '#c86a2a']);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 9 - r; k++) disc(x0 + 20 + i * 126 + r * 6 + k * 12, floor - 8 - r * 11, 8, k % 2 ? color : `${color}d8`);
        rect(x0 + 10 + i * 126, floor - high * 0.16, 116, high * 0.16, '#a67c43');
      }
    }),
    food: (x, y) => {
      rect(x, y, CELL, WALL, '#d8c39a');
      rect(x, y + WALL * 0.55, CELL, WALL * 0.45, '#9a3f2f');
      for (let i = 0; i < 16; i++) for (let k = 0; k < 5; k++) rect(x + i * 32 + 1, y + WALL * 0.55 + k * 35 + 1, 30, 33, (i + k) % 2 ? '#b04a36' : '#a54432');
      rect(x + 40, y + 50, 190, 120, '#7a1f1a');
      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'left';
      ctx.font = '700 22px Anek, "Nirmala UI", sans-serif';
      ['কাচ্চি ১৮০', 'ভাত মাছ ১২০', 'পরোটা ১০', 'চা ১০'].forEach((line, i) => ctx.fillText(line, x + 56, y + 76 + i * 26, 160));
      for (let i = 0; i < 3; i++) { rect(x + 262 + i * 80, y + 50, 64, 84, '#4a3324'); rect(x + 268 + i * 80, y + 56, 52, 72, pick(['#6f9a5a', '#5a7f9a', '#c49a5a'])); }
      for (let i = 0; i < 3; i++) { rect(x + 30 + i * 165, y + 270, 120, 12, '#6b4a2c'); rect(x + 45 + i * 165, y + 282, 8, 90, '#4a3324'); rect(x + 130 + i * 165, y + 282, 8, 90, '#4a3324'); disc(x + 70 + i * 165, y + 264, 10, '#e9e5dc'); rect(x + 105 + i * 165, y + 245, 10, 25, '#b8d4dc'); }
    },
    pharmacy: (x, y) => shelves(x, y, 7, '#dfe8e2', '#f6f8f4', packets(SOFT.concat('#4b9f8c', '#c9584a', '#4a78b0'), 9, 22)),
    clothes: (x, y) => {
      shelves(x, y, 4, '#e6dccb', '#b89a70', (x0, floor, high, row) => {
        for (let i = 0; i < 11; i++) {
          if (row === 1 || row === 2) {
            // Hanging: shirts, sarees and panjabis
            const color = pick(BRIGHT);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(x0 + 14 + i * 45, floor - high + 10);
            ctx.lineTo(x0 + 50 + i * 45, floor - high + 10);
            ctx.lineTo(x0 + 54 + i * 45, floor - 4);
            ctx.lineTo(x0 + 10 + i * 45, floor - 4);
            ctx.fill();
            rect(x0 + 30 + i * 45, floor - high + 10, 3, high - 14, '#00000030');
          } else for (let k = 0; k < 6; k++) rect(x0 + 12 + i * 45, floor - 10 - k * 10, 40, 9, pick(BRIGHT));
        }
      });
    },
    electronics: (x, y) => shelves(x, y, 3, '#2b3a52', '#c8ccd2', (x0, floor, high, row) => {
      for (let i = 0; i < (row === 2 ? 9 : 4); i++) {
        const w = row === 2 ? 46 : 104;
        const [u, h] = [x0 + 12 + i * (w + 10), high * (row === 2 ? 0.75 : 0.66)];
        rect(u, floor - h - 4, w, h, '#101215');
        rect(u + 4, floor - h, w - 8, h - 9, pick(['#2f7fc0', '#3fa08a', '#b0563a', '#6a4fb0', '#1f9ad0']));
        rect(u + w * 0.2, floor - h * 0.6, w * 0.4, h * 0.2, '#ffffff70');
      }
    }),
    sweets: (x, y) => shelves(x, y, 4, '#f3e3c4', '#d9b46a', (x0, floor, high, row) => {
      if (row < 2) return packets(['#c8322b', '#f0c84a', '#e86a8a', '#f6f0e0', '#8a4a2a'], 34, 58)(x0, floor, high);
      for (let i = 0; i < 4; i++) {
        rect(x0 + 12 + i * 124, floor - 12, 114, 12, '#c9ced0');
        for (let k = 0; k < 8; k++) for (let r = 0; r < 3; r++) disc(x0 + 24 + i * 124 + k * 13, floor - 18 - r * 11, 7, ['#8a3a1a', '#f4ead0', '#e0902a', '#f0c0a0'][(i + row) % 4]);
      }
    }),
    hardware: (x, y) => shelves(x, y, 5, '#4d5154', '#7b7f82', (x0, floor, high, row) => {
      if (row % 2) return packets(['#c23a2d', '#2f6277', '#e0a81f', '#8d9295', '#3c7a4f'], 26, 50, false)(x0, floor, high);
      for (let i = 0; i < 11; i++) { disc(x0 + 30 + i * 45, floor - 20, 19, pick(['#1d1d1d', '#c23a2d', '#2c62a3', '#9a9fa2'])); disc(x0 + 30 + i * 45, floor - 20, 9, '#4d5154'); }
    }),
    books: (x, y) => shelves(x, y, 5, '#6b4a30', '#94693f', packets(BRIGHT, 7, 15, false)),
    shoes: (x, y) => shelves(x, y, 6, '#efe9dd', '#c9a06a', (x0, floor, high) => {
      for (let i = 0; i < 10; i++) {
        const color = pick(['#33241b', '#1f1e1c', '#b0302a', '#e9e5dc', '#2f5f93', '#8a5a34', '#d76a9a']);
        for (const s of [0, 20]) { rect(x0 + 12 + i * 49 + s, floor - high * 0.42, 17, high * 0.42, color); rect(x0 + 12 + i * 49 + s, floor - high * 0.16, 24, high * 0.16, color); }
      }
    }),
    furniture: (x, y) => {
      rect(x, y, CELL, WALL, '#c9b08a');
      for (let i = 0; i < 3; i++) { rect(x + 14 + i * 168, y + 60, 148, 310, '#6b4226'); for (const s of [0, 72]) { rect(x + 20 + i * 168 + s, y + 70, 64, 285, '#8a5a34'); disc(x + (s ? 30 : 76) + i * 168 + s, y + 215, 4, '#e0c060'); } }
      rect(x + 150, y + 262, 230, 90, '#8c2f3a');
      rect(x + 135, y + 290, 30, 80, '#a53a46');
      rect(x + 365, y + 290, 30, 80, '#a53a46');
    },
    lobby: (x, y) => {
      rect(x, y, CELL, WALL, '#d9cdb4');
      rect(x, y + 290, CELL, 94, '#7d5a3a');
      for (let i = 0; i < 4; i++) { disc(x + 75 + i * 120, y + 90, 28, '#4a3a2a'); disc(x + 75 + i * 120, y + 90, 24, '#f4f0e4'); rect(x + 74 + i * 120, y + 72, 3, 18, '#222222'); }
      for (let i = 0; i < 10; i++) for (let k = 0; k < 3; k++) rect(x + 120 + i * 28, y + 160 + k * 30, 22, 24, (i + k) % 3 ? '#a07848' : '#c9a36a');
    },
  };
  const COUNTER: Record<ShopKind, string> = {
    grocery: '#7a5a38', fruit: '#4f7a3a', food: '#8d2f26', pharmacy: '#e9f0ec', clothes: '#a88a60', electronics: '#3a4a66', sweets: '#e9d9b4',
    hardware: '#5b6266', books: '#7d5a38', shoes: '#b0905f', furniture: '#6b4226', lobby: '#5b3b24',
  };
  KINDS.forEach((kind, i) => {
    const [x, y] = [(i % ACROSS) * CELL, Math.floor(i / ACROSS) * CELL];
    draw[kind](x, y);
    // The counter: a glazed front with goods in it
    const top = y + WALL;
    rect(x, top, CELL, CELL - WALL, COUNTER[kind]);
    for (let c = 0; c < 4; c++) {
      rect(x + 10 + c * 125, top + 14, 115, 72, '#1e2428');
      for (let k = 0; k < 7; k++) {
        const color = pick(kind === 'pharmacy' ? SOFT : kind === 'sweets' ? ['#8a3a1a', '#f4ead0', '#e0902a', '#f0c0a0'] : BRIGHT);
        rect(x + 16 + c * 125 + k * 15, top + 24 + random() * 8, 12, 20, color);
        rect(x + 16 + c * 125 + k * 15, top + 58 + random() * 6, 12, 20, pick(BRIGHT));
      }
      rect(x + 10 + c * 125, top + 48, 115, 3, '#c8d0d2');
      rect(x + 14 + c * 125, top + 16, 18, 68, '#ffffff22');
    }
    rect(x, top, CELL, 8, '#d9dcd8');
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const FOLK = 8;

/**
 * Photographs four keepers from the front and four customers from behind, for the rooms. Their shaders are ordered now and
 * the picture is taken when the returned function is called, so nothing waits for the driver.
 */
function photographFolk(renderer: THREE.WebGLRenderer): { texture: THREE.Texture; take: () => void } {
  const target = new THREE.WebGLRenderTarget(FOLK * 160, 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1, 3, -4);
  const lamp = new THREE.DirectionalLight(0xffffff, 1.2);
  lamp.position.set(-2, 3, -3);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6), sun, lamp);
  const wide = 1.25; // metres for each of them
  const camera = new THREE.OrthographicCamera(-FOLK * wide / 2, FOLK * wide / 2, 2, 0, 0.1, 20);
  camera.position.z = -8;
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  setCrowdView(camera);
  const crowd = new Crowd(FOLK);
  [6, 4, 16, 9, 1, 2, 3, 5].forEach((look, i) => {
    const id = crowd.add(townsperson(look));
    crowd.place(id, ((FOLK - 1) / 2 - i) * wide, 0, 0, i < 4 ? 0 : Math.PI, 0.4, 0.02, 1, i < 4 ? -0.75 : -0.35);
  });
  crowd.commit(0, 0);
  scene.add(crowd.mesh);
  const priorTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(priorTarget);
  const take = (): void => {
    const [priorTarget, priorAlpha, priorColor] = [renderer.getRenderTarget(), renderer.getClearAlpha(), renderer.getClearColor(new THREE.Color())];
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(priorTarget);
    renderer.setClearColor(priorColor, priorAlpha);
  };
  return { texture: target.texture, take };
}

/** Kind, a number of its own and whether there is glass come in through the colour of the piece. */
function roomMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vSight;\nvarying vec2 vSize;\nflat varying vec3 vShop;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vAt = vec3(position.x * vSize.x, (position.y + 0.5) * vSize.y, 0.0);
        vec3 sight = (instanceMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        vSight = vec3(dot(sight, instanceMatrix[0].xyz) / vSize.x, sight.y, dot(sight, normalize(instanceMatrix[2].xyz)));
        vShop = instanceColor;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt;
        varying vec3 vSight;
        varying vec2 vSize;
        flat varying vec3 vShop;
        uniform sampler2D rooms;
        uniform sampler2D folk;
        uniform float shopTime;
        uniform float shopNight;
        vec3 roomTexel(vec2 uv, float kind, float lod) {
          vec2 cell = vec2(mod(kind, ${ACROSS}.0), floor(kind / ${ACROSS}.0));
          return textureLod(rooms, vec2((cell.x + clamp(uv.x, 0.02, 0.98)) / ${ACROSS}.0, 1.0 - (cell.y + 1.0 - clamp(uv.y, 0.015, 0.985)) / ${DOWN}.0), lod).rgb;
        }
        vec4 person(vec2 at, float who, float lod) {
          vec2 uv = vec2(at.x / 1.25 + 0.5, at.y / 2.0);
          if (uv.x < 0.02 || uv.x > 0.98 || uv.y < 0.0 || uv.y > 0.99) return vec4(0.0);
          vec4 seen = textureLod(folk, vec2((who + uv.x) / ${FOLK}.0, uv.y), lod);
          return vec4(seen.rgb / max(seen.a, 0.01), seen.a);
        }`)
      .replace('#include <emissivemap_fragment>', `
        float away = length(vSight);
        vec3 ray = vSight / away;
        ray.z = min(ray.z, -0.02);
        float kind = floor(vShop.x * 16.0 + 0.5);
        float own = vShop.y;
        const float DEEP = 2.9;
        float half_ = vSize.x * 0.5;
        float lod = clamp(log2(away * 0.25), 0.0, 6.0);
        float toBack = -DEEP / ray.z;
        float toSide = ((ray.x > 0.0 ? half_ : -half_) - vAt.x) / (abs(ray.x) < 1e-4 ? 1e-4 : ray.x);
        float toLevel = ((ray.y > 0.0 ? vSize.y : 0.0) - vAt.y) / (abs(ray.y) < 1e-4 ? 1e-4 : ray.y);
        float way = min(toBack, min(toSide, toLevel));
        vec3 at = vAt + ray * way;
        vec3 room;
        if (way == toBack) room = roomTexel(vec2(at.x / vSize.x + 0.5, 0.25 + 0.75 * at.y / vSize.y), kind, lod);
        else if (way == toSide) room = roomTexel(vec2(fract(own * 3.0) * 0.3 - at.z / DEEP * 0.7, 0.25 + 0.75 * at.y / vSize.y), kind, lod) * 0.78;
        else if (ray.y > 0.0) room = vec3(0.62, 0.6, 0.55) + 2.2 * smoothstep(0.09, 0.04, abs(at.z + 1.3)) * smoothstep(0.65, 0.6, abs(at.x));
        else room = mix(vec3(0.34, 0.3, 0.26), vec3(0.5, 0.47, 0.42), step(0.5, fract(floor(at.x / 0.4) * 0.5 + floor(at.z / 0.4) * 0.5)));
        room *= 1.05 - 0.13 * -at.z;
        float side = own > 0.5 ? 1.0 : -1.0;
        // The keeper, shifting about behind the counter
        float t = (-1.75 - vAt.z) / ray.z;
        vec3 p = vAt + ray * t;
        float sway = 0.13 * sin(shopTime * 0.5 + own * 40.0) + 0.02 * sin(shopTime * 2.3 + own * 9.0);
        vec4 someone = person(vec2(p.x + side * vSize.x * 0.12 + sway, p.y), floor(fract(own * 7.0) * 4.0), lod);
        if (someone.a > 0.5) room = someone.rgb;
        // The counter leaves a way through at one end
        float edge = half_ - 0.55;
        t = -1.0 / ray.z;
        p = vAt + ray * t;
        if (p.y < 0.95 && -p.x * side > -edge) room = roomTexel(vec2(p.x / vSize.x + 0.5, 0.25 * p.y / 0.95), kind, lod);
        t = (0.95 - vAt.y) / (ray.y > -1e-4 ? -1e-4 : ray.y);
        p = vAt + ray * t;
        if (ray.y < 0.0 && t > 0.0 && p.z < -1.0 && p.z > -1.45 && -p.x * side > -edge) room = vec3(0.6, 0.58, 0.52);
        // Somebody choosing, seen from behind
        t = -0.55 / ray.z;
        p = vAt + ray * t;
        for (float n = 0.0; n < 2.0; n++) {
          if (fract(own * (13.0 + n * 4.0)) < 0.22) continue;
          float stands = side * (n * 2.0 - 1.0) * (half_ - 0.5) * (0.25 + 0.6 * fract(own * (5.0 + n * 6.0)));
          someone = person(vec2(p.x - stands + 0.04 * sin(shopTime * (0.8 + n * 0.3) + own * 20.0), p.y), 4.0 + mod(floor(fract(own * 11.0) * 4.0) + n, 4.0), lod);
          if (someone.a > 0.5) room = someone.rgb * 0.9;
        }
        float shine = vShop.z * (0.03 + 0.5 * pow(1.0 - abs(ray.z), 3.0)) * (1.0 - 0.8 * shopNight);
        room = mix(room, vec3(0.5, 0.6, 0.68), shine);
        diffuseColor.rgb = vec3(0.0);
        totalEmissiveRadiance = room * mix(vec3(0.72, 0.7, 0.66), vec3(0.78, 0.7, 0.55), shopNight);`)
      .replace('#include <color_fragment>', '');
  };
  material.customProgramCacheKey = () => 'shop-rooms';
  return material;
}

const CLOTH = [0xa5324a, 0x2f5f93, 0xd0a53a, 0x2f7f73, 0xe2ddd0, 0x7b4a92, 0x33383f, 0xc9772f, 0xb23a6b];

/** What stands on the step: 2.6 m of it, the middle left open. Local -Z looks at the street, the wall is at z = 0. */
const FRONTS: Record<ShopKind, (s: Shape) => void> = {
  grocery: (s) => {
    for (const [x, z, color] of [[-1.05, -0.25, 0xe9dfc4], [-0.62, -0.25, 0xc98b3c], [1.05, -0.25, 0x8f5a34]] as const) s.can(0.2, 0.42, x, 0.21, z, 0xd8cdb0, 0.22, 9).ball(0.2, x, 0.42, z, color, 0.45, 1);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) s.box(0.14, 0.17, 0.03, (i < 2 ? -1.15 + i * 0.16 : 0.85 + (i - 2) * 0.16), 2.1 - k * 0.19, -0.12, [0xc8322b, 0xe2b02c, 0x2f7f4f, 0x2f63a8][(i + k) % 4]);
    s.box(0.42, 0.3, 0.3, 0.62, 0.15, -0.25, 0xc2281f).box(0.4, 0.28, 0.28, 0.62, 0.45, -0.25, 0x2f63a8);
  },
  fruit: (s) => {
    for (const x of [-0.95, 0.95]) {
      s.box(0.7, 0.45, 0.45, x, 0.22, -0.25, WOOD).box(0.74, 0.1, 0.5, x, 0.5, -0.25, 0xa67c43);
      heap(s, x - 0.17, 0.54, -0.25, 3, 4, 2, 0.055, [x < 0 ? 0xe58a24 : 0x86a93c]);
      heap(s, x + 0.17, 0.54, -0.25, 3, 4, 2, 0.055, [x < 0 ? 0xb3261e : 0xe3c02f]);
    }
    for (let i = 0; i < 12; i++) s.can(0.022, 0.2, -1.15 + (i % 4) * 0.05, 1.9 - Math.floor(i / 4) * 0.16, -0.14, 0xe3c02f, 0.016, 5, [0, 0, (i % 4 - 1.5) * 0.25]);
  },
  food: (s) => {
    s.box(1.0, 0.75, 0.5, -0.78, 0.38, -0.27, 0xa33a2c).box(1.05, 0.04, 0.55, -0.78, 0.77, -0.27, STEEL);
    s.can(0.26, 0.05, -1.0, 0.82, -0.27, 0x1f1e1c, 0.26, 12).can(0.1, 0.02, -1.0, 0.86, -0.27, 0xe0b878, 0.1);
    s.can(0.17, 0.24, -0.52, 0.91, -0.27, 0xa9adad, 0.2, 12).can(0.19, 0.03, -0.52, 1.04, -0.27, 0xc2a25a, 0.05, 12);
    for (const x of [0.65, 1.05]) s.can(0.15, 0.42, x, 0.21, -0.3, 0x2f63a8, 0.13, 8);
  },
  pharmacy: (s) => {
    s.box(0.5, 0.95, 0.4, 1.0, 0.48, -0.22, 0xe9f0ec).box(0.52, 0.05, 0.42, 1.0, 0.98, -0.22, STEEL).box(0.4, 0.3, 0.02, 1.0, 0.62, -0.43, 0x2a8f6a).box(0.06, 0.2, 0.01, 1.0, 0.62, -0.445, 0xffffff).box(0.2, 0.06, 0.01, 1.0, 0.62, -0.445, 0xffffff);
    s.box(0.95, 0.06, 0.32, -0.8, 0.45, -0.25, 0x8a9296).box(0.05, 0.45, 0.28, -1.2, 0.22, -0.25, STEEL).box(0.05, 0.45, 0.28, -0.4, 0.22, -0.25, STEEL);
  },
  clothes: (s) => {
    // Two tailor's dummies and a rail on either side
    for (const [x, color, skirt] of [[-0.6, 0xb23a6b, 0xd0a53a], [0.6, 0xe2ddd0, 0xe2ddd0]] as const) {
      s.can(0.14, 0.03, x, 0.02, -0.3, 0x33383f, 0.14).can(0.02, 0.6, x, 0.3, -0.3, STEEL, 0.02, 5).can(0.2, 0.55, x, 0.78, -0.3, skirt, 0.14, 9).can(0.14, 0.42, x, 1.24, -0.3, color, 0.19, 9).can(0.19, 0.08, x, 1.48, -0.3, color, 0.06, 9).can(0.045, 0.1, x, 1.56, -0.3, 0xe0c0a0).ball(0.1, x, 1.68, -0.3, 0xe0c0a0, 1.25, 1);
    }
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) s.box(0.05, 0.75 + (i % 2) * 0.15, 0.36, side * (0.95 + i * 0.1), 1.55, -0.22, CLOTH[(i * 2 + (side > 0 ? 5 : 0)) % CLOTH.length], [0, 0.2, 0]);
  },
  electronics: (s) => {
    for (let i = 0; i < 3; i++) s.box(0.62 - i * 0.06, 0.38, 0.34, -0.92, 0.19 + i * 0.38, -0.24, [0xc9a26a, 0xb98f58, 0xd2ae78][i]).box(0.3, 0.16, 0.01, -0.92, 0.2 + i * 0.38, -0.415, [0xc2281f, 0x2f63a8, 0x2f7f4f][i]);
    s.can(0.17, 0.03, 0.98, 0.02, -0.26, 0x33383f).can(0.02, 1.1, 0.98, 0.55, -0.26, STEEL, 0.02, 5).can(0.2, 0.06, 0.98, 1.15, -0.28, 0x2f63a8, 0.2, 12, [Math.PI / 2, 0, 0]).can(0.05, 0.1, 0.98, 1.15, -0.3, 0xe9e9e4, 0.05, 8, [Math.PI / 2, 0, 0]);
  },
  sweets: (s) => {
    s.box(0.95, 0.5, 0.45, -0.8, 0.25, -0.25, 0xb82b24).posts(0.92, 0.42, 0.5, 1.15, STEEL, 0.025).box(0.97, 0.04, 0.47, -0.8, 1.16, -0.25, STEEL);
    for (let shelf = 0; shelf < 2; shelf++) {
      s.box(0.93, 0.02, 0.4, -0.8, 0.52 + shelf * 0.3, -0.25, 0xd9dcd8);
      heap(s, -1.02, 0.53 + shelf * 0.3, -0.25, 3, 3, 2, 0.05, [shelf ? 0x8a3a1a : 0xf4ead0]);
      heap(s, -0.6, 0.53 + shelf * 0.3, -0.25, 3, 3, 2, 0.05, [shelf ? 0xe0902a : 0xc9642a]);
    }
  },
  hardware: (s) => {
    for (let i = 0; i < 5; i++) s.can(0.16, 0.12, -1.0, 0.07 + i * 0.1, -0.25, [0x2f63a8, 0xc2281f, 0x2f7f4f, 0xe2b02c, 0x2f63a8][i], 0.19, 10);
    for (let i = 0; i < 6; i++) s.can(0.03, 2.0, 0.85 + i * 0.07, 1.0, -0.15 - (i % 2) * 0.07, i % 2 ? 0xe9e9e4 : 0x8a9296, 0.03, 6, [0.08, 0, 0]);
    s.add(new THREE.TorusGeometry(0.2, 0.05, 6, 14), 0x1f1e1c, -0.55, 0.25, -0.12, [0.25, 0, 0]).add(new THREE.TorusGeometry(0.18, 0.045, 6, 14), 0x2f63a8, -0.5, 1.6, -0.1);
  },
  books: (s) => {
    s.box(0.75, 0.04, 0.4, -0.88, 0.7, -0.26, WOOD).posts(0.1, 0.1, 0, 0, WOOD);
    for (const x of [-1.2, -0.56]) s.box(0.05, 0.7, 0.36, x, 0.35, -0.26, WOOD);
    for (let i = 0; i < 5; i++) for (let k = 0; k < 3 + i % 3; k++) s.box(0.13, 0.03, 0.2, -1.16 + i * 0.145, 0.74 + k * 0.032, -0.26, CLOTH[(i * 3 + k) % CLOTH.length]);
    for (let i = 0; i < 4; i++) s.box(0.24, 0.32, 0.12, 0.8 + (i % 2) * 0.28, 1.95 - Math.floor(i / 2) * 0.38, -0.12, [0xb23a6b, 0x2f63a8, 0x33383f, 0xc8322b][i]);
  },
  shoes: (s) => {
    for (const x of [-0.95, 0.95]) for (let shelf = 0; shelf < 4; shelf++) {
      s.box(0.64, 0.02, 0.24, x, 0.3 + shelf * 0.34, -0.12 - (3 - shelf) * 0.06, STEEL);
      for (let i = 0; i < 4; i++) for (const foot of [-0.035, 0.035]) s.box(0.058, 0.06, 0.19, x - 0.23 + i * 0.155 + foot, 0.34 + shelf * 0.34, -0.13 - (3 - shelf) * 0.06, [0x33241b, 0xb0302a, 0x1f1e1c, 0x2f5f93, 0xd9c9a4, 0xd76a9a][(i + shelf * 2) % 6]);
    }
  },
  furniture: (s) => {
    for (const x of [-0.95, 0.95]) s.box(0.5, 0.06, 0.44, x, 0.45, -0.26, 0x9a3a44).box(0.5, 0.55, 0.05, x, 0.72, -0.06, 0x6b4226).box(0.05, 0.45, 0.4, x - 0.22, 0.22, -0.26, 0x6b4226).box(0.05, 0.45, 0.4, x + 0.22, 0.22, -0.26, 0x6b4226);
  },
  lobby: (s) => {
    for (const x of [-1.1, 1.1]) s.can(0.15, 0.32, x, 0.16, -0.24, 0xa5522d, 0.2, 9).ball(0.26, x, 0.6, -0.24, 0x3f7a30, 1.2, 1);
  },
};

/** Height of the concrete step along a shop. */
const STEP = 0.1;

/** Along the front and out from it, where customers stand. */
const PLACES = [[0.08, 0.66], [-0.5, 0.82], [0.58, 0.86], [-1.05, 0.98]] as const;

export interface ShopFront extends Point2D { readonly posts: readonly StallPost[] }

/** Who is shopping where: nobody where a wall, a cart, a pole or the road is in the way. Found out on first asking. */
export function shopCustomers(shops: readonly ShopOpening[], roads: RoadSpatialGrid, buildings: BuildingSpatialGrid, obstacles: ObstacleIndex): ShopFront[] {
  const findPosts = (shop: ShopOpening, i: number): StallPost[] => {
    const posts: StallPost[] = [];
    const [sin, cos] = [Math.sin(shop.yaw), Math.cos(shop.yaw)];
    const many = 2 + (i * 7) % 3;
    for (let k = 0; k < many; k++) {
      const [along, v] = PLACES[(k + i) % PLACES.length];
      const u = along * Math.min(1, shop.width / 2.4);
      const p = { x: shop.x + cos * u + sin * v, z: shop.z - sin * u + cos * v };
      if (roads.blocksPlacement(p, 0.2, false) || buildings.blocksPlacement(p, 0.24)) continue;
      if (obstacles.query(p, 3).some((o) => {
        const [dx, dz] = [p.x - o.x, p.z - o.z];
        const [c, s] = [Math.cos(o.yaw), Math.sin(o.yaw)];
        return Math.abs(dx * c - dz * s) < (o.radius || o.halfW) + 0.25 && Math.abs(dx * s + dz * c) < (o.radius || o.halfD) + 0.25;
      })) continue;
      posts.push({ ...p, y: Math.max(STEP, roads.surfaceHeight(p.x, p.z)), yaw: shop.yaw + (k - 0.5) * 0.25, seller: false });
    }
    return posts;
  };
  return shops.filter((shop) => shop.front).map((shop, i) => {
    let found: StallPost[] | undefined;
    return { x: shop.x, z: shop.z, get posts() { return found ??= findPosts(shop, i); } };
  });
}

/** No grass grows on the steps of the shops. */
export function shopSteps(shops: readonly ShopOpening[]): (x: number, z: number) => boolean {
  const cells = new Map<number, ShopOpening[]>();
  const key = (x: number, z: number) => Math.floor(x / 16) * 100_003 + Math.floor(z / 16);
  for (const shop of shops) {
    if (!shop.front) continue;
    const cell = cells.get(key(shop.x, shop.z));
    if (cell) cell.push(shop);
    else cells.set(key(shop.x, shop.z), [shop]);
  }
  return (x, z) => {
    for (const ox of [-4, 4]) for (const oz of [-4, 4]) {
      if ((ox > 0 && Math.floor((x + 4) / 16) === Math.floor((x - 4) / 16)) || (oz > 0 && Math.floor((z + 4) / 16) === Math.floor((z - 4) / 16))) continue;
      for (const shop of cells.get(key(x + ox, z + oz)) ?? []) {
        const [dx, dz] = [x - shop.x, z - shop.z];
        const [sin, cos] = [Math.sin(shop.yaw), Math.cos(shop.yaw)];
        const ahead = dx * sin + dz * cos;
        if (ahead > -0.5 && ahead < 1.3 && Math.abs(dx * cos - dz * sin) < shop.width / 2 + 0.3) return true;
      }
    }
    return false;
  };
}

export class ShopLayer {
  readonly group = new THREE.Group();
  private readonly uniforms: Record<'rooms' | 'folk' | 'shopTime' | 'shopNight', THREE.IUniform> = {
    rooms: { value: null }, folk: { value: null }, shopTime: { value: 0 }, shopNight: { value: 0 },
  };
  private readonly rooms: NearbyModels;
  readonly goods: NearbyModels;
  private readonly night = { value: 0 };

  constructor(shops: readonly ShopOpening[], renderer: THREE.WebGLRenderer, roads: RoadSpatialGrid) {
    this.uniforms.rooms.value = paintRooms();
    renderer.initTexture(this.uniforms.rooms.value as THREE.Texture);
    this.rooms = new NearbyModels('Shop rooms', roomMaterial(this.uniforms), Infinity);
    this.rooms.define('room', new THREE.PlaneGeometry(1, 1), null, 260);
    this.goods = new NearbyModels('Goods outside the shops', stallMaterial(this.night), 34);
    const step = new Shape().box(1, 1, 1, 0, 0, 0, 0xffffff).build();
    this.goods.define('step', step, step, 90);
    for (const kind of KINDS) {
      const [near, far] = [new Shape(), new Shape(true)];
      FRONTS[kind](near);
      FRONTS[kind](far);
      near.ball(0.04, 0, 2.25, -0.2, LAMP);
      this.goods.define(kind, near.build(), far.build(), 20);
    }
    shops.forEach((shop, i) => {
      const own = (i * 0.618 + 0.13) % 1;
      this.rooms.add('room', shop.x, shop.y + shop.height / 2, shop.z, shop.yaw, [shop.width, shop.height, 1],
        new THREE.Color(KINDS.indexOf(shop.kind) / 16, own, shop.glass ? 1 : 0));
      if (!shop.front) return;
      const ahead = { x: shop.x + Math.sin(shop.yaw) * 0.3, z: shop.z + Math.cos(shop.yaw) * 0.3 };
      const wide = Math.min(1.35, shop.width / 2.6);
      this.goods.add('step', shop.x + Math.sin(shop.yaw) * 0.5, STEP / 2, shop.z + Math.cos(shop.yaw) * 0.5, shop.yaw, [shop.width + 0.14, STEP, 1.1], i % 3 ? 0x9a9184 : 0xa08a78);
      this.goods.add(shop.kind, shop.x, Math.max(STEP, roads.surfaceHeight(ahead.x, ahead.z)), shop.z, shop.yaw + Math.PI, [wide, 1, 1]);
    });
    this.group.add(this.rooms.group, this.goods.group);
  }

  /** Call once the people are loaded; the function it returns puts them into the shops. */
  invite(renderer: THREE.WebGLRenderer): () => void {
    const { texture, take } = photographFolk(renderer);
    return () => {
      take();
      this.uniforms.folk.value = texture;
    };
  }

  setNightMode(dark: boolean): void {
    this.uniforms.shopNight.value = this.night.value = dark ? 1 : 0;
  }

  update(x: number, z: number, time: number, quality: GraphicsQuality): void {
    this.uniforms.shopTime.value = time;
    this.rooms.update(x, z, quality === 'high' ? 260 : quality === 'medium' ? 200 : 120, false);
    this.goods.update(x, z, quality === 'high' ? 120 : quality === 'medium' ? 85 : 50, false);
  }
}
