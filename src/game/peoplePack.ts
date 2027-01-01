import * as THREE from 'three';
import { gunzip, packColumn, packIndex, packNormals, unpackColumn, unpackIndex, unpackNormals, type Packed } from './geometryCodec';

/** What a point of a body belongs to, kept in rig.x. rig.y is the stride direction and rig.z how fully it follows the limb. */
export const RIG = { body: 0, leg: 1, arm: 2, wrap: 3, tunic: 4 } as const;

export const BODIES = ['cap', 'vest', 'jacket', 'blazer', 'hoodie', 'kameez', 'saree', 'orna', 'officer', 'policewoman'] as const;
export type BodyName = (typeof BODIES)[number];

/** One modelled person as scripts/bake-people.html makes them. */
export interface PackBody { name: string; position: number[]; normal: number[]; uv: number[]; rig: number[]; index: number[] }

interface BodyRecord { name: string; vertices: number; indices: number; position: Packed[]; uv: Packed[]; rig: Packed[] }
interface Header { bodies: BodyRecord[]; colours: number; masks: number }

const COLUMNS = [['position', 3], ['uv', 2], ['rig', 3]] as const;

/** Layout: JSON length, JSON, each body's columns, then the two pictures; all of it gzipped. */
export async function encodePeople(bodies: PackBody[], colours: Blob, masks: Blob): Promise<Blob> {
  const chunks: BlobPart[] = [];
  const push = (bytes: Uint8Array) => { chunks.push(bytes as Uint8Array<ArrayBuffer>); };
  const records = bodies.map((body): BodyRecord => {
    const scales = COLUMNS.map(([name, size]) => Array.from({ length: size }, (_, k) => {
      const { bytes, scale } = packColumn(body[name], size, k);
      push(bytes);
      return scale;
    }));
    packNormals(body.normal).forEach(push);
    push(packIndex(body.index));
    return { name: body.name, vertices: body.position.length / 3, indices: body.index.length, position: scales[0], uv: scales[1], rig: scales[2] };
  });
  const json = new TextEncoder().encode(JSON.stringify({ bodies: records, colours: colours.size, masks: masks.size } satisfies Header));
  const file = new Blob([new Uint32Array([json.length]), json, ...chunks, colours, masks]);
  return new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

const shapes = new Map<BodyName, THREE.BufferGeometry>();

/** The shape of someone from the pack; null until it is here, or if it could not be fetched. */
export function bodyShape(name: BodyName): THREE.BufferGeometry | null {
  return shapes.get(name) ?? null;
}

/** Fetches the people. Without them everybody is drawn with the simple figures. */
export async function loadPeople(url = '/assets/models/baked/people.bin'): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status}`);
    const buffer = await gunzip(await response.arrayBuffer());
    const bytes = new Uint8Array(buffer);
    const length = new Uint32Array(buffer, 0, 1)[0];
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as Header;
    let at = 4 + length;
    const ready: [BodyName, THREE.BufferGeometry][] = [];
    for (const body of header.bodies) {
      const shape = new THREE.BufferGeometry();
      for (const [name, size] of COLUMNS) {
        const values = new Float32Array(body.vertices * size);
        for (let k = 0; k < size; k++) at += unpackColumn(bytes, at, body.vertices, body[name][k], values, size, k);
        shape.setAttribute(name, new THREE.BufferAttribute(values, size));
      }
      shape.setAttribute('normal', new THREE.BufferAttribute(unpackNormals(bytes, at, body.vertices), 4, true));
      at += body.vertices * 4;
      const index = new Uint16Array(body.indices);
      unpackIndex(bytes, at, index);
      at += body.indices * 3;
      shape.setIndex(new THREE.BufferAttribute(index, 1));
      ready.push([body.name as BodyName, shape]);
    }
    const picture = (size: number) => {
      const blob = new Blob([bytes.slice(at, at + size)], { type: 'image/webp' });
      at += size;
      return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    };
    const [colours, masks] = await Promise.all([picture(header.colours), picture(header.masks)]);
    for (const [texture, image] of [[peopleMaterial.map!, colours], [clothMask, masks]] as const) {
      texture.image = image;
      texture.needsUpdate = true;
    }
    for (const [name, shape] of ready) shapes.set(name, shape);
  } catch (error) {
    console.warn('The people could not be loaded; drawing simple figures instead.', error);
  }
}

const picture = (colorSpace: THREE.ColorSpace) => {
  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 2;
  return texture;
};
export const clothMask = picture(THREE.NoColorSpace);

/**
 * Moves the same way as the simple figures in people.ts and takes the same numbers per person. The picture holds shading
 * only where the mask says top (red), trousers (green) or skin (blue), and everybody brings their own colours for those.
 */
export const peopleMaterial = new THREE.MeshLambertMaterial({ map: picture(THREE.SRGBColorSpace), side: THREE.DoubleSide });
peopleMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.clothMask = { value: clothMask };
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `
    #include <common>
    attribute vec3 rig;
    attribute vec4 gait;
    attribute vec4 style;
    attribute float stoop;
    attribute vec3 shirtColor;
    attribute vec3 pantsColor;
    attribute vec3 skinColor;
    varying vec3 vShirt;
    varying vec3 vPants;
    varying vec3 vSkin;
    void turnAt(inout vec3 p, inout vec3 n, float pivot, float angle) {
      float c = cos(angle);
      float s = sin(angle);
      float lever = p.y - pivot;
      p.yz = vec2(pivot + lever * c - p.z * s, lever * s + p.z * c);
      n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
    }
  `).replace('#include <beginnormal_vertex>', `
    #include <beginnormal_vertex>
    vec3 body = position;
    int kind = int(rig.x + 0.5);
    bool wrapped = gait.w > 0.5;
    bool tunic = style.y > 0.5;
    bool leg = kind == 1;
    bool arm = kind == 2;
    bool cloth = kind > 2;
    vShirt = shirtColor;
    vPants = pantsColor;
    vSkin = skinColor;
    if (body.y < 1.48) body.xz *= 0.97 + style.w * 0.07;
    if (leg && (wrapped || tunic)) {
      // Legs stay clear of the cloth around them
      float slim = smoothstep(0.92, 0.8, body.y) * (wrapped ? smoothstep(0.1, 0.25, body.y) : smoothstep(0.42, 0.55, body.y)) * 0.42;
      body.x = mix(body.x, sign(body.x) * 0.085, slim);
      body.z *= 1.0 - slim;
    }
    if ((kind == 3 && !wrapped) || (kind == 4 && !tunic)) body = vec3(0.0, 1.2, 0.0);

    float phase = gait.x;
    float stride = gait.y * (wrapped ? 0.55 : 1.0);
    float running = smoothstep(0.65, 0.95, gait.y);
    float paces = stoop > 0.4 ? stride * 0.25 : stride * (1.0 - 0.25 * running);
    if (leg) {
      float forward = max(0.0, cos(phase) * rig.y);
      turnAt(body, objectNormal, 0.49, -(paces * 1.35 * forward + paces * 0.14) * (1.0 - smoothstep(0.42, 0.56, body.y)));
      turnAt(body, objectNormal, 0.93, sin(phase) * rig.y * paces);
    } else if (arm) {
      float elbow = (stoop > 0.0 ? 0.3 : stoop < -0.5 ? 0.4 : 0.16) + gait.y * 0.45 + running * (stoop < -1.0 ? 0.0 : 0.85);
      turnAt(body, objectNormal, 1.13, elbow * (1.0 - smoothstep(1.05, 1.21, body.y)));
      turnAt(body, objectNormal, 1.41, sin(phase) * gait.y * rig.y * 0.8 * rig.z + abs(stoop) * rig.z);
      if (stoop < -1.0) body.x -= rig.y * 0.12 * smoothstep(1.4, 1.9, body.y);
    } else if (cloth) {
      float down = clamp((0.93 - body.y) / 0.85, 0.0, 1.0);
      body.z -= sin(phase) * paces * 0.62 * down * clamp(body.x / 0.1, -1.0, 1.0);
      body.xz *= 1.0 + down * paces * 0.12;
    }
    if (!leg && !cloth) {
      float turn = sin(phase) * gait.y * 0.2 * smoothstep(0.95, 1.35, arm ? 1.35 : position.y) * (arm ? 1.0 : 1.0 - 0.8 * smoothstep(1.46, 1.56, position.y));
      float c = cos(turn);
      float s = sin(turn);
      body.xz = vec2(body.x * c - body.z * s, body.x * s + body.z * c);
      objectNormal.xz = vec2(objectNormal.x * c - objectNormal.z * s, objectNormal.x * s + objectNormal.z * c);
      float bend = max(stoop, 0.0) * (1.0 + 0.05 * sin(phase)) + running * 0.17;
      turnAt(body, objectNormal, 0.93, -bend * (arm ? 1.0 : smoothstep(0.9, 1.06, position.y)));
    }
    body.y -= 0.85 * (1.0 - cos(paces * abs(sin(phase))));
  `).replace('#include <begin_vertex>', 'vec3 transformed = body;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
    #include <common>
    uniform sampler2D clothMask;
    varying vec3 vShirt;
    varying vec3 vPants;
    varying vec3 vSkin;
  `).replace('#include <map_fragment>', `
    vec3 shade = texture2D(map, vMapUv).rgb;
    vec3 part = texture2D(clothMask, vMapUv).rgb;
    float own = clamp(1.0 - part.r - part.g - part.b, 0.0, 1.0);
    diffuseColor.rgb *= shade * (own + 2.0 * (vShirt * part.r + vPants * part.g + vSkin * 1.3 * part.b));
  `);
};
peopleMaterial.customProgramCacheKey = () => 'people-pack';
