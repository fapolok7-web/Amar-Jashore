import { MUSEUM, museumSpot } from '../world/airportRoad';
import * as THREE from 'three';
import type { GeoProjection, Point2D } from '../world/projection';
import type { OsmInfrastructure, OsmRoad } from '../world/osmLoader';
import { restrictInstances, StreetInstances } from '../world/instances';
import type { ObstacleIndex } from '../world/obstacles';
import { Crowd } from './people';

interface StationPassenger {
  id: number;
  baseX: number;
  baseZ: number;
  phase: number;
  speed: number;
}

interface SoldierUnit {
  id: number;
  originX: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  patrolDist: number;
  phase: number;
  speed: number;
}

interface HelicopterUnit {
  root: THREE.Group;
  mainRotor: THREE.Object3D;
  tailRotor: THREE.Object3D;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  alt: number;
  speed: number;
  phase: number;
}

interface CannonUnit {
  flash: THREE.Mesh;
  smoke: THREE.Mesh;
  phase: number;
}

function makeBannerTexture(titleEn: string, titleBn: string, bgHex: string, borderHex = '#facc15'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 640, 160);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 624, 144);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(titleEn, 320, 68);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 30px "Nirmala UI", "Noto Sans Bengali", sans-serif';
  ctx.fillText(titleBn, 320, 122);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Places two single-sided (FrontSide) sign faces back-to-back so text is never mirrored from either side. */
function addDoubleFacedSign(
  group: THREE.Group,
  cx: number,
  cy: number,
  cz: number,
  yaw: number,
  w: number,
  h: number,
  titleEn: string,
  titleBn: string,
  bgHex: string,
): void {
  const mat = new THREE.MeshStandardMaterial({
    map: makeBannerTexture(titleEn, titleBn, bgHex),
    side: THREE.FrontSide,
    roughness: 0.48,
  });
  const geo = new THREE.PlaneGeometry(w, h);
  for (const face of [-1, 1] as const) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx + Math.sin(yaw) * 0.12 * face, cy, cz + Math.cos(yaw) * 0.12 * face);
    mesh.rotation.y = yaw + (face < 0 ? Math.PI : 0);
    group.add(mesh);
  }
}

function buildTrainCar(isLoco: boolean): THREE.Group {
  const g = new THREE.Group();
  const greenBody = new THREE.MeshStandardMaterial({ color: 0x185c37, roughness: 0.45, metalness: 0.15 });
  const redNose = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });
  const yellowStripe = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0xfef08a, emissiveIntensity: 0.35, roughness: 0.2 });
  const darkBogie = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8 });

  const len = isLoco ? 13.5 : 15.5;
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.9, len), isLoco ? redNose : greenBody);
  body.position.y = 2.05;
  body.castShadow = true;

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.06, 0.35, len + 0.02), yellowStripe);
  stripe.position.y = 1.65;

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.32, len - 0.3), roofMat);
  roof.position.y = 3.62;

  const bogie1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 3.2), darkBogie);
  bogie1.position.set(0, 0.45, len * 0.3);
  const bogie2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 3.2), darkBogie);
  bogie2.position.set(0, 0.45, -len * 0.3);

  g.add(body, stripe, roof, bogie1, bogie2);

  if (isLoco) {
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.9, 0.2), glassMat);
    cabGlass.position.set(0, 2.85, len * 0.5 + 0.02);
    const headLight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.2, 10).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
    );
    headLight.position.set(0, 1.85, len * 0.5 + 0.06);
    g.add(cabGlass, headLight);
  } else {
    for (let z = -5.4; z <= 5.4; z += 2.15) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.82, 1.25), glassMat);
      win.position.set(0, 2.45, z);
      g.add(win);
    }
  }
  return g;
}

function buildAirliner(accentHex = 0xdc2626): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.2 });
  const accent = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4 });
  const green = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.35, 24, 12).rotateX(Math.PI / 2), white);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4.2, 12).rotateX(Math.PI / 2), white);
  nose.position.z = 14.1;
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.8, 3.8), green);
  tailFin.position.set(0, 2.6, -10.5);
  const tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.6, 2.6), accent);
  tailStripe.position.set(0, 3.2, -10.7);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 3.8), white);
  wings.position.set(0, -0.3, 1.2);
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.25, 2.0), white);
  hStab.position.set(0, 0.4, -10.8);
  const engL = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 2.8, 10).rotateX(Math.PI / 2), dark);
  engL.position.set(-4.8, -1.0, 2.2);
  const engR = engL.clone();
  engR.position.x = 4.8;

  g.add(fuselage, nose, tailFin, tailStripe, wings, hStab, engL, engR);
  return g;
}

function buildFighterJet(withBurner = true): THREE.Group {
  const g = new THREE.Group();
  const camo = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.38, metalness: 0.45 });
  const canopy = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.8 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 11.5, 8).rotateX(Math.PI / 2), camo);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.4, 8).rotateX(Math.PI / 2), camo);
  nose.position.z = 7.45;
  const cock = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 2.6), canopy);
  cock.position.set(0, 0.68, 2.4);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.18, 3.6), camo);
  wings.position.set(0, 0, -1.0);
  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 2.0), camo);
  finL.position.set(-0.9, 1.1, -4.6);
  finL.rotation.z = 0.28;
  const finR = finL.clone();
  finR.position.x = 0.9;
  finR.rotation.z = -0.28;
  g.add(body, nose, cock, wings, finL, finR);

  if (withBurner) {
    const flame = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const burner = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.2, 8).rotateX(-Math.PI / 2), flame);
    burner.position.set(0, 0, -6.8);
    g.add(burner);
  }

  return g;
}

function buildHelicopter(): { root: THREE.Group; mainRotor: THREE.Object3D; tailRotor: THREE.Object3D } {
  const root = new THREE.Group();
  const olive = new THREE.MeshStandardMaterial({ color: 0x3b4d2b, roughness: 0.5, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.18, metalness: 0.7 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 });

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.1, 5.2), olive);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.15, 2.2), glass);
  canopy.position.set(0, 0.35, 2.0);
  const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 5.8), olive);
  tailBoom.position.set(0, 0.35, -5.2);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.6, 0.9), olive);
  tailFin.position.set(0, 1.0, -7.8);
  const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 4.4), rotorMat);
  skidL.position.set(-1.15, -1.35, 0.4);
  const skidR = skidL.clone();
  skidR.position.x = 1.15;

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.35, 0);
  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.08, 0.36), rotorMat);
  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 10.5), rotorMat);
  mainRotor.add(bladeA, bladeB);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.3, 1.3, -7.8);
  tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.2), rotorMat));

  root.add(cabin, canopy, tailBoom, tailFin, skidL, skidR, mainRotor, tailRotor);
  return { root, mainRotor, tailRotor };
}

const SKIN_TONES = [0x8a5a3c, 0xa06a45, 0x75482f, 0xb27b54];

export class LivingWorldManager {
  readonly group = new THREE.Group();
  private readonly crowd = new Crowd(110);
  private readonly landmarks: { object: THREE.Object3D; range: number }[] = [];
  private readonly trainCars: THREE.Group[] = [];
  private readonly railPath: Point2D[] = [];
  private readonly railCumDist: number[] = [];
  private railTotalLen = 0;
  private readonly parts: THREE.Group;
  private partsX = Infinity;
  private partsZ = Infinity;

  private readonly stationPassengers: StationPassenger[] = [];
  private readonly stationCenter: Point2D;

  private readonly airliners: THREE.Group[] = [];
  /** The player's own jet has the runway: airliners stay in the circuit. */
  runwayTaken = false;
  private readonly runwayStart: Point2D;
  private readonly runwayEnd: Point2D;
  private readonly fighterJets: THREE.Group[] = [];
  private readonly helicopters: HelicopterUnit[] = [];
  private readonly cannons: CannonUnit[] = [];
  private readonly baseCenter: Point2D;

  private readonly soldiers: SoldierUnit[] = [];

  constructor(
    infrastructure: OsmInfrastructure[],
    roads: OsmRoad[],
    projection: GeoProjection,
    obstacles?: ObstacleIndex,
  ) {
    this.group.name = 'Living World (Train, Airport, Air Force & Cantonment)';
    const parts = new StreetInstances(obstacles, /gate pillar|museum hall|pedestal|sandbags|carriage|booth|berm|station platform/);
    const cube = new THREE.BoxGeometry(1, 1, 1);

    // 1. Jashore Junction Railway Station (-655.3, 1738.7) — Platform, Crowd & Animated Train
    this.stationCenter = { x: -655.3, z: 1738.7 };
    const railPts: Point2D[] = [
      { x: -1114.5, z: 1517.4 },
      { x: -936.5, z: 1614.1 },
      { x: -804.3, z: 1688.7 },
      { x: -655.3, z: 1738.7 },
      { x: -372.0, z: 1920.5 },
    ];
    this.railPath = railPts;
    let acc = 0;
    this.railCumDist.push(0);
    for (let i = 1; i < railPts.length; i++) {
      acc += Math.hypot(railPts[i].x - railPts[i - 1].x, railPts[i].z - railPts[i - 1].z);
      this.railCumDist.push(acc);
    }
    this.railTotalLen = acc;

    const stYaw = Math.atan2(-372.0 - -804.3, 1920.5 - 1688.7);
    const platMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.88 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.55 });
    // Between the station's arcade and the rails
    const px = -654.2;
    const pz = 1764.4;
    parts.add('station platform', cube, platMat, px, 0.35, pz, 4.4, 0.7, 96, stYaw);
    parts.add('station canopy', cube, canopyMat, px, 4.1, pz, 4.4, 0.18, 84, stYaw);

    addDoubleFacedSign(
      this.group,
      px,
      5.4,
      pz,
      stYaw + Math.PI / 2,
      11,
      2.2,
      'JASHORE RAILWAY STATION',
      'যশোর রেলওয়ে স্টেশন',
      '#134e4a',
    );

    for (let c = 0; c < 5; c++) {
      const car = buildTrainCar(c === 0);
      this.trainCars.push(car);
      this.group.add(car);
    }

    const shirtPalette = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xec4899, 0x8b5cf6, 0xe2e8f0, 0x06b6d4];
    const dirX = Math.sin(stYaw);
    const dirZ = Math.cos(stYaw);
    for (let i = 0; i < 32; i++) {
      const along = ((i / 31) - 0.5) * 44;
      const across = ((i % 3) - 1) * 1.4;
      const bx = px + dirX * along + Math.cos(stYaw) * across;
      const bz = pz + dirZ * along - Math.sin(stYaw) * across;
      const id = this.crowd.add({
        shirt: shirtPalette[i % shirtPalette.length], pants: i % 4 === 1 ? shirtPalette[(i + 3) % shirtPalette.length] : 0x263140,
        skin: SKIN_TONES[i % SKIN_TONES.length], wrap: i % 4 === 1,
      });
      this.stationPassengers.push({
        id,
        baseX: bx,
        baseZ: bz,
        phase: i * 0.9,
        speed: 0.9 + (i % 5) * 0.25,
      });
    }

    // 2. Airport & BAF Base Matiur Rahman (Parked + Takeoff/Landing Planes, Fighter Jets, BAF Gate & BAF Museum)
    const runway = infrastructure.find((i) => i.kind === 'runway');
    if (runway && runway.coords.length >= 2) {
      this.runwayStart = projection.project(runway.coords[0][0], runway.coords[0][1]);
      const last = runway.coords[runway.coords.length - 1];
      this.runwayEnd = projection.project(last[0], last[1]);
    } else {
      this.runwayStart = { x: -6005.4, z: -2643.2 };
      this.runwayEnd = { x: -5083.8, z: -421.4 };
    }
    this.baseCenter = {
      x: (this.runwayStart.x + this.runwayEnd.x) * 0.5,
      z: (this.runwayStart.z + this.runwayEnd.z) * 0.5,
    };
    const runwayYaw = Math.atan2(this.runwayEnd.x - this.runwayStart.x, this.runwayEnd.z - this.runwayStart.z);

    // 3 parked aircraft visibly stationed on the airport apron/runway edge
    const parkedSpots = [
      { x: -5300, z: -520, yaw: runwayYaw + 0.5, color: 0xdc2626 },
      { x: -5340, z: -565, yaw: runwayYaw + 0.5, color: 0x2563eb },
      { x: -5380, z: -610, yaw: runwayYaw + 0.5, color: 0x059669 },
    ];
    for (const ps of parkedSpots) {
      const parked = buildAirliner(ps.color);
      parked.position.set(ps.x, 2.2, ps.z);
      parked.rotation.y = ps.yaw;
      this.group.add(parked);
    }

    // 2 staggered active airliners taking off & landing on the runway
    for (let a = 0; a < 2; a++) {
      const plane = buildAirliner(a === 0 ? 0xdc2626 : 0x0284c7);
      this.airliners.push(plane);
      this.group.add(plane);
    }

    // 3 Bangladesh Air Force Fighter Jets in V-formation
    for (let j = 0; j < 3; j++) {
      const jet = buildFighterJet(true);
      this.fighterJets.push(jet);
      this.group.add(jet);
    }

    // BAF Base Matiur Rahman Main Gate on airport approach road (-4950, -745)
    const bafGateYaw = Math.atan2(-5057.4 - -4913.3, -837.4 - -714.8);
    const bafPillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
    const bafBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45 });
    const bafGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.35 });
    for (const side of [-1, 1] as const) {
      const pxG = -4950 + Math.cos(bafGateYaw) * 5.6 * side;
      const pzG = -745 - Math.sin(bafGateYaw) * 5.6 * side;
      parts.add('BAF gate pillar', cube, bafPillarMat, pxG, 2.6, pzG, 0.9, 5.2, 0.9, bafGateYaw);
    }
    parts.add('BAF gate arch', cube, bafBlueMat, -4950, 5.1, -745, 12.6, 1.35, 0.75, bafGateYaw);
    parts.add('BAF gate trim', cube, bafGoldMat, -4950, 5.85, -745, 12.9, 0.2, 0.85, bafGateYaw);
    addDoubleFacedSign(
      this.group,
      -4950,
      5.1,
      -745,
      bafGateYaw,
      11.2,
      1.15,
      'BAF BASE MATIUR RAHMAN',
      'বিএএফ ঘাঁটি বীরশ্রেষ্ঠ মতিউর রহমান',
      '#172554',
    );

    // BAF Museum, west of the terminal: its hall and two aircraft on show behind the gate
    const [hall, jetStand, heliStand] = [museumSpot(0, 46), museumSpot(22, 24), museumSpot(-22, 24)];
    const musMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
    const musRoofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const pedMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    parts.add('BAF museum hall', cube, musMat, hall.x, 3.2, hall.z, 24, 6.4, 14, MUSEUM.yaw);
    parts.add('BAF museum roof', cube, musRoofMat, hall.x, 6.7, hall.z, 26, 0.6, 15.5, MUSEUM.yaw);
    parts.add('museum jet pedestal', cube, pedMat, jetStand.x, 0.9, jetStand.z, 4.5, 1.8, 6.5, MUSEUM.yaw);
    parts.add('museum heli pedestal', cube, pedMat, heliStand.x, 0.9, heliStand.z, 4.5, 1.8, 6.5, MUSEUM.yaw);

    const displayJet = buildFighterJet(false);
    displayJet.position.set(jetStand.x, 2.7, jetStand.z);
    displayJet.rotation.set(-0.18, MUSEUM.yaw + 0.5, 0);
    this.group.add(displayJet);

    const displayHeli = buildHelicopter();
    displayHeli.root.position.set(heliStand.x, 3.2, heliStand.z);
    displayHeli.root.rotation.y = MUSEUM.yaw - 0.6;
    this.group.add(displayHeli.root);

    const hallSign = museumSpot(0, 38.6);
    addDoubleFacedSign(this.group, hallSign.x, 5.2, hallSign.z, MUSEUM.yaw, 12.5, 1.8, 'BAF MUSEUM', 'বাংলাদেশ বিমানবাহিনী জাদুঘর', '#1e3a8a');

    // Air Force personnel marching on apron
    for (let a = 0; a < 10; a++) {
      const row = Math.floor(a / 5);
      const col = a % 5;
      const ax = -5315 + col * 3.0;
      const az = -530 + row * 3.2;
      const id = this.crowd.add({ shirt: 0x3b5978, pants: 0x1e3a5f, skin: SKIN_TONES[this.soldiers.length % SKIN_TONES.length], helmet: true });
      this.soldiers.push({
        id,
        originX: ax,
        originZ: az,
        dirX: 0,
        dirZ: -1,
        patrolDist: 16,
        phase: 0,
        speed: 1.5,
      });
    }

    // 3. Cantonment Firing Range & 3 Artillery Cannons (-3820, -620)
    const frX = -3820;
    const frZ = -620;
    const sandbagMat = new THREE.MeshStandardMaterial({ color: 0xb6a47b, roughness: 0.95 });
    const cannonMat = new THREE.MeshStandardMaterial({ color: 0x3b4d2b, roughness: 0.55, metalness: 0.35 });
    const targetMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    const bullseyeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });

    // Earthen backstop berm & target boards
    parts.add('firing berm', cube, sandbagMat, frX - 28, 2.2, frZ - 26, 36, 4.4, 4.5, 0.65);
    for (let t = -2; t <= 2; t++) {
      const tx = frX - 22 + t * 5.2;
      const tz = frZ - 20 - t * 3.0;
      parts.add('target board', cube, targetMat, tx, 1.5, tz, 1.8, 2.2, 0.25, 0.65);
      parts.add('target bullseye', cube, bullseyeMat, tx, 1.5, tz + 0.14, 0.85, 0.85, 0.08, 0.65);
    }

    // 3 Artillery Cannons firing periodically
    for (let c = 0; c < 3; c++) {
      const cx = frX + (c - 1) * 7.5;
      const cz = frZ + (c - 1) * 3.5;
      parts.add('cannon sandbags', cube, sandbagMat, cx, 0.6, cz, 4.8, 1.2, 4.8, 0.65);
      parts.add('cannon carriage', cube, cannonMat, cx, 1.0, cz, 1.5, 1.1, 2.4, 0.65);
      parts.add('cannon barrel', cube, cannonMat, cx - 1.6, 1.65, cz - 1.4, 0.42, 0.42, 4.6, 0.65, undefined, -0.22);

      const flash = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.9 }),
      );
      flash.position.set(cx - 3.6, 2.15, cz - 3.1);
      this.group.add(flash);

      const smoke = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.3, 1),
        new THREE.MeshStandardMaterial({ color: 0xd1d5db, transparent: true, opacity: 0.6, roughness: 1 }),
      );
      smoke.position.set(cx - 4.2, 2.6, cz - 3.6);
      this.group.add(smoke);

      this.cannons.push({ flash, smoke, phase: c * 1.4 });
    }

    addDoubleFacedSign(
      this.group,
      frX + 12,
      3.8,
      frZ + 10,
      0.65,
      10,
      1.6,
      'ARMY ARTILLERY & FIRING RANGE',
      'সেনানিবাস আর্টিলারি ও ফায়ারিং রেঞ্জ',
      '#283618',
    );

    // 2 Military Helicopters patrolling Cantonment corridor & BAF Base
    for (let h = 0; h < 2; h++) {
      const heli = buildHelicopter();
      this.group.add(heli.root);
      this.helicopters.push({
        root: heli.root,
        mainRotor: heli.mainRotor,
        tailRotor: heli.tailRotor,
        centerX: h === 0 ? -3900 : -4900,
        centerZ: h === 0 ? -580 : -700,
        radiusX: h === 0 ? 480 : 420,
        radiusZ: h === 0 ? 220 : 260,
        alt: h === 0 ? 44 : 58,
        speed: h === 0 ? 0.28 : 0.22,
        phase: h * Math.PI,
      });
    }

    // 4. Jashore Cantonment Checkposts (Non-mirrored signs!) & Mass Army Drills
    const checkpostLocations: Array<{ x: number; z: number; yaw: number }> = [
      { x: -2730, z: -222, yaw: 0 },
      { x: -3125, z: -2070, yaw: 0.65 },
      { x: -3355, z: -2920, yaw: 0.25 },
      { x: -2680, z: -135, yaw: 1.4 },
    ];
    const boothMat = new THREE.MeshStandardMaterial({ color: 0x3f4f36, roughness: 0.8 });
    const barrierRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const barrierWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

    for (const cp of checkpostLocations) {
      let bestX = cp.x;
      let bestZ = cp.z;
      let bestYaw = cp.yaw;
      let bestD = 120;
      for (const r of roads) {
        if (r.coords.length < 2) continue;
        const p0 = projection.project(r.coords[0][0], r.coords[0][1]);
        const d = Math.hypot(p0.x - cp.x, p0.z - cp.z);
        if (d < bestD) {
          bestD = d;
          const p1 = projection.project(r.coords[1][0], r.coords[1][1]);
          bestX = p0.x;
          bestZ = p0.z;
          bestYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        }
      }

      const sideX = Math.cos(bestYaw) * 5.2;
      const sideZ = -Math.sin(bestYaw) * 5.2;
      parts.add('checkpost booth', cube, boothMat, bestX + sideX, 1.35, bestZ + sideZ, 2.2, 2.7, 2.2, bestYaw);
      parts.add('checkpost sandbags', cube, sandbagMat, bestX - sideX, 0.55, bestZ - sideZ, 2.8, 1.1, 1.4, bestYaw);
      parts.add('barrier arm red', cube, barrierRed, bestX + sideX * 0.55, 2.35, bestZ + sideZ * 0.55, 4.4, 0.16, 0.16, bestYaw + Math.PI / 2, undefined, 0.45);
      parts.add('barrier arm white', cube, barrierWhite, bestX + sideX * 0.25, 2.95, bestZ + sideZ * 0.25, 2.2, 0.17, 0.17, bestYaw + Math.PI / 2, undefined, 0.45);

      addDoubleFacedSign(
        this.group,
        bestX + sideX,
        3.45,
        bestZ + sideZ,
        bestYaw,
        5.8,
        1.45,
        'JASHORE CANTONMENT',
        'যশোর সেনানিবাস · চেকপোস্ট',
        '#283618',
      );

      for (const sSide of [-1, 1]) {
        const sx = bestX + sideX * 0.85 * sSide;
        const sz = bestZ + sideZ * 0.85 * sSide;
        const id = this.crowd.add({ shirt: 0x4b5d34, pants: 0x364526, skin: SKIN_TONES[this.soldiers.length % SKIN_TONES.length], helmet: true });
        this.soldiers.push({
          id,
          originX: sx,
          originZ: sz,
          dirX: Math.sin(bestYaw),
          dirZ: Math.cos(bestYaw),
          patrolDist: 3.5,
          phase: sSide,
          speed: 0.9,
        });
      }
    }

    // 4 Synchronized Army Parade / Drill Platoons (48 soldiers marching across Cantonment corridor!)
    const squadCenters = [
      { x: -2880, z: -310, yaw: 0.45 },
      { x: -3360, z: -2920, yaw: 0.3 },
      { x: -3800, z: -590, yaw: 0.65 },
      { x: -4420, z: -580, yaw: 0.5 },
    ];
    for (const sq of squadCenters) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          const sx = sq.x + (c - 1.5) * 1.8;
          const sz = sq.z + (r - 1) * 1.8;
          const id = this.crowd.add({ shirt: 0x4b5d34, pants: 0x364526, skin: SKIN_TONES[this.soldiers.length % SKIN_TONES.length], helmet: true });
          this.soldiers.push({
            id,
            originX: sx,
            originZ: sz,
            dirX: Math.sin(sq.yaw),
            dirZ: Math.cos(sq.yaw),
            patrolDist: 20,
            phase: 0,
            speed: 1.65,
          });
        }
      }
    }

    const built = parts.build('Station, Airport, Museum & Cantonment Structures');
    this.group.add(built, this.crowd.mesh);
    // Everything else is skipped beyond the distance where it would be a speck in the haze
    for (const object of this.group.children) {
      if (object === built || object === this.crowd.mesh || this.cannons.some((c) => c.flash === object || c.smoke === object)) continue;
      const aircraft = this.airliners.includes(object as THREE.Group) || this.fighterJets.includes(object as THREE.Group) ||
        this.helicopters.some((h) => h.root === object);
      this.landmarks.push({ object, range: aircraft ? 1700 : 700 });
    }
    this.parts = built;
  }

  private sampleRailAt(dist: number): { x: number; z: number; yaw: number } {
    const clamped = THREE.MathUtils.clamp(dist, 0, this.railTotalLen);
    for (let i = 1; i < this.railCumDist.length; i++) {
      if (clamped <= this.railCumDist[i] || i === this.railCumDist.length - 1) {
        const d0 = this.railCumDist[i - 1];
        const d1 = this.railCumDist[i];
        const t = d1 > d0 ? (clamped - d0) / (d1 - d0) : 0;
        const a = this.railPath[i - 1];
        const b = this.railPath[i];
        return {
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          yaw: Math.atan2(b.x - a.x, b.z - a.z),
        };
      }
    }
    return { x: this.stationCenter.x, z: this.stationCenter.z, yaw: 0 };
  }

  update(totalTime: number, playerX: number, playerZ: number): void {
    // 1. Train along rail corridor
    const cycle = totalTime % 46;
    const stationDist = this.railTotalLen * 0.52;
    let headDist = stationDist;
    let trainStopped = false;
    let dir = 1;

    if (cycle < 15) {
      const p = cycle / 15;
      headDist = (1 - Math.pow(1 - p, 2)) * stationDist;
    } else if (cycle < 23) {
      headDist = stationDist;
      trainStopped = true;
    } else if (cycle < 38) {
      const p = (cycle - 23) / 15;
      headDist = stationDist + p * p * (this.railTotalLen - stationDist);
    } else {
      const p = (cycle - 38) / 8;
      headDist = this.railTotalLen * (1 - p);
      dir = -1;
    }

    for (let c = 0; c < this.trainCars.length; c++) {
      const carDist = headDist - dir * (c * 16.5);
      const pose = this.sampleRailAt(carDist);
      const car = this.trainCars[c];
      car.position.set(pose.x, 0.05, pose.z);
      car.rotation.y = pose.yaw + (dir < 0 ? Math.PI : 0);
    }

    if (Math.hypot(playerX - this.stationCenter.x, playerZ - this.stationCenter.z) < 600) {
      for (let i = 0; i < this.stationPassengers.length; i++) {
        const p = this.stationPassengers[i];
        const walk = trainStopped
          ? Math.sin(totalTime * 1.4 + p.phase) * 1.8
          : Math.sin(totalTime * 0.7 + p.phase) * 0.9;
        const pace = trainStopped ? 1.4 : 0.7;
        const facing = Math.cos(totalTime * pace + p.phase) >= 0 ? -Math.PI / 2 : Math.PI / 2;
        this.crowd.place(p.id, p.baseX + walk, 0.7, p.baseZ, facing, totalTime * (trainStopped ? 8 : 4.5) + p.phase, trainStopped ? 0.42 : 0.24);
      }
    }

    // 2. 2 Staggered Airliners (Takeoff -> Circuit -> Landing on real Jashore Runway)
    const rdx = this.runwayEnd.x - this.runwayStart.x;
    const rdz = this.runwayEnd.z - this.runwayStart.z;
    const runwayYaw = Math.atan2(rdx, rdz);
    for (let a = 0; a < this.airliners.length; a++) {
      const plane = this.airliners[a];
      const flightCycle = ((totalTime + a * 18) % 36) / 36;
      plane.visible = !this.runwayTaken || (flightCycle >= 0.35 && flightCycle < 0.75);
      if (flightCycle < 0.35) {
        const t = flightCycle / 0.35;
        const alt = t < 0.45 ? 2.2 : 2.2 + Math.pow((t - 0.45) / 0.55, 1.6) * 135;
        const pitch = t < 0.45 ? 0 : -0.22;
        plane.position.set(
          this.runwayStart.x + rdx * t * 1.15,
          alt,
          this.runwayStart.z + rdz * t * 1.15,
        );
        plane.rotation.set(pitch, runwayYaw, 0);
      } else if (flightCycle < 0.75) {
        const t = (flightCycle - 0.35) / 0.40;
        const angle = runwayYaw + t * Math.PI * 2;
        const radius = 950;
        plane.position.set(
          this.baseCenter.x + Math.cos(angle) * radius,
          140 + Math.sin(t * Math.PI) * 35,
          this.baseCenter.z + Math.sin(angle) * radius,
        );
        plane.rotation.set(0, -angle, 0.25);
      } else {
        const t = (flightCycle - 0.75) / 0.25;
        const alt = Math.max(2.2, (1 - t) * 120);
        plane.position.set(
          this.runwayStart.x + rdx * t * 0.85,
          alt,
          this.runwayStart.z + rdz * t * 0.85,
        );
        plane.rotation.set(t < 0.8 ? 0.14 : 0, runwayYaw, 0);
      }
    }

    // 3. 3 Bangladesh Air Force Fighter Jets in V-Formation aerobatic loop
    const jetAngle = totalTime * 0.26;
    const loopR = 720;
    const leadX = this.baseCenter.x + Math.cos(jetAngle) * loopR;
    const leadZ = this.baseCenter.z + Math.sin(jetAngle * 2) * (loopR * 0.48);
    const nextAngle = jetAngle + 0.04;
    const nextX = this.baseCenter.x + Math.cos(nextAngle) * loopR;
    const nextZ = this.baseCenter.z + Math.sin(nextAngle * 2) * (loopR * 0.48);
    const jetYaw = Math.atan2(nextX - leadX, nextZ - leadZ);

    const offsets = [
      { x: 0, z: 0, y: 0 },
      { x: -22, z: -18, y: 4 },
      { x: 22, z: -18, y: 4 },
    ];
    for (let j = 0; j < this.fighterJets.length; j++) {
      const off = offsets[j];
      const wx = leadX + Math.cos(jetYaw) * off.x + Math.sin(jetYaw) * off.z;
      const wz = leadZ - Math.sin(jetYaw) * off.x + Math.cos(jetYaw) * off.z;
      this.fighterJets[j].position.set(wx, 125 + off.y + Math.sin(totalTime * 0.8) * 12, wz);
      this.fighterJets[j].rotation.set(0, jetYaw, Math.sin(jetAngle * 2) * 0.35);
    }

    // 4. 2 Military Helicopters patrolling Cantonment & BAF Base
    for (const h of this.helicopters) {
      const a = totalTime * h.speed + h.phase;
      const na = a + 0.04;
      const hx = h.centerX + Math.cos(a) * h.radiusX;
      const hz = h.centerZ + Math.sin(a) * h.radiusZ;
      const nx = h.centerX + Math.cos(na) * h.radiusX;
      const nz = h.centerZ + Math.sin(na) * h.radiusZ;
      h.root.position.set(hx, h.alt + Math.sin(totalTime * 1.4 + h.phase) * 2.5, hz);
      h.root.rotation.set(0.08, Math.atan2(nx - hx, nz - hz), 0.12);
      h.mainRotor.rotation.y = totalTime * 22;
      h.tailRotor.rotation.x = totalTime * 28;
    }

    // 5. Artillery Cannons firing at Cantonment Firing Range
    for (const c of this.cannons) {
      const fireT = (totalTime + c.phase) % 4.0;
      const isFiring = fireT < 0.25;
      c.flash.visible = isFiring;
      c.flash.scale.setScalar(isFiring ? 1 + fireT * 4 : 0.1);
      const smokeT = Math.min(1, fireT / 2.2);
      c.smoke.visible = fireT < 2.2;
      c.smoke.scale.setScalar(0.6 + smokeT * 2.8);
      c.smoke.position.y = 2.4 + smokeT * 4.5;
    }

    // 6. Army & Air Force soldiers marching / patrolling
    for (const s of this.soldiers) {
      if (Math.hypot(playerX - s.originX, playerZ - s.originZ) > 950) continue;
      const dist = Math.sin(totalTime * s.speed * 0.28 + s.phase) * s.patrolDist;
      const forward = Math.cos(totalTime * s.speed * 0.28 + s.phase) >= 0;
      this.crowd.place(s.id, s.originX + s.dirX * dist, 0.02, s.originZ + s.dirZ * dist,
        Math.atan2(s.dirX, s.dirZ) + (forward ? Math.PI : 0), totalTime * 5.6 + s.phase, 0.55);
    }
    this.crowd.commit(playerX, playerZ);

    for (const { object, range } of this.landmarks) {
      const { x, z } = object.position;
      object.visible = Math.hypot(x - playerX, z - playerZ) < range;
    }
    if (Math.hypot(playerX - this.partsX, playerZ - this.partsZ) > 20) {
      this.partsX = playerX;
      this.partsZ = playerZ;
      restrictInstances(this.parts, playerX, playerZ, 700);
    }
  }
}
