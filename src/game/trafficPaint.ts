import * as THREE from 'three';

/** What a surface is made of. Kept in uv.x, so one material and one draw call do for a whole vehicle. */
export const FINISH = { matte: 0, paint: 1, glass: 2, chrome: 3, lamp: 4 } as const;
export type Finish = (typeof FINISH)[keyof typeof FINISH];

const lampGlow = { value: 0.12 };

/** Colours come from the vertices, shine from the finish. */
export const trafficMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
trafficMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.lampGlow = lampGlow;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vFinish;\nvarying vec3 vSpot;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = uv.x;\nvSpot = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vFinish;\nvarying vec3 vSpot;\nuniform float lampGlow;')
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      if (vFinish > 0.5 && vFinish < 1.5) {
        // Road dust on the lower panels, uneven as it dries
        float dust = smoothstep(0.75, 0.25, vSpot.y + 0.05 * sin(vSpot.z * 5.0) * sin(vSpot.x * 7.0 + vSpot.z * 2.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.13), dust * 0.38);
      }`)
    .replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = vFinish < 0.5 ? 0.82 : vFinish < 1.5 ? mix(0.24, 0.6, smoothstep(0.7, 0.25, vSpot.y)) : vFinish < 2.5 ? 0.07 : vFinish < 3.5 ? 0.24 : 0.2;`)
    .replace('#include <metalnessmap_fragment>', `
      float metalnessFactor = vFinish < 0.5 ? 0.0 : vFinish < 1.5 ? 0.22 : vFinish < 2.5 ? 0.35 : vFinish < 3.5 ? 0.9 : 0.0;`)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vFinish > 3.5) totalEmissiveRadiance += diffuseColor.rgb * lampGlow;');
};
trafficMaterial.customProgramCacheKey = () => 'traffic-paint';

/** Tinted glass: see-through from the front, a mirror of the sky at a slant. */
export const windowMaterial = new THREE.MeshStandardMaterial({ color: 0x0a1216, roughness: 0.05, metalness: 0.1, transparent: true, depthWrite: false });
windowMaterial.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    diffuseColor.a = mix(0.36, 0.92, pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5));
    #include <opaque_fragment>`);
};
windowMaterial.customProgramCacheKey = () => 'traffic-windows';

export function setTrafficNight(night: boolean): void {
  lampGlow.value = night ? 2.4 : 0.12;
}

/** The same vehicle in another colour: only the painted corners differ, everything else is shared. */
export function repaint(geometry: THREE.BufferGeometry, paint: THREE.ColorRepresentation): THREE.BufferGeometry {
  const painted = new THREE.BufferGeometry();
  painted.setIndex(geometry.index);
  for (const name of ['position', 'normal', 'uv']) painted.setAttribute(name, geometry.getAttribute(name));
  const colors = (geometry.getAttribute('color') as THREE.BufferAttribute).clone();
  const finish = geometry.getAttribute('uv');
  const tint = new THREE.Color(paint);
  // uv.y tells how much of the chosen paint a corner takes (1 = plain bodywork, 0 = a colour of its own)
  for (let i = 0; i < colors.count; i++) if (finish.getY(i) > 0.5) colors.setXYZ(i, tint.r, tint.g, tint.b);
  painted.setAttribute('color', colors);
  painted.boundingSphere = geometry.boundingSphere;
  return painted;
}
