import * as THREE from 'three';
import type { GraphicsQuality } from '../store/save';
import type { BuildingSpatialGrid } from './buildings';
import { rectangle } from './geometry';
import { keepNear, restrictInstances, StreetInstances } from './instances';
import type { Point2D } from './projection';
import type { RoadSpatialGrid } from './roads';

export interface CitySign extends Point2D {
  y: number;
  yaw: number;
  width: number;
  height: number;
  title: string;
  subtitle: string;
  color: string;
}

export interface CommercialSite extends Point2D {
  id: string;
  yaw: number;
  width: number;
  height: number;
  seed: number;
  trade?: string;
  title?: string;
  subtitle?: string;
}

type Layout = 'counter' | 'windows' | 'door' | 'shutter';
interface ShopDesign {
  key: string;
  title: string;
  subtitle: string;
  color: string;
  cloth: number;
  layout: Layout;
  stock: number[];
}

const CATALOG: ShopDesign[] = [
  { key: 'cafe', title: 'কপোতাক্ষ চা ঘর', subtitle: 'Kopotakkho Tea House', color: '#69392b', cloth: 0x9b583f, layout: 'counter', stock: [0xbba370, 0x8e6245, 0xe4c3a1] },
  { key: 'produce', title: 'সবুজ ফল ভাণ্ডার', subtitle: 'Shobuj Fruit & Produce', color: '#356347', cloth: 0x62854b, layout: 'counter', stock: [0xc6783d, 0xa9ac5c, 0xc65c42] },
  { key: 'restaurant', title: 'ভৈরব ভোজনালয়', subtitle: 'Bhairab Kitchen', color: '#8d4235', cloth: 0x994235, layout: 'door', stock: [0x956a49, 0xd9b88b, 0xce8d56] },
  { key: 'pharmacy', title: 'নগর ফার্মেসি', subtitle: 'Nagar Pharmacy', color: '#246d60', cloth: 0x2a7669, layout: 'windows', stock: [0xe3e2c6, 0x70b7a5, 0xc98c6c] },
  { key: 'clothes', title: 'নকশী বস্ত্রালয়', subtitle: 'Nakshi Clothing', color: '#55416c', cloth: 0x584c83, layout: 'windows', stock: [0xd4918a, 0x7f92b0, 0xc8a262] },
  { key: 'grocery', title: 'পাড়া মুদি বাজার', subtitle: 'Para Groceries', color: '#87552c', cloth: 0xa37539, layout: 'counter', stock: [0xbd8b43, 0x839058, 0xb76e52] },
  { key: 'electronics', title: 'দিগন্ত ইলেকট্রনিক্স', subtitle: 'Diganta Electronics', color: '#344f7a', cloth: 0x42658d, layout: 'windows', stock: [0x607d9a, 0x94b3b7, 0x527078] },
  { key: 'bank', title: 'পদ্মা মোবাইল ব্যাংকিং', subtitle: 'Padma Mobile Banking', color: '#7b416a', cloth: 0x7d5270, layout: 'door', stock: [0xbe9b69, 0xc3ced1, 0x6b7878] },
  { key: 'hardware', title: 'মিস্ত্রি হার্ডওয়্যার', subtitle: 'Mistri Hardware', color: '#534c39', cloth: 0x6a6653, layout: 'shutter', stock: [0x7f8387, 0xc8985b, 0x726754] },
  { key: 'furniture', title: 'শালবন ফার্নিচার', subtitle: 'Shalban Furniture', color: '#68452e', cloth: 0x836047, layout: 'windows', stock: [0x966e4d, 0xcfaa78, 0x785450] },
  { key: 'hotel', title: 'হোটেল প্রান্তর', subtitle: 'Hotel Prantor', color: '#344e55', cloth: 0x4a6065, layout: 'door', stock: [0xb99765, 0xbcaf83, 0x597782] },
  { key: 'marketplace', title: 'নগর শপিং কমপ্লেক্স', subtitle: 'Nagar Shopping Complex', color: '#355164', cloth: 0x4e7982, layout: 'door', stock: [0x9e7749, 0x91a784, 0xa3848c] },
];

interface AtlasQuad extends Point2D {
  y: number;
  yaw: number;
  width: number;
  height: number;
  tile: number;
}

interface Batch {
  positions: number[];
  normals: number[];
  uv: number[];
  indices: number[];
}

function atlasMeshes(
  quads: AtlasQuad[], material: THREE.Material,
  columns: number, rows: number, name: string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  const chunks = new Map<string, Batch>();
  for (const quad of quads) {
    const key = `${Math.floor(quad.x / 128)},${Math.floor(quad.z / 128)}`;
    let chunk = chunks.get(key);
    if (!chunk) {
      chunk = { positions: [], normals: [], uv: [], indices: [] };
      chunks.set(key, chunk);
    }
    const { positions, normals, uv, indices } = chunk;
    const base = positions.length / 3;
    const nx = Math.sin(quad.yaw);
    const nz = Math.cos(quad.yaw);
    const w = quad.width * 0.5;
    const h = quad.height * 0.5;
    positions.push(quad.x - nz * w, quad.y - h, quad.z + nx * w,
      quad.x + nz * w, quad.y - h, quad.z - nx * w,
      quad.x + nz * w, quad.y + h, quad.z - nx * w,
      quad.x - nz * w, quad.y + h, quad.z + nx * w);
    for (let i = 0; i < 4; i++) normals.push(nx, 0, nz);
    const x = quad.tile % columns;
    const y = rows - 1 - Math.floor(quad.tile / columns);
    const l = (x + 0.013) / columns;
    const r = (x + 0.987) / columns;
    const b = (y + 0.025) / rows;
    const t = (y + 0.975) / rows;
    uv.push(l, b, r, b, r, t, l, t);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  for (const chunk of chunks.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(chunk.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(chunk.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(chunk.uv, 2));
    geo.setIndex(chunk.indices);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export function buildCitySigns(signs: CitySign[]) {
  const unique = new Map<string, number>();
  const labels: CitySign[] = [];
  const quads: AtlasQuad[] = [];
  for (const sign of signs) {
    const key = `${sign.title}\n${sign.subtitle}\n${sign.color}`;
    let index = unique.get(key);
    if (index === undefined) {
      index = labels.length;
      labels.push(sign);
      unique.set(key, index);
    }
    quads.push({ ...sign, tile: index });
  }

  const columns = 8;
  const rows = Math.max(1, Math.ceil(labels.length / columns));
  const wide = 248;
  const tall = 70;
  const canvas = document.createElement('canvas');
  canvas.width = columns * wide;
  canvas.height = rows * tall;
  const ctx = canvas.getContext('2d')!;
  for (const [i, sign] of labels.entries()) {
    const x = (i % columns) * wide;
    const y = Math.floor(i / columns) * tall;
    const gradient = ctx.createLinearGradient(x, y, x, y + tall);
    gradient.addColorStop(0, sign.color);
    gradient.addColorStop(1, '#312f2b');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, wide, tall);
    ctx.strokeStyle = '#e0c791';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 4, y + 4, wide - 8, tall - 8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff2d0';
    ctx.font = 'bold 24px "Nirmala UI", "Noto Sans Bengali", sans-serif';
    ctx.fillText(sign.title, x + wide / 2, y + (sign.subtitle ? 28 : 34), wide - 24);
    if (sign.subtitle) {
      ctx.fillStyle = '#ffddb0';
      ctx.font = 'bold 10px system-ui';
      ctx.fillText(sign.subtitle.toUpperCase(), x + wide / 2, y + 51, wide - 20);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({
    map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.10, roughness: 0.75,
  });
  return {
    group: atlasMeshes(quads, material, columns, rows, 'Bilingual shop and facility lettering'),
    setNightMode(night: boolean): void { material.emissiveIntensity = night ? 0.94 : 0.10; },
  };
}

function makeDisplayAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const pitch = 128;
  canvas.width = pitch * 4;
  canvas.height = pitch * 4;
  const ctx = canvas.getContext('2d')!;
  const css = new THREE.Color();
  for (const [index, design] of CATALOG.entries()) {
    const x = (index % 4) * pitch;
    const y = Math.floor(index / 4) * pitch;
    const gradient = ctx.createLinearGradient(x + 7, y, x + 55, y + pitch);
    gradient.addColorStop(0, '#301f17');
    gradient.addColorStop(0.35, '#74604b');
    gradient.addColorStop(1, '#362d28');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, pitch, pitch);
    ctx.fillStyle = '#f5d49c';
    ctx.fillRect(x + 18, y + 10, 21, 4);
    ctx.fillRect(x + 89, y + 10, 20, 4);
    if (design.layout === 'shutter') {
      ctx.fillStyle = '#96928b';
      ctx.fillRect(x + 4, y + 7, pitch - 8, pitch - 12);
      for (let l = 9; l < pitch - 5; l += 5) {
        ctx.fillStyle = '#464747';
        ctx.fillRect(x + 3, y + l, pitch - 6, 1);
        ctx.fillStyle = '#bab39f';
        ctx.fillRect(x + 4, y + l + 1, pitch - 8, 1);
      }
      continue;
    }
    for (let row = 0; row < 3; row++) {
      const shelf = y + 45 + row * 26;
      ctx.fillStyle = '#4a3528';
      ctx.fillRect(x + 7, shelf, 114, 4);
      for (let i = 0; i < 8; i++) {
        const w = 6 + (i * 13 + row * 7 + index) % 7;
        const h = 7 + (i * 11 + index * 7 + row) % 15;
        const u = x + 9 + i * 14;
        ctx.fillStyle = css.set(design.stock[(i + row) % design.stock.length]).getStyle();
        ctx.fillRect(u, shelf - h, w, h);
        ctx.fillStyle = '#fff0c965';
        ctx.fillRect(u + 1, shelf - h + 2, w - 2, 2);
      }
    }
    const reflection = ctx.createLinearGradient(x, y, x + pitch, y + pitch);
    reflection.addColorStop(0, '#b1d3e95a');
    reflection.addColorStop(0.28, '#517a8a12');
    reflection.addColorStop(0.46, '#b8cedc5a');
    reflection.addColorStop(0.61, '#192a3b00');
    reflection.addColorStop(1, '#131d29a8');
    ctx.fillStyle = reflection;
    ctx.fillRect(x, y, pitch, pitch);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function buildCommercialFrontages(
  sites: CommercialSite[], roads: RoadSpatialGrid, buildings: BuildingSpatialGrid,
) {
  const group = new THREE.Group();
  group.name = 'Bangladeshi shopfronts';
  const parts = new StreetInstances();
  const frontageSigns: CitySign[] = [];
  const display: AtlasQuad[] = [];
  const projectionFootprints: Point2D[][] = [];
  const retailTrees: Point2D[][] = [];
  const solid = new THREE.BoxGeometry(1, 1, 1);
  const post = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const matte = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.49, metalness: 0.25 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90 });
  const bulb = new THREE.MeshStandardMaterial({
    color: 0xffe6b9, emissive: 0xffce8b, emissiveIntensity: 0.06, roughness: 0.35,
  });
  const texture = makeDisplayAtlas();
  const glass = new THREE.MeshStandardMaterial({
    map: texture, emissiveMap: texture, emissive: 0xd8b785, emissiveIntensity: 0.025, metalness: 0.23, roughness: 0.31,
  });
  const uniqueTypes = new Set<string>();
  let frontageCount = 0;
  let vendors = 0;
  for (const site of sites) {
    const roofY = Math.min(3.22, site.height - 0.33);
    if (roofY < 2.22) continue;
    const usage = Math.min(23, site.width - 0.22);
    const bays = site.title ? 1 : Math.min(4, Math.max(1, Math.round(usage / 4.35)));
    const standardWidth = usage / bays;
    const nx = Math.sin(site.yaw);
    const nz = Math.cos(site.yaw);
    const point = (u: number, v: number): Point2D => ({ x: site.x + nz * u + nx * v, z: site.z - nx * u + nz * v });
    for (let bay = 0; bay < bays; bay++) {
      const u = (bay - (bays - 1) / 2) * standardWidth;
      const w = standardWidth - 0.11;
      const index = CATALOG.findIndex(({ key }) => key === site.trade);
      const tile = index >= 0 ? index : (site.seed + bay * 7) % CATALOG.length;
      const design = CATALOG[tile];
      // Keep the backing and door hardware within a small surface offset on the surveyed wall.
      const overlay = rectangle(point(u, 0.077), w, 0.13, site.yaw);
      if (roads.footprintConflicts(overlay, 0.06) || buildings.footprintConflicts(overlay, 0.06, site.id)) continue;
      projectionFootprints.push(overlay);
      frontageCount++;
      uniqueTypes.add(design.key);

      const bodyTint = new THREE.Color(design.color).lerp(new THREE.Color(0xd5c5a9), 0.32);
      const add = (name: string, material: THREE.Material, side: number, elevation: number, depth: number,
        width: number, height: number, thickness: number, color?: THREE.ColorRepresentation, pitch = 0,
        geometry: THREE.BufferGeometry = solid): void => {
        const p = point(u + side, depth);
        parts.add(name, geometry, material, p.x, elevation, p.z, width, height, thickness, site.yaw, color, pitch);
      };
      const panes = design.layout === 'windows' ? 3 : design.layout === 'shutter' ? 1 : 2;
      const panelWidth = (w - 0.22) / panes;
      const h = roofY - 0.78;
      add('Retail fascia', matte, 0, roofY - 0.23, 0.043, w, 0.50, 0.08, bodyTint);
      add('Street-level plinth', matte, 0, 0.17, 0.038, w, 0.31, 0.072, bodyTint);
      for (let p = 0; p < panes; p++) {
        const side = (p - (panes - 1) / 2) * panelWidth;
        const coord = point(u + side, 0.036);
        display.push({ ...coord, y: (h + 0.55) * 0.5, yaw: site.yaw, width: panelWidth - 0.034, height: h - 0.13, tile });
        if (p === 0 || design.layout !== 'shutter') {
          add('Anodised door frames', metal, side - panelWidth * 0.5, h * 0.5 + 0.26, 0.061, 0.047, h, 0.05, 0x57574e);
        }
        if (design.layout === 'door' && p === 1) {
          add('Shop door handle', metal, side - 0.2, 1.01, 0.088, 0.075, 0.052, 0.055, 0xc3ac7e);
        }
      }
      add('Glazing lintel', metal, 0, roofY - 0.5, 0.056, w - 0.12, 0.061, 0.048, 0x474941);
      const signPoint = point(u, 0.089);
      frontageSigns.push({ ...signPoint, y: roofY - 0.23, yaw: site.yaw, width: w * 0.89, height: 0.45,
        title: site.title ?? design.title, subtitle: site.subtitle ?? design.subtitle, color: design.color });

      const extendedDepth = design.layout === 'counter' ? 1.12 : 0.71;
      const outer = rectangle(point(u, extendedDepth * 0.53), w, extendedDepth, site.yaw);
      if (roads.footprintConflicts(outer, 0.10) || buildings.footprintConflicts(outer, 0.11, site.id)) continue;
      projectionFootprints.push(outer);
      retailTrees.push(outer);
      add('Canvas and metal canopies', trim, 0, roofY - 0.53, extendedDepth * 0.52, w, 0.08, extendedDepth,
        design.cloth, design.layout === 'counter' ? 0.18 : 0.075);
      add('Warm soffit lighting', bulb, 0, roofY - 0.64, 0.37, w * 0.64, 0.04, 0.045);
      if (design.layout === 'counter') {
        add('Vendor worktop', matte, 0, 0.89, 0.55, Math.min(w * 0.77, 2.85), 0.10, 0.56, 0xb29d79);
        add('Vendor counter base', trim, 0, 0.47, 0.55, Math.min(w * 0.71, 2.70), 0.77, 0.49, design.cloth);
        for (let i = -1; i <= 1; i++) {
          add('Counter baskets', trim, i * 0.49, 0.99, 0.57, 0.33, 0.17, 0.31, design.stock[i + 1], 0, post);
        }
        vendors++;
      }
    }
  }

  const trimGroup = parts.build('Doors, awnings and vendor counters');
  const signGroup = buildCitySigns(frontageSigns);
  const displays = atlasMeshes(display, glass, 4, 4, 'Glazed shop display bays');
  group.add(trimGroup, signGroup.group, displays);
  let lastX = Infinity;
  let lastZ = Infinity;
  let lastQuality: GraphicsQuality | undefined;
  function updateVisibility(x: number, z: number, quality: GraphicsQuality): void {
    if (lastQuality === quality && Math.hypot(x - lastX, z - lastZ) < 24) return;
    lastX = x;
    lastZ = z;
    lastQuality = quality;
    const limit = quality === 'high' ? 230 : quality === 'medium' ? 170 : 102;
    restrictInstances(trimGroup, x, z, limit);
    restrictMeshes(displays, x, z, limit);
    restrictMeshes(signGroup.group, x, z, limit + 28);
  }
  return {
    group, frontageCount, tradeCount: uniqueTypes.size, vendors, projectionFootprints, retailTrees, updateVisibility,
    setNightMode(night: boolean): void {
      signGroup.setNightMode(night);
      glass.emissiveIntensity = night ? 0.51 : 0.025;
      bulb.emissiveIntensity = night ? 2.25 : 0.06;
    },
  };
}

export function restrictMeshes(group: THREE.Group, x: number, z: number, limit: number): void {
  keepNear(group, (item) => {
    const bounds = (item as THREE.Mesh).geometry?.boundingSphere;
    return !bounds || Math.hypot(bounds.center.x - x, bounds.center.z - z) - bounds.radius <= limit;
  });
}