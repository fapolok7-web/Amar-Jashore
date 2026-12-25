import * as THREE from 'three';

/** Where things are inside a vehicle's cabin, in metres from the ground centre of the car (front is -Z). */
export interface CockpitSpec {
  eye: readonly [number, number, number];
  /** Resting downward tilt of the driver's head (radians). */
  tilt: number;
  /** Steering wheel hub. `lean` is how far the rim leans back from upright. `build` = the model has none, so make one. */
  wheel: { center: readonly [number, number, number]; radius: number; lean: number; build?: boolean };
  /** Live instrument display. */
  gauge: { center: readonly [number, number, number]; width: number; lean: number };
  /** Bus model has an empty driver's area: add a floor, a seat and pedals. */
  driverArea?: boolean;
  /** Vertical field of view; large flat windscreens need more. */
  fov?: number;
  /** Interior panel of the model that blocks the driver's side window. */
  openWindow?: { material: string; min: readonly [number, number, number]; max: readonly [number, number, number] };
}

/** Digital instrument panel: speed, gear and power, redrawn only when the reading changes. */
export class CockpitGauge {
  readonly mesh: THREE.Mesh;
  private readonly context: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private shown = '';
  private lastDraw = 0;

  constructor(spec: CockpitSpec['gauge'], private readonly topSpeed: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 160;
    this.context = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.width, spec.width * canvas.height / canvas.width), material);
    this.mesh.name = 'CockpitGauge';
    this.mesh.position.set(...spec.center);
    this.mesh.rotation.x = -spec.lean;
    this.update(0, 0);
  }

  update(speedMps: number, now: number): void {
    const kmh = Math.round(Math.abs(speedMps) * 3.6);
    const gear = speedMps < -0.4 ? 'R' : kmh < 1 ? 'P' : 'D';
    const state = `${kmh}${gear}`;
    if (state === this.shown || (this.shown && now - this.lastDraw < 90)) return;
    this.shown = state;
    this.lastDraw = now;
    const c = this.context;
    c.fillStyle = '#05080c';
    c.fillRect(0, 0, 384, 160);
    // Speed ring on the left third, digits in the middle, gear on the right
    const start = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    const share = Math.min(1, kmh / this.topSpeed);
    c.lineCap = 'round';
    c.lineWidth = 9;
    c.strokeStyle = '#1b2a36';
    c.beginPath();
    c.arc(74, 86, 52, start, start + sweep);
    c.stroke();
    c.strokeStyle = share > 0.8 ? '#ff5a4d' : '#39d6c4';
    c.beginPath();
    c.arc(74, 86, 52, start, start + sweep * Math.max(0.004, share));
    c.stroke();
    c.textAlign = 'center';
    c.fillStyle = '#dff8f5';
    c.font = '700 30px system-ui, sans-serif';
    c.fillText(String(Math.round(share * 100)), 74, 92);
    c.fillStyle = '#7f98a6';
    c.font = '600 13px system-ui, sans-serif';
    c.fillText('% PWR', 74, 112);
    c.fillStyle = '#ffffff';
    c.font = '800 92px system-ui, sans-serif';
    c.fillText(String(kmh), 224, 106);
    c.fillStyle = '#7f98a6';
    c.font = '600 18px system-ui, sans-serif';
    c.fillText('km/h', 224, 138);
    ['P', 'R', 'D'].forEach((letter, i) => {
      c.fillStyle = letter === gear ? '#39d6c4' : '#33434f';
      c.font = letter === gear ? '800 34px system-ui, sans-serif' : '700 24px system-ui, sans-serif';
      c.fillText(letter, 344, 52 + i * 42);
    });
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.texture.dispose();
  }
}

/** Large three-spoke bus wheel, modelled around its hub facing +Z. */
export function buildBusWheel(radius: number): THREE.Group {
  const group = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.62 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.4, metalness: 0.5 });
  group.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.016, 10, 40), rubber));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.078, 0.035, 24).rotateX(Math.PI / 2), rubber);
  group.add(hub);
  for (const angle of [Math.PI * 0.04, Math.PI * 0.96, Math.PI * 1.5]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius - 0.05, 0.03, 0.012).translate(radius * 0.5 + 0.02, 0, -0.008), metal);
    spoke.rotation.z = angle;
    group.add(spoke);
  }
  return group;
}

/** Floor, seat, steering column and pedals for the bus, whose model leaves the driver's area empty. */
export function buildDriverArea(spec: CockpitSpec): THREE.Group {
  const group = new THREE.Group();
  const [wx, wy, wz] = spec.wheel.center;
  const floor = new THREE.MeshStandardMaterial({ color: 0x4b4f52, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2023, roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x24406e, roughness: 0.95 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, pitch = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = pitch;
    group.add(mesh);
  };
  box(1.92, 0.05, 1.55, 0, 0.56, -4.16, floor);
  box(0.5, 0.12, 0.48, wx, 1.02, wz + 0.62, cloth);
  box(0.48, 0.72, 0.1, wx, 1.4, wz + 0.9, cloth, 0.12);
  box(0.26, 0.42, 0.3, wx, 0.76, wz + 0.62, dark);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.62, 12), dark);
  // The column runs from the hub down and forward, along the wheel's own axis
  const lean = spec.wheel.lean;
  column.rotation.x = Math.PI / 2 - lean;
  column.position.set(wx, wy - Math.sin(lean) * 0.32, wz - Math.cos(lean) * 0.32);
  group.add(column);
  box(0.09, 0.13, 0.02, wx + 0.12, 0.66, wz - 0.3, dark, -0.6);
  box(0.07, 0.19, 0.02, wx + 0.25, 0.67, wz - 0.3, dark, -0.6);
  return group;
}
