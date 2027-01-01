import * as THREE from 'three';
import type { OsmPlace } from './osmLoader';
import type { GeoProjection } from './projection';
import type { RoadSpatialGrid } from './roads';
import type { BuildingSpatialGrid } from './buildings';

export interface WorldPlace {
  id: string;
  name: string;
  amenity: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
  tags: Record<string, string>;
}

const AMENITY_COLORS: Record<string, number> = {
  school: 0xf59e0b,
  college: 0x8b5cf6,
  university: 0x6366f1,
  hospital: 0xef4444,
  clinic: 0xf97316,
  marketplace: 0x10b981,
  fuel: 0x06b6d4,
  airport: 0x5c9ad0,
  train_station: 0x4d9a80,
  place_of_worship: 0x659554,
  bus_station: 0x1c9d97,
  car_repair: 0xf5b921,
};

export function getAmenityColor(amenity: string): number {
  return AMENITY_COLORS[amenity] ?? 0x38bdf8;
}

export function getAmenityColorHex(amenity: string): string {
  return `#${getAmenityColor(amenity).toString(16).padStart(6, '0')}`;
}

export function projectPlaces(
  places: OsmPlace[],
  projection: GeoProjection,
): WorldPlace[] {
  return places.map((p) => {
    const pt = projection.project(p.lat, p.lon);
    return {
      id: p.id,
      name: p.name,
      amenity: p.amenity,
      lat: p.lat,
      lon: p.lon,
      x: pt.x,
      z: pt.z,
      tags: p.tags,
    };
  });
}

function createLabelTexture(name: string, amenity: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(12, 16, 488, 96, 20);
  ctx.fill();

  ctx.strokeStyle = getAmenityColorHex(amenity);
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = getAmenityColorHex(amenity);
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(amenity.toUpperCase(), 256, 48);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px system-ui, sans-serif';
  const truncated = name.length > 32 ? `${name.slice(0, 30)}…` : name;
  ctx.fillText(truncated, 256, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class PlaceMarkersManager {
  readonly group = new THREE.Group();
  private readonly places: WorldPlace[];
  private readonly diamonds: THREE.InstancedMesh;
  private readonly markerSpin = { value: 0 };
  private readonly markerElevations = new Map<string, number>();
  private readonly labelPool: Array<{
    sprite: THREE.Sprite;
    assignedId: string | null;
    tex: THREE.CanvasTexture | null;
  }> = [];
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconRing: THREE.Mesh;
  private beaconActive = false;

  constructor(places: WorldPlace[], roads: RoadSpatialGrid, buildings: BuildingSpatialGrid) {
    this.places = places;
    this.group.name = 'PlaceMarkers';

    // 3D diamond markers above each OSM place
    const diamondGeom = new THREE.OctahedronGeometry(0.85, 0).scale(1, 1.35, 1);
    const poleGeom = new THREE.CylinderGeometry(0.09, 0.09, 5.4, 6);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

    // One draw call for every marker; spin and bobbing run in the vertex shader
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.markerTime = this.markerSpin;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float markerTime;')
        .replace('#include <beginnormal_vertex>', `
          float turn = markerTime * 1.4;
          mat2 spin = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
          #include <beginnormal_vertex>
          objectNormal.xz = spin * objectNormal.xz;`)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          transformed.xz = spin * transformed.xz;
          transformed.y += sin(markerTime * 2.4) * 0.45;
          // Hide markers beyond useful range instead of dotting the skyline with them
          transformed *= 1.0 - smoothstep(300.0, 380.0, distance(instanceMatrix[3].xz, cameraPosition.xz));`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.25;');
    };
    this.diamonds = new THREE.InstancedMesh(diamondGeom, material, Math.max(1, places.length));
    this.diamonds.name = 'Place diamonds';
    this.diamonds.frustumCulled = false;
    this.diamonds.count = places.length;
    const poles: THREE.Vector3[] = [];
    const matrix = new THREE.Matrix4();
    const tint = new THREE.Color();
    places.forEach((p, i) => {

      const roof = buildings.heightAt(p);
      const height = Math.max(7.2, roof + 3.2);
      this.markerElevations.set(p.id, height);
      if (roof === 0 && !roads.blocksPlacement(p, 0.7)) {
        poles.push(new THREE.Vector3(p.x, 2.7, p.z));
      }
      this.diamonds.setMatrixAt(i, matrix.makeTranslation(p.x, height, p.z));
      this.diamonds.setColorAt(i, tint.setHex(getAmenityColor(p.amenity)));
    });
    const poleMesh = new THREE.InstancedMesh(poleGeom, poleMat, Math.max(1, poles.length));
    poleMesh.count = poles.length;
    poles.forEach((at, i) => poleMesh.setMatrixAt(i, matrix.makeTranslation(at)));
    poleMesh.computeBoundingSphere();
    this.group.add(this.diamonds, poleMesh);

    // Pool of 6 proximity name boards shown when player is within 130m
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(16, 4, 1);
      sprite.visible = false;
      this.group.add(sprite);
      this.labelPool.push({ sprite, assignedId: null, tex: null });
    }

    // Active destination beacon
    const colGeom = new THREE.CylinderGeometry(4.5, 4.5, 38, 18, 1, true);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const col = new THREE.Mesh(colGeom, colMat);
    col.position.y = 19;
    this.beaconGroup.add(col);

    const ringGeom = new THREE.RingGeometry(4.2, 5.6, 28);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.beaconRing = new THREE.Mesh(ringGeom, ringMat);
    this.beaconRing.position.y = 0.28;
    this.beaconGroup.add(this.beaconRing);

    this.beaconGroup.visible = false;
    this.group.add(this.beaconGroup);
  }

  setTargetBeacon(x: number | null, z: number | null, color = 0x22c55e): void {
    if (x === null || z === null) {
      this.beaconActive = false;
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconActive = true;
    this.beaconGroup.visible = true;
    this.beaconGroup.position.set(x, 0, z);
    (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(color);
  }

  /** Seen from the driver's seat, boards must stay behind the dashboard instead of floating over it. */
  setCockpitView(active: boolean): void {
    for (const { sprite } of this.labelPool) sprite.material.depthTest = active;
  }

  update(playerX: number, playerZ: number, timeSec: number): void {
    // Bob & spin 3D markers subtly
    this.markerSpin.value = timeSec % 1000;

    if (this.beaconActive) {
      const pulse = 1 + 0.15 * Math.sin(timeSec * 5);
      this.beaconRing.scale.set(pulse, 1, pulse);
    }

    // Update nearby name boards (within 130m)
    const nearby: Array<{ place: WorldPlace; distSq: number }> = [];
    const maxDistSq = 130 * 130;
    for (const p of this.places) {
      const dx = p.x - playerX;
      const dz = p.z - playerZ;
      const dSq = dx * dx + dz * dz;
      // The cinema carries its own name in red; a board would float over its round windows
      if (dSq <= maxDistSq && !/Monihar Cinema/i.test(p.name)) {
        nearby.push({ place: p, distSq: dSq });
      }
    }
    nearby.sort((a, b) => a.distSq - b.distSq);
    // Nearest first, skipping boards that would sit on top of one already shown in the same direction
    const top: typeof nearby = [];
    const bearings: number[] = [];
    for (const item of nearby) {
      if (top.length >= this.labelPool.length) break;
      const bearing = Math.atan2(item.place.x - playerX, item.place.z - playerZ);
      if (bearings.some((other) => Math.abs(Math.atan2(Math.sin(other - bearing), Math.cos(other - bearing))) < 0.3)) continue;
      bearings.push(bearing);
      top.push(item);
    }

    for (let i = 0; i < this.labelPool.length; i++) {
      const slot = this.labelPool[i];
      const item = top[i];
      if (!item) {
        slot.sprite.visible = false;
        continue;
      }
      const { place } = item;
      if (slot.assignedId !== place.id) {
        slot.tex?.dispose();
        slot.tex = createLabelTexture(place.name, place.amenity);
        slot.sprite.material.map = slot.tex;
        slot.sprite.material.needsUpdate = true;
        slot.assignedId = place.id;
      }
      slot.sprite.position.set(place.x, (this.markerElevations.get(place.id) ?? 7.2) + 2.6, place.z);
      // Keep boards a similar size on screen instead of filling the view up close
      const width = THREE.MathUtils.clamp(4 + Math.sqrt(item.distSq) * 0.13, 6, 16);
      slot.sprite.scale.set(width, width / 4, 1);
      slot.sprite.visible = true;
    }
  }
}
