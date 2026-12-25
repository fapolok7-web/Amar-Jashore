import * as THREE from 'three';
import { gunzip, packColumn, packIndex, packNormals, unpackColumn, unpackIndex, unpackNormals, type Packed } from './geometryCodec';

export interface MergedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Representative source node name, used by the paint/glass name hints. */
  nodeName: string;
}

export interface PreparedModel {
  body: MergedPart[];
  steering: MergedPart[];
  wheels: { center: THREE.Vector3; radius: number; front: boolean; parts: MergedPart[] }[];
}

/**
 * A prepared vehicle as one gzipped file, written by scripts/bake-vehicles.html: opening the original FBX/OBJ/GLB and
 * cutting it up takes seconds, reading this back takes a moment. Layout: "JDV2", JSON length, JSON, geometry, pictures.
 */
const MAGIC = 0x3256444a;

interface PartRecord {
  material: string;
  nodeName: string;
  vertices: number;
  indices: number;
  position: Packed[];
  uv: Packed[];
}
interface Header {
  /** What the model was prepared with; a changed manifest or cockpit makes the file stale. */
  key: string;
  materials: unknown[];
  textures: { image?: string }[];
  images: { uuid: string; type: string; bytes: number }[];
  body: PartRecord[];
  steering: PartRecord[];
  wheels: { center: number[]; radius: number; front: boolean; parts: PartRecord[] }[];
}

/** Pictures only read as colour can be slightly lossy; everything else (bumps, roughness, cut-outs) stays exact. */
async function shrinkImage(url: string, exact: boolean, limit = Infinity): Promise<Blob> {
  const original = await (await fetch(url)).blob();
  const bitmap = await createImageBitmap(original, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const canvas = document.createElement('canvas');
  const share = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * share);
  canvas.height = Math.round(bitmap.height * share);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return original;
  const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', exact ? 1 : 0.94));
  return smaller && smaller.type === 'image/webp' && smaller.size < original.size ? smaller : original;
}

/** `maxTexture` is the largest side of a colour picture; bump and roughness pictures get half of it. */
export async function encodeModel(model: PreparedModel, key: string, maxTexture = Infinity): Promise<Blob> {
  const meta: Record<string, Record<string, any>> = { geometries: {}, materials: {}, textures: {}, images: {}, shapes: {} };
  const chunks: BlobPart[] = [];
  const push = (bytes: Uint8Array) => { chunks.push(bytes as Uint8Array<ArrayBuffer>); };
  const record = ({ geometry, material, nodeName }: MergedPart): PartRecord => {
    meta.materials[material.uuid] ??= material.toJSON(meta as never);
    const columns = (name: string, size: number, finest?: number) => Array.from({ length: size }, (_, k) => {
      const { bytes, scale } = packColumn(geometry.getAttribute(name).array, size, k, finest);
      push(bytes);
      return scale;
    });
    const position = columns('position', 3);
    const uv = columns('uv', 2, 1 / 8192); // an eighth of a pixel on a 1024 px picture
    packNormals(geometry.getAttribute('normal').array).forEach(push);
    push(packIndex(geometry.index!.array));
    return { material: material.uuid, nodeName, vertices: geometry.getAttribute('position').count, indices: geometry.index!.count, position, uv };
  };
  const body = model.body.map(record);
  const steering = model.steering.map(record);
  const wheels = model.wheels.map((wheel) => ({
    center: wheel.center.toArray(), radius: wheel.radius, front: wheel.front, parts: wheel.parts.map(record),
  }));

  // Models often carry the same picture several times over; keep one, and one texture for each way it is used
  const exact = new Set<string>();
  for (const material of Object.values(meta.materials)) for (const [slot, id] of Object.entries(material)) {
    if (/Map$|^map$/.test(slot) && slot !== 'map' && slot !== 'emissiveMap' && meta.textures[id as string]) exact.add(meta.textures[id as string].image);
  }
  const firstImage = new Map<string, string>();
  const sameImage: Record<string, string> = {};
  for (const [id, image] of Object.entries(meta.images)) {
    const url = image.url as string;
    if (!firstImage.has(url)) firstImage.set(url, id);
    sameImage[id] = firstImage.get(url)!;
    if (exact.has(id)) exact.add(sameImage[id]);
  }
  const firstTexture = new Map<string, string>();
  const sameTexture: Record<string, string> = {};
  for (const [id, texture] of Object.entries(meta.textures)) {
    texture.image = sameImage[texture.image];
    const { uuid: _uuid, name: _name, ...rest } = texture;
    const look = JSON.stringify(rest);
    if (!firstTexture.has(look)) firstTexture.set(look, id);
    sameTexture[id] = firstTexture.get(look)!;
  }
  for (const material of Object.values(meta.materials)) for (const [slot, id] of Object.entries(material)) {
    if (/map$/i.test(slot) && typeof id === 'string' && sameTexture[id]) material[slot] = sameTexture[id];
  }
  const images: Header['images'] = [];
  for (const [url, id] of firstImage) {
    const picture = await shrinkImage(url, exact.has(id) && maxTexture === Infinity, exact.has(id) ? maxTexture / 2 : maxTexture);
    images.push({ uuid: id, type: picture.type, bytes: picture.size });
    chunks.push(picture);
  }
  const header: Header = {
    key, materials: Object.values(meta.materials), images, body, steering, wheels,
    textures: [...firstTexture.values()].map((id) => meta.textures[id]),
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const file = new Blob([new Uint32Array([MAGIC, json.length]), json, ...chunks]);
  return new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

/** Exporters call everything "physical"; without coat, sheen or special glass the standard shader gives the same picture for less work. */
function isPlainPhysical(m: THREE.MeshPhysicalMaterial): boolean {
  return m.isMeshPhysicalMaterial && !m.transmission && !m.clearcoat && !m.sheen && !m.iridescence && !m.anisotropy && !m.dispersion
    && Math.abs(m.ior - 1.5) < 0.001 && m.specularIntensity === 1 && m.specularColor.getHex() === 0xffffff && !m.specularIntensityMap && !m.specularColorMap;
}

/** Null if the file is missing, damaged or was made from other settings. */
export async function decodeModel(file: ArrayBuffer, key: string): Promise<PreparedModel | null> {
  const buffer = await gunzip(file);
  if (buffer.byteLength < 8) return null;
  const [magic, length] = new Uint32Array(buffer, 0, 2);
  if (magic !== MAGIC) return null;
  const bytes = new Uint8Array(buffer);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as Header;
  if (header.key !== key) return null;

  let at = 8 + length;
  const shapes = new Map<PartRecord, THREE.BufferGeometry>();
  for (const item of [...header.body, ...header.steering, ...header.wheels.flatMap((wheel) => wheel.parts)]) {
    const { vertices, indices } = item;
    const geometry = new THREE.BufferGeometry();
    for (const [name, scales] of [['position', item.position], ['uv', item.uv]] as const) {
      const values = new Float32Array(vertices * scales.length);
      scales.forEach((scale, k) => {
        at += unpackColumn(bytes, at, vertices, scale, values, scales.length, k);
      });
      geometry.setAttribute(name, new THREE.BufferAttribute(values, scales.length));
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(unpackNormals(bytes, at, vertices), 4, true));
    at += vertices * 4;
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    unpackIndex(bytes, at, index);
    at += indices * 3;
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    shapes.set(item, geometry);
  }

  const urls: string[] = [];
  const pictures = header.images.map(({ uuid, type, bytes: size }) => {
    const url = URL.createObjectURL(new Blob([bytes.subarray(at, at + size)], { type }));
    at += size;
    urls.push(url);
    return { uuid, url };
  });
  const loader = new THREE.ObjectLoader();
  const images = await loader.parseImagesAsync(pictures as never);
  // Unpacked in the background here, or else on the main thread when they go to the graphics card
  await Promise.all(Object.values(images as unknown as Record<string, { data?: unknown }>).map(({ data }) =>
    (data instanceof HTMLImageElement ? data.decode().catch(() => undefined) : undefined)));
  urls.forEach((url) => URL.revokeObjectURL(url));
  const textures = loader.parseTextures(header.textures as never, images as never);
  const materials = loader.parseMaterials(header.materials as never, textures as never) as unknown as Record<string, THREE.Material>;
  for (const [id, material] of Object.entries(materials) as [string, THREE.MeshPhysicalMaterial][]) {
    // Refracting glass makes the renderer draw the entire city a second time; plain tinted glass looks the same from outside
    if (material.transmission > 0) {
      material.transmission = 0;
      material.transparent = true;
      material.opacity = Math.max(material.opacity, 0.5);
    }
    // Solid parts with cut-out edges need no separate pass for their back faces
    if (material.transparent && material.opacity === 1) material.forceSinglePass = true;
    if (isPlainPhysical(material)) {
      const plain = new THREE.MeshStandardMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(plain, material);
      materials[id] = plain;
    }
  }
  const part = (item: PartRecord): MergedPart => ({ geometry: shapes.get(item)!, material: materials[item.material], nodeName: item.nodeName });
  return {
    body: header.body.map(part), steering: header.steering.map(part),
    wheels: header.wheels.map((wheel) => ({ ...wheel, center: new THREE.Vector3(...wheel.center), parts: wheel.parts.map(part) })),
  };
}
