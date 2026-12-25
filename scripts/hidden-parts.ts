import * as THREE from 'three';
import type { MergedPart, PreparedModel } from '../src/game/bakedModel';
import type { VehicleSpec } from '../src/game/vehicle';

/**
 * Leaves out what nobody can ever see, such as the engine under a closed bonnet. The car is looked at from every side the
 * game's cameras allow and from the driver's seat; each patch of surface that shows up in no picture, and touches none
 * that does, is dropped. Glass hides nothing, and neither do parts that move (wheels, steering wheel).
 */
const PATCH = 0.05; // metres
const SIZE = 1400;

export function dropHidden(model: PreparedModel, spec: VehicleSpec): { before: number; after: number } {
  const solid = model.body.filter((part) => !part.material.transparent && !(part.material.alphaTest > 0));
  const patches = new Map<string, number>();
  const patchAt: { part: number; cell: number[] }[] = [];
  const patchOf: Uint32Array[] = [];
  const scene = new THREE.Scene();
  const shaders = new Map<THREE.Side, THREE.ShaderMaterial>();
  solid.forEach(({ geometry, material }, part) => {
    const position = geometry.getAttribute('position');
    const index = geometry.index!;
    const triangles = index.count / 3;
    const own = new Uint32Array(triangles);
    const corners = new Float32Array(index.count * 3);
    const colors = new Uint8Array(index.count * 3);
    for (let i = 0; i < triangles; i++) {
      const middle = [0, 0, 0];
      for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
        const value = position.getComponent(index.getX(i * 3 + c), k);
        corners[(i * 3 + c) * 3 + k] = value;
        middle[k] += value / 3;
      }
      const cell = middle.map((value) => Math.floor(value / PATCH));
      const key = `${part},${cell}`;
      let id = patches.get(key);
      if (id === undefined) {
        id = patchAt.length;
        patches.set(key, id);
        patchAt.push({ part, cell });
      }
      own[i] = id;
      for (let c = 0; c < 3; c++) colors.set([(id + 1) & 255, ((id + 1) >> 8) & 255, (id + 1) >> 16], (i * 3 + c) * 3);
    }
    patchOf.push(own);
    const flat = new THREE.BufferGeometry();
    flat.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    flat.setAttribute('patchColor', new THREE.BufferAttribute(colors, 3, true));
    if (!shaders.has(material.side)) shaders.set(material.side, new THREE.ShaderMaterial({
      side: material.side,
      vertexShader: 'attribute vec3 patchColor; varying vec3 vPatch; void main() { vPatch = patchColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vPatch; void main() { gl_FragColor = vec4(vPatch, 1.0); }',
    }));
    const mesh = new THREE.Mesh(flat, shaders.get(material.side));
    mesh.frustumCulled = false;
    scene.add(mesh);
  });

  const renderer = new THREE.WebGLRenderer({ antialias: false });
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE);
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const words = new Uint32Array(pixels.buffer);
  const seen = new Uint8Array(patchAt.length + 1);
  const look = (camera: THREE.PerspectiveCamera, toward: THREE.Vector3) => {
    camera.lookAt(toward);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
    for (let i = 0; i < words.length; i++) seen[words[i] & 0xffffff] = 1;
  };
  const middle = new THREE.Vector3(0, spec.height / 2, 0);
  for (const far of [spec.halfLength + 1, spec.halfLength * 2.4]) {
    const camera = new THREE.PerspectiveCamera(2 * THREE.MathUtils.radToDeg(Math.atan((spec.halfLength * 1.08) / far)), 1, 0.1, 60);
    for (const elevation of [-0.25, -0.08, 0.06, 0.25, 0.55, 0.95, 1.4]) for (let i = 0; i < 24; i++) {
      const around = ((i + (far > spec.halfLength + 1 ? 0.5 : 0)) / 24) * Math.PI * 2;
      camera.position.setFromSphericalCoords(far, Math.PI / 2 - elevation, around).add(middle);
      look(camera, middle);
    }
  }
  if (spec.cockpit) {
    const camera = new THREE.PerspectiveCamera(96, 1, 0.02, 30);
    for (const [x, y, z] of [[0, 0, 0], [0.06, 0, 0], [-0.06, 0, 0], [0, 0.05, 0.05], [0, -0.05, -0.08]]) {
      camera.position.fromArray(spec.cockpit.eye).add(new THREE.Vector3(x, y, z));
      for (const side of [[1, 0, 0], [-1, 0, 0], [0.001, 1, 0], [0.001, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        look(camera, camera.position.clone().add(new THREE.Vector3(...side)));
      }
    }
  }
  renderer.dispose();
  renderer.forceContextLoss();

  const kept = patchAt.map(({ part, cell }) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const id = patches.get(`${part},${cell[0] + x},${cell[1] + y},${cell[2] + z}`);
      if (id !== undefined && seen[id + 1]) return true;
    }
    return false;
  });
  let before = 0;
  let after = 0;
  solid.forEach((part, i) => {
    before += patchOf[i].length;
    after += keepTriangles(part, (triangle) => kept[patchOf[i][triangle]]);
  });
  model.body = model.body.filter((part) => part.geometry.index!.count > 0);
  return { before, after };
}

/** Rebuilds a part from the chosen triangles, numbering vertices in the order they are first used. */
function keepTriangles(part: MergedPart, keep: (triangle: number) => boolean): number {
  const { geometry } = part;
  const index = geometry.index!;
  const numbers = new Map<number, number>();
  const corners: number[] = [];
  for (let i = 0; i < index.count; i++) {
    if (!keep((i / 3) | 0)) continue;
    const old = index.getX(i);
    if (!numbers.has(old)) numbers.set(old, numbers.size);
    corners.push(numbers.get(old)!);
  }
  const smaller = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { itemSize, array, normalized } = attribute as THREE.BufferAttribute;
    const values = new (array.constructor as new (length: number) => THREE.TypedArray)(numbers.size * itemSize);
    for (const [old, fresh] of numbers) for (let k = 0; k < itemSize; k++) values[fresh * itemSize + k] = array[old * itemSize + k];
    smaller.setAttribute(name, new THREE.BufferAttribute(values, itemSize, normalized));
  }
  smaller.setIndex(corners);
  part.geometry = smaller;
  return corners.length / 3;
}
