import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Crowd } from '../game/people';
import { StreetInstances, restrictInstances } from './instances';
import type { ObstacleIndex } from './obstacles';
import type { WorldPlace } from './places';
import type { GeoProjection, Point2D } from './projection';
import SITES from './repairShopSites.json';

export const SHOP_WIDTH = 20;
export const SHOP_DEPTH = 17;
/** The workshop fills the back of the plot; the forecourt in front of it is open to the road. */
const HALL_DEPTH = 8.5;
const HALL_WIDTH = 15;
const HALL_X = -2.5;
const LANE = -SHOP_DEPTH / 2 + 4;

export interface RepairShop {
  x: number;
  z: number;
  /** +z of the plot points away from the road. */
  yaw: number;
  outline: Point2D[];
  /** Where a car is put down on the forecourt, already facing the way traffic runs. */
  spot: { x: number; z: number; heading: number };
  /** For the maps and as a destination. */
  place: WorldPlace;
}

const world = (site: { x: number; z: number; yaw: number }, u: number, v: number): Point2D => ({
  x: site.x + Math.cos(site.yaw) * u + Math.sin(site.yaw) * v, z: site.z - Math.sin(site.yaw) * u + Math.cos(site.yaw) * v,
});

export function repairShops(places: readonly WorldPlace[], projection: GeoProjection): RepairShop[] {
  return SITES.map((site, i) => {
    const spot = world(site, 0, LANE);
    let near: WorldPlace | null = null;
    let best = 1500;
    for (const place of places) {
      const away = Math.hypot(place.x - site.x, place.z - site.z);
      if (away >= best || place.name.startsWith('(unnamed')) continue;
      best = away;
      near = place;
    }
    const [lat, lon] = projection.unproject(spot.x, spot.z);
    return {
      ...site,
      outline: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => world(site, (u * SHOP_WIDTH) / 2, (v * SHOP_DEPTH) / 2)),
      spot: { ...spot, heading: site.yaw + Math.PI / 2 }, // traffic keeps left, so the shop is on the left
      place: {
        id: `repair-shop-${i + 1}`, name: `গাড়ি মেরামত · Repair shop ${i + 1}${near ? ` (${near.name})` : ''}`,
        amenity: 'car_repair', lat, lon, x: spot.x, z: spot.z, tags: {},
      },
    };
  });
}

/** Whether a point is on a shop's plot. */
export function onPlot(shop: RepairShop, x: number, z: number, margin = 0): boolean {
  const [dx, dz] = [x - shop.x, z - shop.z];
  return Math.abs(dx * Math.cos(shop.yaw) - dz * Math.sin(shop.yaw)) < SHOP_WIDTH / 2 + margin &&
    Math.abs(dx * Math.sin(shop.yaw) + dz * Math.cos(shop.yaw)) < SHOP_DEPTH / 2 + margin;
}

export function nearestShop(shops: readonly RepairShop[], x: number, z: number): RepairShop {
  return shops.reduce((a, b) => (Math.hypot(b.spot.x - x, b.spot.z - z) < Math.hypot(a.spot.x - x, a.spot.z - z) ? b : a));
}

/** A spanner lying diagonally in a box of the given size around (x, y). */
export function drawSpanner(c: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, gap: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(Math.PI / 4);
  c.fillStyle = color;
  c.fillRect(-size * 0.09, -size * 0.36, size * 0.18, size * 0.72);
  for (const end of [-1, 1]) {
    c.beginPath();
    c.arc(0, end * size * 0.36, size * 0.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = gap;
    c.fillRect(-size * 0.075, end * size * 0.36 + (end > 0 ? 0 : -size * 0.22), size * 0.15, size * 0.22);
    c.fillStyle = color;
  }
  c.restore();
}

function texture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

const YELLOW = '#f5b921';
const NAVY = '#14283c';

const signPicture = () => texture(1024, 160, (c) => {
  c.fillStyle = NAVY;
  c.fillRect(0, 0, 1024, 160);
  c.fillStyle = YELLOW;
  c.fillRect(0, 146, 1024, 14);
  drawSpanner(c, 84, 74, 104, YELLOW, NAVY);
  drawSpanner(c, 940, 74, 104, YELLOW, NAVY);
  c.textAlign = 'center';
  c.fillStyle = '#ffffff';
  c.font = '800 78px Anek, "Nirmala UI", sans-serif';
  c.fillText('গাড়ি মেরামত', 330, 98, 350);
  c.fillStyle = YELLOW;
  c.font = '800 66px Anek, sans-serif';
  c.fillText('AUTO REPAIR', 705, 96, 330);
});
const totemPicture = () => texture(256, 256, (c) => {
  c.fillStyle = YELLOW;
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = NAVY;
  c.fillRect(12, 12, 232, 232);
  drawSpanner(c, 128, 104, 150, YELLOW, NAVY);
  c.textAlign = 'center';
  c.fillStyle = '#ffffff';
  c.font = '800 46px Anek, sans-serif';
  c.fillText('REPAIR', 128, 226);
});
const groundPicture = () => texture(512, 256, (c) => {
  c.fillStyle = '#8f9190';
  c.fillRect(0, 0, 512, 256);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 500; i++) {
    c.fillStyle = i % 3 ? 'rgba(120,122,120,.35)' : 'rgba(60,58,54,.16)';
    c.beginPath();
    c.ellipse(random() * 512, random() * 256, 2 + random() * 16, 2 + random() * 9, random() * 3, 0, 7);
    c.fill();
  }
  // The bay a car is repaired in
  c.strokeStyle = YELLOW;
  c.lineWidth = 6;
  c.strokeRect(96, 40, 320, 176);
  drawSpanner(c, 256, 128, 120, 'rgba(245,185,33,.85)', '#8f9190');
});

/** Builds the workshops; walls and equipment also become solid. */
export class RepairShopLayer {
  readonly group = new THREE.Group();
  private readonly parts: THREE.Group;
  private readonly lit: THREE.MeshLambertMaterial[];
  private readonly crowd = new Crowd(3);
  private readonly mechanics: number[];
  private lastX = Infinity;
  private lastZ = Infinity;
  private near: RepairShop | null = null;

  constructor(private readonly shops: readonly RepairShop[], obstacles: ObstacleIndex) {
    this.group.name = 'Repair shops';
    const parts = new StreetInstances(obstacles, /solid/);
    const cube = new THREE.BoxGeometry(1, 1, 1);
    const round = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI);
    const board = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI); // reads from the road
    const both = mergeGeometries([new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2).translate(0.5, 0, 0),
      new THREE.PlaneGeometry(1, 1).rotateY(-Math.PI / 2).translate(-0.5, 0, 0)])!; // reads along the road
    const tyre = new THREE.TorusGeometry(0.3, 0.12, 7, 14).rotateX(Math.PI / 2);
    const paint = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const ground = new THREE.MeshLambertMaterial({ map: groundPicture() });
    const glowing = (map?: THREE.Texture) => new THREE.MeshLambertMaterial({ map: map ?? null, emissiveMap: map ?? null, emissive: 0xffffff, emissiveIntensity: 0.4 });
    const [sign, totem, tube] = this.lit = [glowing(signPicture()), glowing(totemPicture()), glowing()];

    for (const shop of shops) {
      const put = (key: string, shape: THREE.BufferGeometry, material: THREE.Material, u: number, y: number, v: number, w: number, h: number, d: number, color?: number) => {
        const p = world(shop, u, v);
        parts.add(key, shape, material, p.x, y, p.z, w, h, d, shop.yaw, color);
      };
      const back = SHOP_DEPTH / 2 - 0.4;
      const front = back - HALL_DEPTH;
      const middle = (front + back) / 2;
      const left = HALL_X - HALL_WIDTH / 2;
      const right = HALL_X + HALL_WIDTH / 2;
      const shopFront = front - 0.1;
      put('shop yard', cube, paint, 0, 0.02, 0, SHOP_WIDTH, 0.06, SHOP_DEPTH, 0x8b8d8c);
      put('shop bay', flat, ground, 0, 0.06, LANE, 14, 1, 7.4);
      put('shop ramp', cube, paint, 0, 0.02, -SHOP_DEPTH / 2 - 1.2, SHOP_WIDTH - 2, 0.05, 2.6, 0x9a9c9a);
      // Hall: three walls, two open bays, a flat roof with a blue fascia
      put('solid wall back', cube, paint, HALL_X, 2.3, back, HALL_WIDTH, 4.6, 0.25, 0xd8d3c4);
      put('solid wall side', cube, paint, left, 2.3, middle, 0.25, 4.6, HALL_DEPTH, 0xc9c4b5);
      put('solid wall side', cube, paint, right, 2.3, middle, 0.25, 4.6, HALL_DEPTH, 0xc9c4b5);
      put('solid pillar', cube, paint, HALL_X, 2.3, front + 0.2, 0.4, 4.6, 0.4, 0xe0a81f);
      put('wall band', cube, paint, HALL_X, 0.7, back - 0.14, HALL_WIDTH - 0.3, 1.4, 0.03, 0x2f6277);
      put('shop roof', cube, paint, HALL_X, 4.72, middle - 0.5, HALL_WIDTH + 0.9, 0.28, HALL_DEPTH + 1.5, 0x5f6a70);
      put('shop fascia', cube, paint, HALL_X, 5.35, shopFront - 0.55, HALL_WIDTH + 0.6, 1.5, 0.3, 0x14283c);
      put('shop sign', board, sign, HALL_X, 5.35, shopFront - 0.72, 9.4, 1.4, 1);
      for (const u of [-1, 1]) for (const v of [-2, 1.6]) put('shop tube light', cube, tube, HALL_X + u * 3.6, 4.5, middle + v, 2.6, 0.08, 0.16, 0xfff3d8);
      // Two-post lift with the arms up in the left bay
      for (const s of [-1, 1]) {
        put('solid lift post', cube, paint, HALL_X + 3.6 + s * 1.6, 1.6, middle, 0.34, 3.2, 0.4, 0xc23a2d);
        put('lift arm', cube, paint, HALL_X + 3.6 + s * 0.9, 0.35, middle - 0.5, 1.2, 0.12, 0.16, 0x33383b);
        put('lift arm', cube, paint, HALL_X + 3.6 + s * 0.9, 0.35, middle + 0.5, 1.2, 0.12, 0.16, 0x33383b);
      }
      put('lift beam', cube, paint, HALL_X + 3.6, 3.25, middle, 3.5, 0.14, 0.24, 0xc23a2d);
      // Benches, tool chests, shelves, an engine on a stand, oil drums, a compressor and tyres
      put('solid bench', cube, paint, HALL_X - 4.6, 0.86, back - 0.7, 4.4, 0.1, 0.9, 0x7b5a35);
      put('solid bench body', cube, paint, HALL_X - 4.6, 0.42, back - 0.6, 4.1, 0.8, 0.6, 0x4c565b);
      for (let k = 0; k < 5; k++) put('bench tool', cube, paint, HALL_X - 6.3 + k * 0.8, 1.02, back - 0.75, 0.34, 0.2 + (k % 2) * 0.12, 0.24, [0xc23a2d, 0x2f6277, 0xe0a81f, 0x555b5e, 0x3c7a4f][k]);
      put('tool board', cube, paint, HALL_X - 4.6, 2.1, back - 0.16, 3.8, 1.3, 0.05, 0x3b474e);
      for (let k = 0; k < 9; k++) put('hanging tool', cube, paint, HALL_X - 6.2 + k * 0.4, 2.1 + (k % 3) * 0.12, back - 0.21, 0.07, 0.55 + (k % 2) * 0.2, 0.04, 0xc9cdd0);
      put('solid tool chest', cube, paint, HALL_X + 0.9, 0.55, back - 0.8, 1.0, 1.1, 0.6, 0xc23a2d);
      for (let k = 0; k < 4; k++) put('chest drawer', cube, paint, HALL_X + 0.9, 0.25 + k * 0.22, back - 1.11, 0.88, 0.03, 0.03, 0xe6e2d8);
      put('solid engine', cube, paint, HALL_X - 6.2, 0.75, middle, 0.8, 0.6, 0.6, 0x70767a);
      put('engine stand', cube, paint, HALL_X - 6.2, 0.25, middle, 0.9, 0.12, 0.7, 0xe0a81f);
      put('compressor', round, paint, left + 0.9, 0.6, back - 3.1, 0.6, 1.2, 0.6, 0x2f6277);
      for (let k = 0; k < 3; k++) put('solid oil drum', round, paint, right + 0.9, 0.46, back - 1 - k * 0.7, 0.6, 0.92, 0.6, [0x2c62a3, 0xc23a2d, 0x2c62a3][k]);
      for (let stack = 0; stack < 3; stack++) for (let k = 0; k < 5 - stack; k++) put('tyre', tyre, paint, right + 1.1, 0.14 + k * 0.23, front + 0.6 + stack * 0.95, 1, 1, 1, 0x1d1c1b);
      for (let stack = 0; stack < 3; stack++) put('solid tyre stack', round, paint, right + 1.1, 0.4, front + 0.6 + stack * 0.95, 0.3, 0.8, 0.3, 0x1d1c1b);
      // Tall sign by the road, seen from both directions
      const post = SHOP_WIDTH / 2 - 0.7;
      put('solid sign pole', round, paint, post, 2.6, -SHOP_DEPTH / 2 + 0.8, 0.2, 5.2, 0.2, 0xd8d8d2);
      put('totem edge', cube, paint, post, 6, -SHOP_DEPTH / 2 + 0.8, 0.28, 2, 2, 0xf5b921);
      put('totem', both, totem, post, 6, -SHOP_DEPTH / 2 + 0.8, 0.3, 1.9, 1.9);
    }
    this.parts = parts.build('Workshops');
    this.mechanics = [0x2f5d8a, 0x2f5d8a, 0x9a5a2a].map((overall, i) =>
      this.crowd.add({ shirt: overall, pants: overall, skin: [0x7a4f36, 0x6b432e, 0x8d5f40][i], helmet: i === 2, uniform: true }));
    this.group.add(this.parts, this.crowd.mesh);
  }

  setNightMode(night: boolean): void {
    this.lit[0].emissiveIntensity = this.lit[1].emissiveIntensity = night ? 0.85 : 0.4;
    this.lit[2].emissiveIntensity = night ? 2.2 : 0.35;
  }

  update(time: number, x: number, z: number): void {
    if (Math.hypot(x - this.lastX, z - this.lastZ) > 14) {
      this.lastX = x;
      this.lastZ = z;
      restrictInstances(this.parts, x, z, 420);
      this.near = nearestShop(this.shops, x, z);
      if (Math.hypot(this.near.x - x, this.near.z - z) > 130) this.near = null;
    }
    this.crowd.mesh.visible = this.near !== null;
    if (!this.near) return;
    const back = SHOP_DEPTH / 2 - 0.4;
    // One at the bench, one at the lift, one watching the forecourt
    const stroll = Math.sin(time * 0.25);
    const crew = [
      [HALL_X - 4.6, back - 1.6, Math.PI, 0, 0.35 + 0.08 * Math.sin(time * 5)],
      [HALL_X + 3.6, back - HALL_DEPTH / 2, Math.PI, 0, -2.6 + 0.2 * Math.sin(time * 4)],
      [HALL_X + stroll * 2.4, back - HALL_DEPTH - 0.4, Math.cos(time * 0.25) > 0 ? -Math.PI / 2 : Math.PI / 2, 0.3, 0],
    ];
    crew.forEach(([u, v, turn, stride, stoop], i) => {
      const p = world(this.near!, u, v);
      this.crowd.place(this.mechanics[i], p.x, 0.05, p.z, this.near!.yaw + turn, stroll * 14, stride * Math.abs(Math.cos(time * 0.25)), 1, stoop);
    });
    this.crowd.commit(x, z);
  }
}
