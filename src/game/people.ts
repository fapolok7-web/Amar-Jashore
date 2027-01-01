import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bodyShape, peopleMaterial, type BodyName } from './peoplePack';

export interface PersonLook {
  shirt: THREE.ColorRepresentation;
  pants: THREE.ColorRepresentation;
  skin: THREE.ColorRepresentation;
  /** 0 = bare head with hair, 1 = helmet or cap in the shirt colour. */
  helmet?: boolean;
  /** Lungi or saree: a long wrapped skirt over the legs. */
  wrap?: boolean;
  /** Wide straw hat of a field worker. */
  hat?: boolean;
  woman?: boolean;
  /** Panjabi or kameez: the shirt reaches down to the knees. */
  tunic?: boolean;
  /** Orna or hijab over the hair, in the colour of the trousers. */
  scarf?: boolean;
  beard?: boolean;
  /** Plain clothes, as issued. */
  uniform?: boolean;
  /** Someone from the character pack; the simple figure stands in when that is not there. */
  body?: BodyName;
}

const ZONE = { skin: 0, shirt: 1, leg: 2, hair: 3, shoe: 4, helmet: 5, wrap: 6, arm: 7, tunic: 8, bun: 9, scarf: 10 } as const;
type Zone = (typeof ZONE)[keyof typeof ZONE];

const HIP = 0.93;
const KNEE = 0.49;
const SHOULDER = 1.41;
const ELBOW = 1.13;

/** One body part. `swing` is the stride direction (-1/1, 0 = still) and `pivot` the joint height. */
interface Part { geometry: THREE.BufferGeometry; zone: Zone; swing: number; pivot: number }

/** A cross-section of the body: height, middle, half width and half depth. */
type Ring = [y: number, x: number, z: number, rx: number, rz: number];

/** Skin stretched over cross-sections from top to bottom, closed at both ends. `square` makes them boxier than an ellipse. */
function loft(rings: Ring[], segments: number, square = 2): THREE.BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  const [first, last] = [rings[0], rings[rings.length - 1]];
  const all: Ring[] = [[first[0], first[1], first[2], 0, 0], ...rings, [last[0], last[1], last[2], 0, 0]];
  for (const [y, x, z, rx, rz] of all) for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const round = square === 2 ? 1 : (Math.abs(s) ** square + Math.abs(c) ** square) ** (-1 / square);
    positions.push(x + s * rx * round, y, z + c * rz * round);
  }
  for (let j = 0; j + 1 < all.length; j++) for (let i = 0; i < segments; i++) {
    const [a, b] = [j * segments + i, j * segments + (i + 1) % segments];
    index.push(a, a + segments, b, b, a + segments, b + segments);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Skull, cheeks, jaw and chin; the face looks towards -Z. */
const HEAD: Ring[] = [
  [1.774, 0, 0.004, 0.022, 0.028], [1.766, 0, 0.004, 0.044, 0.056], [1.745, 0, 0.004, 0.063, 0.08], [1.715, 0, 0.002, 0.073, 0.093],
  [1.68, 0, 0, 0.0765, 0.0965], [1.65, 0, -0.003, 0.0745, 0.093], [1.62, 0, -0.01, 0.07, 0.085], [1.592, 0, -0.02, 0.0625, 0.074],
  [1.57, 0, -0.031, 0.052, 0.061], [1.552, 0, -0.042, 0.038, 0.046], [1.543, 0, -0.048, 0.022, 0.03],
];

function headAt(y: number): Ring {
  let i = 1;
  while (i < HEAD.length - 1 && HEAD[i][0] > y) i++;
  const [a, b] = [HEAD[i - 1], HEAD[i]];
  const t = THREE.MathUtils.clamp((a[0] - y) / (a[0] - b[0]), 0, 1);
  return a.map((value, k) => value + (b[k] - value) * t) as Ring;
}

/** A shell over the skull from the crown down to `edge(back)`, where back runs from -1 (face) to 1 (nape). */
function cap(edge: (back: number) => number, thick: number, segments: number, rows: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const t = j / rows;
    const y = 1.773 + (edge(Math.cos(a)) - 1.773) * t ** 1.4;
    const [, , z, rx, rz] = headAt(Math.max(y, 1.6));
    const fat = thick * (j === rows ? 0.2 : 1);
    positions.push(Math.sin(a) * (j ? rx + fat : 0), y + (1 - t) * thick, z + Math.cos(a) * (j ? rz + fat : 0) + (y < 1.62 ? 0.012 : 0));
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < segments; i++) {
    const [a, b] = [j * segments + i, j * segments + (i + 1) % segments];
    index.push(a, a + segments, b, b, a + segments, b + segments);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const smooth = (edge0: number, edge1: number, x: number) => THREE.MathUtils.smoothstep(x, edge0, edge1);

/** Everything a person can be made of; `fine` false leaves out what cannot be seen from across a road. */
function bodyParts(fine: boolean, [round, limb, skull] = fine ? [14, 10, 18] : [7, 6, 8]): Part[] {
  const parts: Part[] = [];
  const add = (geometry: THREE.BufferGeometry, zone: Zone, swing = 0, pivot = 0) => parts.push({ geometry, zone, swing, pivot });
  const some = (rings: Ring[]) => (fine ? rings : rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1));

  add(loft(some([
    [1.505, 0, 0.004, 0.056, 0.055], [1.478, 0, 0.006, 0.072, 0.062], [1.458, 0, 0.008, 0.115, 0.074], [1.437, 0, 0.008, 0.162, 0.082], [1.41, 0, 0.005, 0.182, 0.094],
    [1.34, 0, -0.002, 0.181, 0.112], [1.27, 0, -0.006, 0.174, 0.118], [1.19, 0, -0.004, 0.163, 0.11], [1.1, 0, 0, 0.153, 0.102], [1.02, 0, 0.002, 0.156, 0.103],
    [0.95, 0, 0.004, 0.17, 0.118], [0.88, 0, 0.004, 0.178, 0.127], [0.865, 0, 0.004, 0.168, 0.117],
  ]), round, 2.5), ZONE.shirt);
  add(loft(some([[1.58, 0, 0.012, 0.047, 0.05], [1.54, 0, 0.01, 0.048, 0.051], [1.49, 0, 0.008, 0.056, 0.056]]), limb), ZONE.skin);
  add(loft(some(HEAD), skull), ZONE.skin);
  if (fine) {
    // Nose with its wings, and ears
    add(loft([[1.664, 0, -0.094, 0.006, 0.008], [1.645, 0, -0.1, 0.0085, 0.013], [1.625, 0, -0.106, 0.0125, 0.017], [1.616, 0, -0.102, 0.016, 0.017], [1.609, 0, -0.096, 0.012, 0.011]], 8), ZONE.skin);
    for (const side of [-1, 1]) {
      add(new THREE.SphereGeometry(0.02, 7, 6).scale(0.42, 1.35, 0.85).rotateY(side * 0.35).translate(side * 0.077, 1.64, 0.008), ZONE.skin);
    }
    // Shirt collar
    add(new THREE.TorusGeometry(0.058, 0.0075, 5, 14).rotateX(Math.PI / 2 - 0.16).scale(1, 1.5, 1).translate(0, 1.49, 0.002), ZONE.shirt);
  }
  // Short hair: high over the forehead, down to the nape behind, sideburns in between
  add(cap((back) => (back < -0.25 ? 1.716 : THREE.MathUtils.lerp(1.665, 1.59, smooth(-0.25, 0.75, back))), 0.011, round, fine ? 6 : 3), ZONE.hair);
  add(loft(some([[1.7, 0, 0.085, 0.03, 0.02], [1.67, 0, 0.108, 0.05, 0.038], [1.63, 0, 0.112, 0.055, 0.042], [1.585, 0, 0.098, 0.047, 0.034], [1.56, 0, 0.08, 0.02, 0.014]]), limb), ZONE.bun);
  add(cap((back) => (back < -0.6 ? 1.725 : 1.68), 0.03, round, fine ? 5 : 3), ZONE.helmet);
  // Orna: over the head, round the face and across the shoulders
  add(cap((back) => (back < -0.55 ? 1.712 : 1.56), 0.022, round, fine ? 6 : 4), ZONE.scarf);
  add(loft([[1.57, 0, 0.012, 0.074, 0.078], [1.53, 0, 0.004, 0.077, 0.083], [1.485, 0, 0, 0.115, 0.096], [1.45, 0, 0, 0.165, 0.112], [1.38, 0, -0.004, 0.197, 0.128], [1.27, 0, -0.012, 0.187, 0.134], [1.255, 0, -0.012, 0.17, 0.12]], round), ZONE.scarf);
  const skirt = (rings: Ring[], zone: Zone) => add(loft(rings, round, 2.2), zone);
  skirt([[0.95, 0, 0.004, 0.14, 0.09], [0.89, 0, 0.004, 0.166, 0.114], [0.8, 0, 0.004, 0.182, 0.13], [0.62, 0, 0.004, 0.178, 0.132], [0.44, 0, 0.004, 0.184, 0.14], [0.26, 0, 0.004, 0.192, 0.15], [0.1, 0, 0.004, 0.2, 0.158], [0.095, 0, 0.004, 0.18, 0.14]], ZONE.wrap);
  skirt([[1.05, 0, 0.004, 0.145, 0.095], [0.93, 0, 0.004, 0.179, 0.127], [0.78, 0, 0.004, 0.19, 0.137], [0.62, 0, 0.004, 0.2, 0.146], [0.49, 0, 0.004, 0.208, 0.152], [0.485, 0, 0.004, 0.19, 0.14]], ZONE.tunic);

  for (const side of [-1, 1]) {
    const at = (rings: [number, number, number, number, number][]) => rings.map(([y, x, z, rx, rz]) => [y, side * x, z, rx, rz] as Ring);
    add(loft(some(at([
      [0.955, 0.08, 0.004, 0.075, 0.09], [0.9, 0.084, 0.004, 0.083, 0.098], [0.8, 0.086, 0, 0.079, 0.09], [0.68, 0.087, -0.004, 0.069, 0.079], [0.56, 0.088, -0.006, 0.058, 0.067],
      [0.52, 0.088, -0.007, 0.055, 0.063], [0.48, 0.088, -0.005, 0.053, 0.061], [0.43, 0.088, 0.002, 0.052, 0.06], [0.34, 0.088, 0.01, 0.053, 0.062], [0.22, 0.088, 0.008, 0.043, 0.049], [0.12, 0.088, 0.004, 0.036, 0.041], [0.075, 0.088, 0.002, 0.036, 0.044],
    ])), limb), ZONE.leg, side, HIP);
    // Shoe, sole flat on the ground
    const shoe = new THREE.SphereGeometry(1, fine ? 10 : 6, fine ? 7 : 4).scale(0.047, 0.062, 0.135).translate(side * 0.09, 0.042, -0.052);
    const p = shoe.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0.004, p.getY(i) * (p.getZ(i) < -0.08 ? 0.8 : 1)));
    shoe.computeVertexNormals();
    add(shoe, ZONE.shoe, side, HIP);
    const arm: [number, number, number, number, number][] = [
      [1.437, 0.158, 0.006, 0.02, 0.03], [1.424, 0.172, 0.006, 0.037, 0.046], [1.39, 0.188, 0.005, 0.045, 0.053], [1.33, 0.199, 0.003, 0.044, 0.052], [1.24, 0.209, 0.002, 0.042, 0.048], [1.17, 0.217, 0.002, 0.037, 0.041],
      [1.13, 0.221, 0.002, 0.036, 0.039], [1.09, 0.224, 0, 0.037, 0.041], [1.03, 0.229, -0.003, 0.034, 0.039], [0.95, 0.235, -0.007, 0.026, 0.031], [0.885, 0.239, -0.01, 0.02, 0.026],
      [0.86, 0.24, -0.012, 0.019, 0.03], [0.82, 0.24, -0.015, 0.0185, 0.039], [0.785, 0.238, -0.017, 0.017, 0.037], [0.745, 0.233, -0.018, 0.0145, 0.031], [0.71, 0.227, -0.018, 0.011, 0.022],
    ];
    add(loft(some(at(arm)), limb), ZONE.arm, -side, SHOULDER);
    if (fine) add(loft(at([[0.855, 0.236, -0.034, 0.012, 0.012], [0.825, 0.229, -0.052, 0.0125, 0.0125], [0.79, 0.224, -0.06, 0.0105, 0.011], [0.77, 0.222, -0.061, 0.007, 0.007]]), 6), ZONE.arm, -side, SHOULDER);
  }
  return parts;
}

function personGeometry(fine: boolean): THREE.BufferGeometry {
  return mergeGeometries(bodyParts(fine).map(({ geometry, zone, swing, pivot }) => {
    geometry.deleteAttribute('uv');
    const { count } = geometry.getAttribute('position');
    const rig = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rig.set([zone, swing, pivot], i * 3);
    geometry.setAttribute('rig', new THREE.BufferAttribute(rig, 3));
    return geometry;
  }))!;
}

export interface SeatPose { reach: number; lean: number; hands?: number; /** Between the hands and the middle. */ spread?: number; /** Angles of the thighs and knees. */ seat?: number; shin?: number; size?: number; /** Leave the legs out where nobody can see them. */ legless?: boolean }
export interface SeatedLook { shirt: number; pants: number; skin: number; woman?: boolean; beard?: boolean; /** Bare head by default. */ helmet?: boolean }

/**
 * Someone sitting with the hips at the origin, for riding in vehicles. `reach` is how far ahead the hands are and `hands`
 * how high they are above the seat. Handed over part by part with the colour of each.
 */
export function seatedPerson(look: SeatedLook, { reach, lean, hands = 0.26, spread = 0.17, seat = 1.42, shin = -1.35, size = 1, legless = false }: SeatPose, add: (geometry: THREE.BufferGeometry, tint: number) => void): void {
  const HAIR = 0x120e0c;
  const [upper, fore] = [SHOULDER - ELBOW, 0.31];
  // Two bones to the wheel or handlebar
  const from = { y: SHOULDER - HIP, z: -Math.sin(lean) * (SHOULDER - HIP) };
  const [dy, dz] = [hands - from.y * Math.cos(lean), -reach - from.z];
  const span = Math.min(upper + fore - 0.005, Math.max(0.12, Math.hypot(dy, dz)));
  const bend = Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + fore * fore - span * span) / (2 * upper * fore), -1, 1));
  const lift = Math.atan2(-dz, -dy) - Math.acos(THREE.MathUtils.clamp((upper * upper + span * span - fore * fore) / (2 * upper * span), -1, 1)) + lean;
  const v = new THREE.Vector3();
  const turn = (pivot: number, angle: number) => {
    const [c, s, lever] = [Math.cos(angle), Math.sin(angle), v.y - pivot];
    v.set(v.x, pivot + lever * c - v.z * s, lever * s + v.z * c);
  };
  for (const { geometry, zone, swing } of bodyParts(false, [9, 6, 10])) {
    if (zone === ZONE.wrap || zone === ZONE.tunic || zone === ZONE.scarf || (zone === ZONE.bun && !look.woman) || (zone === ZONE.helmet && !look.helmet) || (zone === ZONE.hair && look.helmet) || (legless && (zone === ZONE.leg || zone === ZONE.shoe))) continue;
    const p = geometry.getAttribute('position');
    const sleeve: boolean[] = [];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      sleeve.push(v.y > 1.18);
      if (zone === ZONE.leg || zone === ZONE.shoe) {
        turn(KNEE, shin * (1 - smooth(KNEE - 0.07, KNEE + 0.07, v.y)));
        turn(HIP, seat);
        v.x += Math.sign(v.x) * 0.02;
      } else {
        if (zone === ZONE.arm) {
          turn(ELBOW, bend * (1 - smooth(ELBOW - 0.06, ELBOW + 0.06, v.y)));
          turn(SHOULDER, lift);
          v.x -= swing * (spread - 0.235) * THREE.MathUtils.clamp((-v.z - 0.05) / reach, 0, 1);
        }
        turn(HIP, zone === ZONE.arm ? -lean : -lean * smooth(HIP - 0.05, HIP + 0.15, v.y));
      }
      p.setXYZ(i, v.x * size, (v.y - HIP + 0.06) * size, v.z * size);
    }
    geometry.computeVertexNormals();
    if (zone === ZONE.arm) {
      // Short sleeves: the arm in two colours
      const index = geometry.index!;
      for (const cloth of [true, false]) {
        const own: number[] = [];
        for (let i = 0; i < index.count; i += 3) if (sleeve[index.getX(i)] === cloth) own.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
        if (!own.length) continue;
        const half = geometry.clone();
        half.setIndex(own);
        add(half, cloth ? look.shirt : look.skin);
      }
    } else {
      add(geometry, zone === ZONE.skin ? look.skin : zone === ZONE.shirt || zone === ZONE.helmet ? look.shirt : zone === ZONE.leg ? look.pants : zone === ZONE.shoe ? 0x2a211c : HAIR);
    }
  }
  // Eyes and brows
  const face = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, tint: number) => {
    v.set(x, y, z);
    turn(HIP, -lean);
    add(geometry.translate(v.x * size, (v.y - HIP + 0.06) * size, v.z * size), tint);
  };
  if (!look.helmet) for (const side of [-1, 1]) {
    face(new THREE.SphereGeometry(0.0095, 6, 5).scale(1.35, 0.75, 0.5), side * 0.031, 1.654, -0.0875, 0xe8e2da);
    face(new THREE.SphereGeometry(0.0055, 6, 5).scale(1, 1, 0.5), side * 0.031, 1.654, -0.0925, 0x1a100b);
    face(new THREE.BoxGeometry(0.03, 0.005, 0.006).rotateZ(side * -0.1).rotateY(side * -0.3), side * 0.031, 1.673, -0.0905, HAIR);
  }
  if (look.beard) face(new THREE.SphereGeometry(0.05, 9, 7).scale(1.08, 0.95, 1), 0, 1.568, -0.042, HAIR);
}

const lying = new THREE.Quaternion();
const sideways = new THREE.Vector3(1, 0, 0);
const sight = new THREE.Frustum();
const sightMatrix = new THREE.Matrix4();
const figure = new THREE.Sphere(new THREE.Vector3(), 4); // generous, since the camera still moves this frame

/** Tells every crowd where the camera looks. */
export function setCrowdView(camera: THREE.Camera): void {
  sight.setFromProjectionMatrix(sightMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

function inView(x: number, y: number, z: number): boolean {
  figure.center.set(x, y + 1, z);
  return sight.intersectsSphere(figure);
}

/** Clothes and faces are drawn from where a point lies on the body at rest, so nobody needs a texture. */
const material = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
material.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `
    #include <common>
    attribute vec3 rig;
    attribute vec4 gait;
    attribute vec4 style;
    attribute float stoop;
    attribute vec3 shirtColor;
    attribute vec3 pantsColor;
    attribute vec3 skinColor;
    varying vec4 vRest;
    varying vec4 vStyle;
    varying vec2 vDress;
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
    int zone = int(rig.x + 0.5);
    bool woman = style.x > 0.5 && style.x < 1.5;
    bool wrapped = gait.w > 0.5;
    bool leg = zone == 2 || zone == 4;
    bool arm = zone == 7;
    bool cloth = zone == 6 || zone == 8;
    vRest = vec4(position, rig.x);
    vStyle = style;
    vDress = gait.zw;
    vShirt = shirtColor;
    vPants = pantsColor;
    vSkin = skinColor;

    // Build: heavier or lighter, and a narrower waist and shoulders for women
    if (body.y < 1.5) body.xz *= 0.95 + style.w * 0.13;
    if (woman) {
      if (arm) body.x -= rig.y * -0.017;
      if (zone == 1 || zone == 8) {
        body.x *= 1.0 - 0.09 * smoothstep(1.2, 1.4, body.y) - 0.09 * smoothstep(0.1, 0.0, abs(body.y - 1.12)) + 0.06 * smoothstep(1.0, 0.92, body.y);
        if (body.z < 0.0) body.z -= 0.02 * smoothstep(0.1, 0.0, abs(body.y - 1.28));
      }
      if (zone == 10 && body.z < 0.0) body.z -= 0.022 * smoothstep(0.14, 0.02, abs(body.y - 1.28));
      if (zone == 0 && body.y > 1.54) body.x *= 0.95;
    }
    if (zone == 5 && style.x > 1.5 && style.x < 2.5) body.xz *= 0.88; // a prayer cap sits close
    if (zone == 1 && style.y > 0.5) body.xz *= 1.0 - 0.18 * smoothstep(1.06, 0.95, body.y);
    // Room in the clothes
    if (zone == 2 && !wrapped) body += normal * (0.006 * smoothstep(0.88, 0.75, body.y) + 0.012 * smoothstep(0.5, 0.12, body.y));

    // What this one does not wear collapses to a point inside the body
    bool worn = zone == 3 ? (gait.z < 0.5 || gait.z > 1.5) && style.z < 0.5 : zone == 5 ? gait.z > 0.5 : zone == 6 ? wrapped : zone == 8 ? style.y > 0.5
      : zone == 9 ? woman && style.z < 0.5 && gait.z < 0.5 : zone == 10 ? style.z > 0.5 : true;
    if (!worn) body = vec3(0.0, 1.2, 0.0);
    if (zone == 5 && gait.z > 1.5) {
      float rim = clamp((1.803 - position.y) / 0.12, 0.0, 1.0);
      vec2 way = position.xz / max(0.001, length(position.xz));
      body = vec3(way.x * rim * 0.29, 1.86 - rim * 0.145, way.y * rim * 0.29);
      objectNormal = normalize(vec3(way.x * 0.5, 0.86, way.y * 0.5));
    }

    float phase = gait.x;
    float stride = gait.y * (wrapped ? 0.55 : 1.0);
    float running = smoothstep(0.65, 0.95, gait.y);
    float paces = stoop > 0.4 ? stride * 0.25 : stride * (1.0 - 0.25 * running);
    if (zone == 1) body.xz *= 1.0 + 0.07 * smoothstep(0.98, 0.88, body.y);
    if (zone == 1 || zone == 8) body.z *= 1.0 + smoothstep(1.0, 0.86, body.y) * paces * abs(sin(phase)) * 0.45;
    if (leg) {
      float forward = max(0.0, cos(phase) * rig.y);
      turnAt(body, objectNormal, 0.49, -(paces * 1.35 * forward + paces * 0.14) * (1.0 - smoothstep(0.42, 0.56, body.y)));
      turnAt(body, objectNormal, 0.93, sin(phase) * rig.y * paces);
    } else if (arm) {
      float elbow = (stoop > 0.0 ? 0.3 : stoop < -0.5 ? 0.4 : 0.16) + gait.y * 0.45 + running * (stoop < -1.0 ? 0.0 : 0.85);
      turnAt(body, objectNormal, 1.13, elbow * (1.0 - smoothstep(1.06, 1.2, body.y)));
      turnAt(body, objectNormal, 1.41, sin(phase) * gait.y * rig.y * 0.8 + abs(stoop));
      if (stoop < -1.0) body.x -= rig.y * 0.12 * smoothstep(1.4, 1.9, body.y); // hands apart overhead
    } else if (cloth) {
      // The cloth follows whichever leg is under it
      float down = clamp((0.93 - body.y) / 0.85, 0.0, 1.0);
      body.z -= sin(phase) * paces * 0.62 * down * clamp(body.x / 0.1, -1.0, 1.0);
      body.xz *= 1.0 + down * paces * 0.12;
    }
    // Shoulders turn against the hips
    if (!leg && !cloth) {
      float turn = sin(phase) * gait.y * 0.2 * (arm ? 1.0 : smoothstep(0.95, 1.35, position.y) * (1.0 - 0.8 * smoothstep(1.46, 1.56, position.y)));
      float c = cos(turn);
      float s = sin(turn);
      body.xz = vec2(body.x * c - body.z * s, body.x * s + body.z * c);
      objectNormal.xz = vec2(objectNormal.x * c - objectNormal.z * s, objectNormal.x * s + objectNormal.z * c);
      float bend = max(stoop, 0.0) * (1.0 + 0.05 * sin(phase)) + running * 0.17;
      turnAt(body, objectNormal, 0.93, -bend * (arm ? 1.0 : smoothstep(0.9, 1.06, position.y)));
    }
    // The hips sink as the legs part, which keeps the feet on the ground
    body.y -= 0.85 * (1.0 - cos(paces * abs(sin(phase))));
  `).replace('#include <begin_vertex>', 'vec3 transformed = body;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
    #include <common>
    varying vec4 vRest;
    varying vec4 vStyle;
    varying vec2 vDress;
    varying vec3 vShirt;
    varying vec3 vPants;
    varying vec3 vSkin;
    vec3 fabric(vec3 tone, vec3 p, float seed, bool uniformed) {
      float kind = fract(seed * 7.0);
      float across = atan(p.x, -p.z);
      if (!uniformed && kind > 0.42) {
        vec2 thread = kind < 0.68 ? vec2(across * 6.0, p.y * 17.0) : vec2(across * 9.0, 0.5);
        vec2 line = smoothstep(vec2(0.3), vec2(0.42), abs(fract(thread) - 0.5));
        tone *= 1.0 - 0.34 * (kind < 0.68 ? (line.x + line.y) * 0.6 : line.x);
      }
      // Creases, deeper round the waist and the elbows
      float fold = sin(p.y * 46.0 + sin(p.x * 24.0 + seed * 40.0) * 2.0 + p.z * 17.0) * sin(p.x * 31.0 - p.y * 19.0 + seed * 20.0);
      return tone * (0.95 + 0.11 * fold);
    }
  `).replace('#include <color_fragment>', `
    #include <color_fragment>
    int zone = int(vRest.w + 0.5);
    vec3 p = vRest.xyz;
    float seed = vStyle.w;
    bool woman = vStyle.x > 0.5 && vStyle.x < 1.5;
    bool bearded = vStyle.x > 1.5 && vStyle.x < 2.5;
    bool uniformed = vStyle.x > 2.5;
    bool wrapped = vDress.y > 0.5;
    bool tunic = vStyle.y > 0.5;
    // Fine lines are left out once they are thinner than a pixel
    float crisp = 1.0 - smoothstep(0.003, 0.009, fwidth(p.y) + fwidth(p.x));
    vec3 hair = mix(vec3(0.016, 0.012, 0.01), vec3(0.3, 0.29, 0.28), smoothstep(0.84, 0.92, seed) * (woman ? 0.4 : 1.0));
    vec3 tone = vSkin;
    if (zone == 0) {
      if (p.y > 1.545 && p.z < -0.03) {
        vec2 eye = vec2(abs(p.x) - 0.0315, p.y - 1.654);
        tone *= 1.0 + 0.1 * smoothstep(0.03, 0.0, length(vec2(abs(p.x) - 0.04, p.y - 1.62)));
        tone *= 1.0 - 0.3 * smoothstep(0.024, 0.008, length(eye * vec2(0.8, 1.2)));
        tone *= 1.0 - 0.28 * smoothstep(0.009, 0.0, abs(p.y - 1.607)) * step(abs(p.x), 0.018);
        float lips = length(vec2(p.x / 0.025, (p.y - 1.589) / 0.0085));
        tone = mix(tone, woman ? vec3(0.42, 0.09, 0.09) : tone * vec3(0.8, 0.55, 0.52), smoothstep(1.1, 0.8, lips));
        tone *= 1.0 - 0.5 * crisp * smoothstep(0.0022, 0.0008, abs(p.y - 1.589)) * step(abs(p.x), 0.023);
        if (!woman) {
          float stubble = smoothstep(1.62, 1.6, p.y) * smoothstep(1.0, 1.3, lips);
          float lip = smoothstep(0.0065, 0.003, abs(p.y - 1.602)) * smoothstep(0.034, 0.024, abs(p.x));
          tone = mix(tone, hair, bearded ? stubble * 0.92 : stubble * 0.16);
          if (seed > 0.45) tone = mix(tone, hair, lip * 0.85);
        }
        float brow = smoothstep(0.0048, 0.002, abs(eye.y - 0.019 + abs(eye.x) * 0.16)) * smoothstep(0.021, 0.015, abs(eye.x));
        tone = mix(tone, hair, brow * 0.85);
        float open = length(eye / vec2(0.0142, 0.0056));
        vec3 ball = mix(vec3(0.5, 0.46, 0.43), vec3(0.025, 0.014, 0.01), smoothstep(0.0072, 0.0058, length(eye)));
        tone = mix(tone, hair * 1.4, smoothstep(1.45, 1.05, open) * step(0.0, eye.y));
        tone = mix(tone, ball, smoothstep(1.05, 0.9, open));
      }
      if (p.y < 1.55) tone *= 0.74 + 0.26 * smoothstep(1.55, 1.5, p.y);
    } else if (zone == 1 || zone == 8) {
      tone = fabric(vShirt, p, seed, uniformed);
      bool front = p.z < 0.0;
      if (zone == 1 && !tunic && !wrapped && !woman && (uniformed || seed > 0.5)) {
        // Tucked in, with a belt
        if (p.y < 0.972) tone = abs(p.x) < 0.02 && front ? vec3(0.45, 0.42, 0.34) : vec3(0.025, 0.02, 0.018);
        if (p.y < 0.945) tone = vPants;
      }
      if (front && !woman && p.y > (tunic ? 1.2 : 0.98)) {
        tone *= 1.0 - 0.3 * crisp * smoothstep(0.0035, 0.001, abs(p.x - 0.013));
        float button = length(vec2(p.x, mod(p.y, 0.085) - 0.042));
        tone = mix(tone, vec3(0.75), crisp * smoothstep(0.0062, 0.0045, button));
        if (abs(p.x + 0.09) < 0.036 && !tunic) tone *= 1.0 - 0.3 * crisp * smoothstep(0.004, 0.0015, abs(p.y - 1.33)); // pocket
      }
      if (woman && zone == 8) {
        vec2 bloom = fract(vec2(atan(p.x, -p.z) * 4.0, p.y * 12.0)) - 0.5;
        tone = mix(tone, vec3(0.8, 0.68, 0.4), 0.6 * smoothstep(0.17, 0.1, length(bloom)));
        if (p.y < 0.53) tone = mix(vPants, vec3(0.75, 0.6, 0.3), 0.4);
      }
      if (p.y > 1.47) tone *= 0.82;
      if (front && !uniformed && abs(p.x) < (p.y - (woman ? 1.415 : 1.432)) * 0.62) tone = vSkin * 0.8; // open at the neck
    } else if (zone == 7) {
      float cuff = uniformed || tunic || (seed < 0.3 && !wrapped) ? 0.9 : woman ? 1.25 : 1.19;
      if (p.y > cuff) {
        tone = fabric(vShirt, p, seed, uniformed) * (1.0 - 0.25 * smoothstep(0.012, 0.004, p.y - cuff));
      } else {
        tone *= 1.0 - 0.3 * smoothstep(0.03, 0.0, cuff - p.y);
        if (p.y < 0.8) tone *= 1.0 - 0.35 * crisp * smoothstep(0.0022, 0.0008, abs(mod(p.z + 0.004, 0.017) - 0.0085));
      }
    } else if (zone == 2) {
      if (!wrapped) {
        tone = fabric(vPants, p, seed, true);
        if (uniformed && vDress.x > 0.5 && p.y < 0.27) tone = vec3(0.02, 0.018, 0.016);
        if (p.y < 0.1) tone *= 0.7;
      }
      tone *= 0.8 + 0.2 * smoothstep(0.02, 0.05, abs(p.x));
    } else if (zone == 3 || zone == 9) {
      tone = hair * (0.95 + 0.22 * sin(atan(p.x, p.z) * 46.0) * sin(p.y * 90.0));
    } else if (zone == 4) {
      tone = uniformed ? vec3(0.02, 0.018, 0.016) : wrapped || woman ? (p.y > 0.03 && p.z > -0.13 && abs(p.z + 0.09) > 0.02 ? vSkin : vec3(0.13, 0.06, 0.035)) : seed < 0.4 ? vec3(0.32, 0.31, 0.3) : vec3(0.05, 0.032, 0.022);
      if (p.y < 0.016) tone = vec3(0.09, 0.08, 0.07);
    } else if (zone == 5) {
      tone = vDress.x > 1.5 ? vec3(0.52, 0.38, 0.17) * (0.85 + 0.25 * sin(p.y * 500.0) * crisp) : vShirt * 0.8;
    } else if (zone == 6) {
      tone = vPants;
      float across = atan(p.x, -p.z);
      if (woman) {
        if (p.y < 0.19) tone = mix(vec3(0.72, 0.55, 0.22), vShirt, step(0.5, fract(across * 7.0)) * 0.5);
        float pleat = sin(across * 26.0) * smoothstep(0.9, 0.2, abs(across));
        tone *= 0.93 + 0.13 * pleat;
      } else {
        vec2 check = smoothstep(vec2(0.28), vec2(0.4), abs(fract(vec2(across * 5.0, p.y * 13.0)) - 0.5));
        tone = mix(tone, tone * 0.45 + 0.12, (check.x + check.y) * 0.4);
        tone *= 0.9 + 0.12 * sin(across * 19.0 + p.y * 6.0);
      }
    } else if (zone == 10) {
      tone = vPants * (0.92 + 0.12 * sin(p.y * 70.0 + p.x * 40.0));
    }
    // Under the arms and between the legs less light gets in
    if (zone == 1) tone *= 0.86 + 0.14 * smoothstep(0.17, 0.12, abs(p.x));
    diffuseColor.rgb *= tone;
  `);
};
material.customProgramCacheKey = () => 'people';

const POSE = 19;
const LOOK = 13;
/** Beyond this many metres from the player nobody can make out a face. */
const CLOSE = 32;
/** The same for the people of the character pack. */
const DETAILED = 55;

/** Everyone drawn at one level of detail. */
class Layer {
  readonly mesh: THREE.InstancedMesh;
  private readonly gait: THREE.InstancedBufferAttribute;
  private readonly stoop: THREE.InstancedBufferAttribute;
  private readonly dress: { buffer: THREE.InstancedBufferAttribute; from: number }[];
  /** Whose clothes are in each place of the drawn buffers, so they are only sent again when that changes. */
  private readonly drawn: Int32Array;
  private slot = 0;
  private dressed = false;

  constructor(capacity: number, geometry: THREE.BufferGeometry, paint: THREE.Material) {
    const attribute = (name: string, size: number) => {
      const buffer = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      geometry.setAttribute(name, buffer);
      return buffer;
    };
    this.drawn = new Int32Array(capacity).fill(-1);
    this.gait = attribute('gait', 4); // phase, stride, helmet, wrap
    this.stoop = attribute('stoop', 1); // forward bend at the hips, radians; negative only raises the arms that far
    this.dress = [
      { buffer: attribute('shirtColor', 3), from: 0 }, { buffer: attribute('pantsColor', 3), from: 3 }, { buffer: attribute('skinColor', 3), from: 6 },
      { buffer: attribute('style', 4), from: 9 }, // woman (1), bearded (2) or uniformed (3); tunic; scarf; a number of one's own
    ];
    this.mesh = new THREE.InstancedMesh(geometry, paint, capacity);
    this.mesh.frustumCulled = false; // instances are spread across the map
    this.mesh.count = 1; // an empty pose, so the shader is ready before the first person appears
  }

  begin(): void {
    this.slot = 0;
    this.dressed = false;
  }

  draw(id: number, poses: Float32Array, looks: Float32Array, worn: Uint8Array): void {
    const { slot } = this;
    const at = id * POSE;
    for (let k = 0; k < 16; k++) this.mesh.instanceMatrix.array[slot * 16 + k] = poses[at + k];
    this.gait.setXYZW(slot, poses[at + 16], poses[at + 17], worn[id * 2], worn[id * 2 + 1]);
    this.stoop.setX(slot, poses[at + 18]);
    if (this.drawn[slot] !== id) {
      this.drawn[slot] = id;
      this.dressed = true;
      for (const { buffer, from } of this.dress) {
        for (let k = 0; k < buffer.itemSize; k++) buffer.array[slot * buffer.itemSize + k] = looks[id * LOOK + from + k];
      }
    }
    this.slot++;
  }

  end(): void {
    this.mesh.count = this.slot;
    if (!this.slot) return;
    this.mesh.instanceMatrix.needsUpdate = this.gait.needsUpdate = this.stoop.needsUpdate = true;
    if (this.dressed) for (const { buffer } of this.dress) buffer.needsUpdate = true;
  }
}

/** Draws a whole crowd in two calls, near and far; walking is animated on the GPU. People face -Z at yaw 0. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private readonly near: Layer;
  private readonly far: Layer;
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private count = 0;
  /** Everyone by id. The drawn buffers hold a packed copy of those worth drawing. */
  private readonly poses: Float32Array;
  private readonly looks: Float32Array;
  private readonly worn: Uint8Array;
  /** Those from the character pack: which body each has, and the layer that draws it. */
  private readonly bodies: (BodyName | undefined)[] = [];
  private readonly modelled = new Map<BodyName, Layer>();

  constructor(private readonly capacity: number) {
    this.poses = new Float32Array(capacity * POSE);
    this.looks = new Float32Array(capacity * LOOK);
    this.worn = new Uint8Array(capacity * 2);
    this.near = new Layer(capacity, personGeometry(true), material);
    this.far = new Layer(capacity, personGeometry(false), material);
    this.mesh = this.near.mesh;
    this.mesh.name = 'Crowd';
    this.mesh.add(this.far.mesh);
  }

  add(look: PersonLook): number {
    if (this.count >= this.capacity) throw new Error('Crowd is full');
    const id = this.count++;
    const color = new THREE.Color();
    const at = id * LOOK;
    color.set(look.shirt).toArray(this.looks, at);
    color.set(look.pants).toArray(this.looks, at + 3);
    color.set(look.skin).toArray(this.looks, at + 6);
    this.looks[at + 9] = look.woman ? 1 : look.beard ? 2 : look.uniform ? 3 : 0;
    this.looks[at + 10] = look.tunic ? 1 : 0;
    this.looks[at + 11] = look.scarf ? 1 : 0;
    this.looks[at + 12] = (id * 0.618 + 0.31) % 1;
    this.worn[id * 2] = look.hat ? 2 : look.helmet ? 1 : 0;
    this.worn[id * 2 + 1] = look.wrap ? 1 : 0;
    this.bodies.push(look.body);
    this.hide(id);
    return id;
  }

  /** Draws everyone with this body; null while the character pack is not there. */
  private layerOf(body: BodyName): Layer | null {
    let layer = this.modelled.get(body);
    if (layer) return layer;
    const shape = bodyShape(body);
    if (!shape) return null;
    // The body itself is shared, only what differs per person is not
    const own = new THREE.BufferGeometry();
    own.setIndex(shape.index);
    for (const [name, attribute] of Object.entries(shape.attributes)) own.setAttribute(name, attribute);
    layer = new Layer(this.bodies.filter((other) => other === body).length, own, peopleMaterial);
    layer.mesh.name = `Crowd ${body}`;
    this.mesh.add(layer.mesh);
    this.modelled.set(body, layer);
    return layer;
  }

  /** `pitch` tips the whole figure forward about its feet: a quarter turn lies face down. */
  place(id: number, x: number, y: number, z: number, yaw: number, phase: number, stride: number, height = 1, stoop = 0, pitch = 0): void {
    this.position.set(x, y, z);
    this.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    if (pitch) this.quaternion.multiply(lying.setFromAxisAngle(sideways, -pitch));
    this.scale.set(1, height, 1);
    const at = id * POSE;
    this.matrix.compose(this.position, this.quaternion, this.scale).toArray(this.poses, at);
    this.poses[at + 16] = phase % (Math.PI * 2);
    this.poses[at + 17] = stride;
    this.poses[at + 18] = stoop;
  }

  hide(id: number): void {
    this.poses[id * POSE + 15] = 0; // no pose until placed again
  }

  /** Call once everyone has been placed. A person further than this from (x, z) is under three pixels tall. */
  commit(x: number, z: number, reach = 420): void {
    const { poses, near, far } = this;
    near.begin();
    far.begin();
    for (const body of new Set(this.bodies)) if (body) this.layerOf(body)?.begin();
    for (let id = 0; id < this.count; id++) {
      const at = id * POSE;
      if (poses[at + 15] === 0) continue;
      const px = poses[at + 12];
      const pz = poses[at + 14];
      const range = (px - x) ** 2 + (pz - z) ** 2;
      if (range > reach * reach || !inView(px, poses[at + 13], pz)) continue;
      const body = this.bodies[id];
      const modelled = body && range < DETAILED * DETAILED ? this.modelled.get(body) : undefined;
      (modelled ?? (range < CLOSE * CLOSE ? near : far)).draw(id, poses, this.looks, this.worn);
    }
    near.end();
    far.end();
    for (const layer of this.modelled.values()) layer.end();
  }
}

const SKINS = [0x8a5a3c, 0xa06a45, 0x75482f, 0xb27b54, 0x94603f];
const SHIRTS = [0xd9dde0, 0x5f7f9b, 0x7a2f33, 0xb8ab8c, 0x44566e, 0x5c6e4a, 0xc9b9a6, 0x37474f, 0x9a5b3c];
const TROUSERS = [0x23272f, 0x34435a, 0x4d4236, 0x1c1d20, 0x5d5a50];
/** Dark, since a bright one drawn over the head looks like dyed hair. */
const ORNAS = [0x15151a, 0x35101a, 0x131c36, 0x0f2a20];
const BRIGHT = [0xa5324a, 0x2f7f73, 0xc9772f, 0x7b4a92, 0x37589a, 0xb23a6b, 0x3f7f4f, 0xd0a53a];

/** What the people of the town wear, one after another. */
export function townsperson(i: number): PersonLook {
  const skin = SKINS[(i * 3) % SKINS.length];
  const [bright, other] = [BRIGHT[(i * 5) % BRIGHT.length], BRIGHT[(i * 5 + 3) % BRIGHT.length]];
  const man = { shirt: SHIRTS[(i * 4) % SHIRTS.length], pants: TROUSERS[(i * 2) % TROUSERS.length], skin };
  const cap = i % 16 === 4;
  switch (i % 8) {
    case 1: return { ...man, pants: other, wrap: true, body: (['blazer', 'hoodie', 'jacket'] as const)[(i >> 3) % 3] };
    case 2: return { shirt: bright, pants: ORNAS[(i >> 3) % ORNAS.length], skin, woman: true, tunic: true, scarf: true, body: 'orna' };
    case 4: return { shirt: [0xe9e7df, 0xbfd0d6, 0xd8cfb4][i % 3], pants: 0xe4e2da, skin, tunic: true, beard: true, helmet: cap, body: cap ? 'cap' : 'vest' };
    case 5: return { shirt: other, pants: bright, skin, woman: true, wrap: true, body: 'saree' };
    case 7: return { shirt: other, pants: 0x1d2026, skin, woman: true, tunic: true, scarf: i % 16 === 7, body: i % 16 === 7 ? 'orna' : 'kameez' };
    default: return { ...man, body: (['hoodie', 'vest', 'jacket', 'cap', 'blazer'] as const)[(i * 3) % 5] };
  }
}

/** District police as the dress rules of June 2026 have it: deep blue shirt, khaki trousers. */
export function policeOfficer(i: number): PersonLook {
  const woman = i % 3 === 1;
  return { shirt: 0x141d36, pants: 0x9c8455, skin: SKINS[(i * 2) % SKINS.length], uniform: true, helmet: !woman, body: woman ? 'policewoman' : 'officer' };
}
