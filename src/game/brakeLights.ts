import * as THREE from 'three';

/** Which part of a model's bodywork is its brake lamps (car metres, rear is +Z). */
export interface BrakeLampSpec {
  /** Name of the material the lamps are made of. */
  material: string;
  /** Rearmost lamps only: nothing in front of this. */
  behind: number;
  low: number;
  high: number;
  /** Nothing closer to the middle of the car than this. */
  outside?: number;
  /** How far the light sits behind the lamps, to clear a lens in front of them. */
  lift?: number;
}

let haloTexture: THREE.CanvasTexture | undefined;
function halo(): THREE.CanvasTexture {
  if (haloTexture) return haloTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,40,24,0.6)');
  glow.addColorStop(0.3, 'rgba(255,24,14,0.18)');
  glow.addColorStop(1, 'rgba(255,10,6,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return (haloTexture = new THREE.CanvasTexture(canvas));
}

/** Red light laid over the model's own rear lamps, with a glow around each. Null if the model has none there. */
export function buildBrakeLights(body: THREE.Object3D, spec: BrakeLampSpec): THREE.Mesh | null {
  const points: number[] = [];
  for (const child of body.children) {
    if (!(child instanceof THREE.Mesh) || (child.material as THREE.Material).name !== spec.material) continue;
    const geometry = child.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute('position');
    const { index } = geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const corners = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      if (corners.every((v) => position.getZ(v) > spec.behind && position.getY(v) > spec.low && position.getY(v) < spec.high &&
        Math.abs(position.getX(v)) > (spec.outside ?? 0))) {
        for (const v of corners) points.push(position.getX(v), position.getY(v), position.getZ(v) + (spec.lift ?? 0));
      }
    }
  }
  if (!points.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const lamps = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xff1c10, toneMapped: false, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  }));
  lamps.name = 'Brake lights';
  lamps.visible = false;
  lamps.renderOrder = 4; // over the tinted glass some models have in front of the lamps

  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const side of [-1, 1]) {
    box.makeEmpty();
    for (let i = 0; i < points.length; i += 3) if (points[i] * side > 0) box.expandByPoint(point.fromArray(points, i));
    if (box.isEmpty()) continue;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    // A light bar shines from its outer end
    const x = Math.abs(box.max.x - box.min.x) > 0.5 ? side * (Math.max(Math.abs(box.min.x), Math.abs(box.max.x)) - 0.2) : (box.min.x + box.max.x) / 2;
    glow.position.set(x, (box.min.y + box.max.y) / 2, box.max.z + 0.12);
    glow.scale.setScalar(0.8);
    lamps.add(glow);
  }
  return lamps;
}
