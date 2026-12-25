import * as THREE from 'three';
import type { OsmBuilding } from './osmLoader';

export const Facade = {
  House: 0, Brick: 1, Apartment: 2, Shop: 3, Office: 4, Mall: 5,
  School: 6, College: 7, Hospital: 8, Mosque: 9, Terminal: 10, Station: 11,
  Roof: 12, Plinth: 13, Storefront: 14, Parapet: 15,
} as const;
export type FacadeId = (typeof Facade)[keyof typeof Facade];

interface BuildingProfile {
  facade: FacadeId;
  height: number;
  tint: THREE.Color;
}

export function stableHash(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function buildingProfile(
  building: OsmBuilding, area: number, nearMainStreet: boolean, centreDistrict: boolean,
): BuildingProfile {
  const seed = stableHash(building.id);
  let facade: FacadeId;
  const type = building.building.toLowerCase();
  if (type === 'hospital' || type === 'clinic') facade = Facade.Hospital;
  else if (type === 'university') facade = Facade.College;
  else if (type === 'college') facade = Facade.College;
  else if (type === 'school' || type === 'kindergarten') facade = Facade.School;
  else if (type === 'mosque' || type === 'religious') facade = Facade.Mosque;
  else if (type === 'terminal') facade = Facade.Terminal;
  else if (type === 'train_station') facade = Facade.Station;
  else if (type === 'office' || type === 'government') facade = Facade.Office;
  else if (type === 'mall' || type === 'supermarket') facade = Facade.Mall;
  else if (type === 'retail' || type === 'commercial' || type === 'hotel') facade = area > 520 ? Facade.Mall : Facade.Shop;
  else if (type === 'apartments' || type === 'residential') facade = Facade.Apartment;
  else if (nearMainStreet && area >= 94 && seed % 7 < 4) {
    facade = area > 360 && centreDistrict ? (seed % 5 === 0 ? Facade.Mall : Facade.Office) : Facade.Shop;
  } else if (area > 140 && (centreDistrict || seed % 3 === 0)) facade = Facade.Apartment;
  else facade = seed % 3 === 0 ? Facade.Brick : Facade.House;

  const explicitHeight = building.height ?? (building.levels ? building.levels * 3.3 : undefined);
  let levels = 1 + (seed % 3);
  if (area < 42) levels = 1;
  if (facade === Facade.Apartment) levels = 3 + seed % 5;
  if (facade === Facade.Shop || facade === Facade.Mall) levels = 2 + seed % 3;
  if (facade === Facade.Office) levels = centreDistrict && area > 390 && seed % 6 === 0 ? 12 + seed % 5 : 4 + seed % 4;
  if (facade === Facade.College || facade === Facade.Hospital) levels = 3 + seed % 2;
  if (facade === Facade.School || facade === Facade.Station) levels = 2;
  if (facade === Facade.Terminal || facade === Facade.Mosque) levels = 2 + seed % 2;

  const height = THREE.MathUtils.clamp(explicitHeight || (levels * 3.21 + ((seed >>> 6) % 7) * 0.09), 2.9, 110);
  const tints = [0xfff2d6, 0xffe1c2, 0xecd2c6, 0xd5e5d8, 0xd7e1eb, 0xf1dfc9, 0xe7cfbd];
  const tint = new THREE.Color(tints[(seed >>> 5) % tints.length]);
  if (facade === Facade.Hospital || facade === Facade.Terminal || facade === Facade.Office) tint.setHex(0xebf0ee);
  return { facade, height, tint };
}

const TILE = 192;
const BORDER = 5;
const CELLS = 4;
const CELL = TILE + BORDER * 2;

export function makeFacadeAtlas(night: boolean): THREE.CanvasTexture {
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = CELL * CELLS;
  const out = atlas.getContext('2d')!;
  const tile = document.createElement('canvas');
  tile.width = tile.height = TILE;
  const ctx = tile.getContext('2d')!;
  const bases = [
    '#dbd3be', '#a16656', '#d6d3c9', '#ccba9a', '#476675', '#c7c2bb', '#d9c4a3', '#b77864',
    '#e2e5dd', '#c7d7b2', '#b7c4c6', '#dfc19a', '#a3a19a', '#85807b', '#746e62', '#c0b9a9',
  ];

  for (let index = 0; index < bases.length; index++) {
    const tint = bases[index];
    const shading = ctx.createLinearGradient(0, 0, 0, TILE);
    shading.addColorStop(0, '#28241f4a');
    shading.addColorStop(0.19, '#ffffff14');
    shading.addColorStop(0.81, '#00000000');
    shading.addColorStop(1, '#362a1c27');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = shading;
    ctx.fillRect(0, 0, TILE, TILE);
    let random = index * 34 + 127;
    for (let i = 0; i < 740; i++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      ctx.fillStyle = i % 3 ? '#41352416' : '#ffffff24';
      ctx.fillRect((random >>> 24) % TILE, ((random >>> 14) & 255) % TILE, 1 + i % 3, 1 + i % 4);
    }

    const masonry = index === Facade.Brick || index === Facade.College || index === Facade.Station;
    if (masonry) {
      ctx.fillStyle = '#dcc5a89a';
      for (let y = 0; y < TILE; y += 11) {
        ctx.fillRect(0, y, TILE, 1);
        for (let x = (y / 11) % 2 ? 12 : 0; x < TILE; x += 25) ctx.fillRect(x, y, 1, 10);
      }
    }

    if (index < Facade.Roof) {
      const glassWall = index === Facade.Office || index === Facade.Terminal;
      const institutional = index >= Facade.School;
      const count = glassWall ? 4 : index === Facade.Mall ? 1 : index === Facade.Apartment || institutional ? 3 : 2;
      const step = TILE / count;
      const pane = glassWall ? step - 4 : step * (index === Facade.Mall ? 0.74 : 0.55);
      const y = glassWall ? 11 : institutional ? 42 : 47;
      const h = glassWall ? 152 : index === Facade.Mall ? 84 : 101;
      for (let i = 0; i < count; i++) {
        const x = i * step + (step - pane) / 2;
        const glow = night && (i * 3 + index) % 5 < 2;
        const glass = ctx.createLinearGradient(x, y, x + pane, y + h);
        glass.addColorStop(0, glow ? '#ffeeaa' : night ? '#364655' : '#9fbbc6');
        glass.addColorStop(0.50, glow ? '#d8a66a' : night ? '#263448' : '#5b798b');
        glass.addColorStop(1, glow ? '#7e532d' : '#283840');
        ctx.fillStyle = '#3939309c';
        ctx.fillRect(x + 3, y + 4, pane + 5, h + 6);
        ctx.fillStyle = glassWall ? '#849499' : '#eee4d0';
        ctx.fillRect(x - 4, y - 5, pane + 8, h + 8);
        ctx.fillStyle = glass;
        if (index === Facade.Mosque || index === Facade.Station) {
          ctx.beginPath();
          ctx.moveTo(x, y + h);
          ctx.lineTo(x, y + 25);
          ctx.quadraticCurveTo(x + pane * 0.03, y + 5, x + pane * 0.5, y - 9);
          ctx.quadraticCurveTo(x + pane * 0.97, y + 5, x + pane, y + 25);
          ctx.lineTo(x + pane, y + h);
          ctx.fill();
        } else ctx.fillRect(x, y, pane, h);
        ctx.fillStyle = glassWall ? '#33454b' : '#504c42';
        ctx.fillRect(x + pane / 2 - 1.5, y + 10, 3, h - 10);
        ctx.fillRect(x, y + h * 0.60, pane, 3);
        ctx.fillStyle = '#ffffff26';
        ctx.fillRect(x + 1, y + 12, pane - 2, 2);
        if (index === Facade.Apartment || index === Facade.College) {
          ctx.fillStyle = '#47473c';
          ctx.fillRect(x - 6, y + h - 21, pane + 12, 3);
          for (let r = 0; r <= 4; r++) ctx.fillRect(x - 5 + r * (pane + 10) / 4, y + h - 20, 2, 22);
          ctx.fillStyle = '#c8bdae';
          ctx.fillRect(x - 9, y + h + 2, pane + 18, 9);
        }
      }
      ctx.fillStyle = glassWall ? '#c8c8bf' : index === Facade.Hospital ? '#688f97' : '#b5a187';
      ctx.fillRect(0, 170, TILE, glassWall ? 9 : 5);
    } else if (index === Facade.Storefront) {
      ctx.fillStyle = '#334b4e';
      ctx.fillRect(13, 43, 166, 135);
      ctx.fillStyle = night ? '#e6ba79' : '#729293';
      ctx.fillRect(20, 48, 152, 117);
      ctx.fillStyle = '#5c5549';
      ctx.fillRect(74, 44, 6, 133);
      ctx.fillRect(113, 44, 6, 133);
      ctx.fillStyle = '#bfab91';
      ctx.fillRect(0, 10, TILE, 19);
      ctx.fillStyle = '#3937335e';
      for (let y = 0; y < 175; y += 19) ctx.fillRect(19, y + 20, 53, 1);
    }

    const dx = (index % CELLS) * CELL + BORDER;
    const dy = Math.floor(index / CELLS) * CELL + BORDER;
    out.drawImage(tile, dx, dy);
    out.drawImage(tile, TILE - 1, 0, 1, TILE, dx - BORDER, dy, BORDER, TILE);
    out.drawImage(tile, 0, 0, 1, TILE, dx + TILE, dy, BORDER, TILE);
    out.drawImage(tile, 0, TILE - 1, TILE, 1, dx, dy - BORDER, TILE, BORDER);
    out.drawImage(tile, 0, 0, TILE, 1, dx, dy + TILE, TILE, BORDER);
  }
  const texture = new THREE.CanvasTexture(atlas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function facadeMaterial(texture: THREE.Texture, night: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: texture, vertexColors: true, roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.cityNight = night;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute float facade;
      varying float vFacade;
      varying vec3 vWall;
    `).replace('#include <begin_vertex>', '#include <begin_vertex>\n vFacade = facade;\n vWall = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying float vFacade;
      varying vec3 vWall;
      uniform float cityNight;
      float wallHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float wallNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wallHash(i), wallHash(i + vec2(1.0, 0.0)), f.x),
                   mix(wallHash(i + vec2(0.0, 1.0)), wallHash(i + 1.0), f.x), f.y);
      }
    `).replace('#include <map_fragment>', `
      vec2 tile = vec2(mod(vFacade, 4.0), 3.0 - floor(vFacade / 4.0));
      vec2 scale = vec2(${(TILE / (CELL * CELLS)).toFixed(7)});
      vec2 atlasUV = (tile + vec2(${(BORDER / CELL).toFixed(7)})) / 4.0 + fract(vMapUv) * scale;
      vec4 facadeColor = textureGrad(map, atlasUV, dFdx(vMapUv) * scale, dFdy(vMapUv) * scale);
      // Panes are the only blue-dark texels in the atlas: use that to make them reflective glass
      vec2 inTile = fract(vMapUv);
      float pane = step(vFacade, 11.5) * step(0.12, inTile.y) * step(inTile.y, 0.9) *
        smoothstep(0.004, 0.035, facadeColor.b - facadeColor.r) * (1.0 - smoothstep(0.35, 0.6, facadeColor.r));
      if (abs(vFacade - 9.0) < 0.1 || abs(vFacade - 14.0) < 0.1) pane *= 0.6;
      // Monsoon weathering: damp algae at the foot of walls, streaks and uneven paint above
      float level = step(11.5, vFacade) * step(vFacade, 12.5); // roofs weather in blotches, walls in streaks
      float across = vWall.x + vWall.z;
      float streak = level > 0.5 ? wallNoise(vWall.xz * 0.33) * 0.6 + wallNoise(vWall.xz * 1.7) * 0.4 : wallNoise(vec2(across * 2.6, vWall.y * 0.16)) * 0.6 + wallNoise(vec2(across * 0.35, vWall.y * 0.3)) * 0.4;
      float damp = (1.0 - smoothstep(0.0, 1.5, vWall.y + (streak - 0.5) * 1.3)) * step(vFacade, 13.5) * (1.0 - level);
      facadeColor.rgb *= mix(1.0, 0.64 + streak * 0.6, 1.0 - pane);
      facadeColor.rgb = mix(facadeColor.rgb, facadeColor.rgb * vec3(0.42, 0.45, 0.34), damp * 0.75 * (1.0 - pane));
      facadeColor.rgb *= 1.0 - pane * 0.45 * (1.0 - cityNight);
      diffuseColor *= facadeColor;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.09, pane);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float glass = step(0.19, fract(vMapUv.y)) * (1.0 - step(0.84, fract(vMapUv.y)));
      float warm = smoothstep(0.15, 0.52, facadeColor.r - facadeColor.b);
      totalEmissiveRadiance += facadeColor.rgb * glass * warm * cityNight * 0.33 * (1.0 - step(12.0, vFacade));
    `);
  };
  material.customProgramCacheKey = () => 'jashore-facade-atlas';
  return material;
}
