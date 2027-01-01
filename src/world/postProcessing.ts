import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { GraphicsQuality, TimeOfDay } from '../store/save';

interface GradingProfile {
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  saturation: number;
  contrast: number;
  warmth: number;
  shadowTint: THREE.Color;
  highlightTint: THREE.Color;
  vignette: number;
}

const GRADING_PROFILES: Record<TimeOfDay, GradingProfile> = {
  golden: {
    bloomStrength: 0.32,
    bloomRadius: 0.45,
    bloomThreshold: 0.86,
    saturation: 1.12,
    contrast: 1.07,
    warmth: 0.045,
    shadowTint: new THREE.Color(0x0f1a2c),
    highlightTint: new THREE.Color(0xffdca8),
    vignette: 0.17,
  },
  day: {
    bloomStrength: 0.22,
    bloomRadius: 0.38,
    bloomThreshold: 0.92,
    saturation: 1.07,
    contrast: 1.04,
    warmth: 0.015,
    shadowTint: new THREE.Color(0x101c28),
    highlightTint: new THREE.Color(0xfff4df),
    vignette: 0.12,
  },
  night: {
    bloomStrength: 0.48,
    bloomRadius: 0.56,
    bloomThreshold: 0.72,
    saturation: 1.10,
    contrast: 1.09,
    warmth: -0.02,
    shadowTint: new THREE.Color(0x091326),
    highlightTint: new THREE.Color(0xffcf94),
    vignette: 0.22,
  },
  rain: {
    bloomStrength: 0.34,
    bloomRadius: 0.48,
    bloomThreshold: 0.80,
    saturation: 0.96,
    contrast: 1.08,
    warmth: -0.03,
    shadowTint: new THREE.Color(0x0d1b2a),
    highlightTint: new THREE.Color(0xd8e8f8),
    vignette: 0.19,
  },
};

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAGMENT = /* glsl */ `
  uniform sampler2D source;
  uniform float threshold;
  varying vec2 vUv;
  void main() {
    vec3 color = texture2D(source, vUv).rgb;
    gl_FragColor = vec4(color * smoothstep(threshold, threshold + 0.01, dot(color, vec3(0.2126729, 0.7151522, 0.0721750))), 1.0);
  }
`;

/** Gaussian blur along one axis. Each fetch lands between two texels, so the filter hardware adds two samples at once. */
function blurFragment(radius: number): string {
  const sigma = radius / 3;
  const weight = (i: number) => i < radius ? 0.39894 * Math.exp(-0.5 * i * i / (sigma * sigma)) / sigma : 0;
  let taps = '';
  for (let i = 1; i < radius; i += 2) {
    const total = weight(i) + weight(i + 1);
    const offset = `texel * ${(i + weight(i + 1) / total).toFixed(6)}`;
    taps += `sum += (texture2D(source, vUv + ${offset}).rgb + texture2D(source, vUv - ${offset}).rgb) * ${total.toFixed(8)};\n`;
  }
  return /* glsl */ `
    uniform sampler2D source;
    uniform vec2 texel;
    varying vec2 vUv;
    void main() {
      vec3 sum = texture2D(source, vUv).rgb * ${weight(0).toFixed(8)};
      ${taps}
      gl_FragColor = vec4(sum, 1.0);
    }
  `;
}

const GLOW_FRAGMENT = /* glsl */ `
  uniform sampler2D levels[5];
  uniform float strength;
  uniform float radius;
  varying vec2 vUv;
  float share(float factor) { return mix(factor, 1.2 - factor, radius); }
  void main() {
    vec3 glow = share(1.0) * texture2D(levels[0], vUv).rgb + share(0.8) * texture2D(levels[1], vUv).rgb
      + share(0.6) * texture2D(levels[2], vUv).rgb + share(0.4) * texture2D(levels[3], vUv).rgb
      + share(0.2) * texture2D(levels[4], vUv).rgb;
    gl_FragColor = vec4(glow * strength, 1.0);
  }
`;

/** Glow, colour grading, tone mapping and output in a single trip over the screen. */
const FINAL_FRAGMENT = /* glsl */ `
  uniform sampler2D source;
  uniform sampler2D glow;
  uniform float glowOn;
  uniform float uSaturation;
  uniform float uContrast;
  uniform float uWarmth;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  uniform float uVignette;
  varying vec2 vUv;

  void main() {
    vec3 col = max(texture2D(source, vUv).rgb + texture2D(glow, vUv).rgb * glowOn, vec3(0.0));

    // Gentle temperature shift (warm amber vs cool slate)
    col.r *= 1.0 + max(uWarmth, 0.0);
    col.b *= 1.0 - uWarmth * 0.85;

    // Split-toning based on scene luminance
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shadowMask = smoothstep(0.42, 0.0, lum);
    float highMask = smoothstep(0.50, 1.35, lum);
    col = mix(col, col * (vec3(0.85) + uShadowTint * 0.75), shadowMask * 0.18);
    col = mix(col, col * (vec3(0.82) + uHighlightTint * 0.36), highMask * 0.22);

    // Filmic saturation & contrast around mid-grey
    float grey = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(grey), col, uSaturation);
    col = (col - 0.18) * uContrast + 0.18;
    col = max(col, vec3(0.0));

    // Subtle cinematic vignette
    vec2 centered = vUv - 0.5;
    float dist = dot(centered, centered);
    float vig = 1.0 - smoothstep(0.18, 0.78, dist) * uVignette;
    col *= vig;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const BLUR_RADII = [6, 10, 14, 18, 22];

function quadMaterial(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
}

/**
 * Bloom, cinematic colour grading and ACES output. 'low' draws straight to the screen instead.
 * The bloom is three.js's UnrealBloom with its fetches paired up; the rest is folded into one full-screen pass, because on
 * laptop graphics every extra trip over the screen costs about a millisecond.
 */
export class PostProcessingPipeline {
  /** Shaders, shapes and textures the graphics card already has. */
  private readonly warmed = new Set<unknown>();
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly bright: THREE.WebGLRenderTarget;
  private readonly levels: { across: THREE.WebGLRenderTarget; down: THREE.WebGLRenderTarget; blur: THREE.ShaderMaterial }[];
  private readonly brightMaterial: THREE.ShaderMaterial;
  private readonly glowMaterial: THREE.ShaderMaterial;
  private readonly finalMaterial: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  private enabled = true;
  private bloom = true;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 0,
      stencilBuffer: true, // ponds are cut out of the ground with the stencil
      resolveDepthBuffer: false,
      resolveStencilBuffer: false,
    });
    const small = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bright = small();
    this.levels = BLUR_RADII.map((radius) => ({
      across: small(), down: small(),
      blur: quadMaterial(blurFragment(radius), { source: { value: null }, texel: { value: new THREE.Vector2() } }),
    }));
    this.brightMaterial = quadMaterial(BRIGHT_FRAGMENT, { source: { value: this.sceneTarget.texture }, threshold: { value: 1 } });
    this.glowMaterial = quadMaterial(GLOW_FRAGMENT, {
      levels: { value: this.levels.map((level) => level.down.texture) }, strength: { value: 0 }, radius: { value: 0 },
    });
    this.finalMaterial = quadMaterial(FINAL_FRAGMENT, {
      source: { value: this.sceneTarget.texture }, glow: { value: this.levels[0].across.texture }, glowOn: { value: 1 },
      uSaturation: { value: 1 }, uContrast: { value: 1 }, uWarmth: { value: 0 }, uVignette: { value: 0 },
      uShadowTint: { value: new THREE.Color() }, uHighlightTint: { value: new THREE.Color() },
    });
    this.setSize(window.innerWidth, window.innerHeight, 1);
  }

  configure(timeOfDay: TimeOfDay, quality: GraphicsQuality, softwareRenderer = false): void {
    this.enabled = quality !== 'low';
    if (!this.enabled) return;
    // Canvas antialiasing does not reach the scene target, so 'high' multisamples that itself
    const samples = quality === 'high' && !softwareRenderer ? 2 : 0;
    if (this.sceneTarget.samples !== samples) {
      this.sceneTarget.samples = samples;
      this.sceneTarget.dispose();
    }

    const profile = GRADING_PROFILES[timeOfDay];
    // Keep bloom enabled on medium/high (slightly softer on medium/software)
    const bloomMult = softwareRenderer ? 0.55 : quality === 'medium' ? 0.78 : 1.0;
    this.bloom = !softwareRenderer || timeOfDay === 'night';
    this.brightMaterial.uniforms.threshold.value = profile.bloomThreshold;
    this.glowMaterial.uniforms.strength.value = profile.bloomStrength * bloomMult;
    this.glowMaterial.uniforms.radius.value = profile.bloomRadius;

    const u = this.finalMaterial.uniforms;
    u.glowOn.value = this.bloom ? 1 : 0;
    u.uSaturation.value = profile.saturation;
    u.uContrast.value = profile.contrast;
    u.uWarmth.value = profile.warmth;
    (u.uShadowTint.value as THREE.Color).copy(profile.shadowTint);
    (u.uHighlightTint.value as THREE.Color).copy(profile.highlightTint);
    u.uVignette.value = profile.vignette;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    let w = Math.max(1, Math.floor(width * pixelRatio));
    let h = Math.max(1, Math.floor(height * pixelRatio));
    this.sceneTarget.setSize(w, h);
    const halve = (value: number) => Math.max(1, Math.round(value / 2));
    this.bright.setSize(halve(w), halve(h));
    for (const { across, down, blur } of this.levels) {
      w = halve(w);
      h = halve(h);
      across.setSize(w, h);
      down.setSize(w, h);
      blur.userData.texel = [1 / w, 1 / h];
    }
  }

  /**
   * Has the driver start on all shaders a scene needs. Returns which shader each material got (another scene may give it
   * another one later) and a promise for when they are built.
   */
  compile(scene: THREE.Scene, camera: THREE.Camera): { shaders: Map<THREE.Material, number>; built: Promise<unknown> } {
    // Shaders differ between drawing to the screen and to the effects buffer
    this.renderer.setRenderTarget(this.enabled ? this.sceneTarget : null);
    // The renderer works out a shader's whole recipe for every object; thousands share a material and the same kind of shape
    const shapes = new Map<THREE.BufferGeometry, string>();
    const kinds = new Map<string, THREE.Object3D>();
    scene.traverse((object) => {
      const { material, geometry } = object as THREE.InstancedMesh;
      if (!material) return;
      let shape = geometry && shapes.get(geometry);
      if (shape === undefined) {
        shape = geometry ? Object.entries(geometry.attributes).map(([name, { itemSize }]) => name + itemSize).join() + Object.keys(geometry.morphAttributes).join() : '';
        if (geometry) shapes.set(geometry, shape);
      }
      const { isInstancedMesh, instanceColor } = object as THREE.InstancedMesh;
      const ids = Array.isArray(material) ? material.map(({ uuid }) => uuid).join() : material.uuid;
      kinds.set(`${ids}|${object.type}|${!!isInstancedMesh}|${!!instanceColor}|${object.receiveShadow}|${shape}`, object);
    });
    const some = new THREE.Group();
    some.traverse = (visit) => kinds.forEach(visit);
    const built = this.renderer.compileAsync(some, camera, scene).then(() => {
      // Asked for now, while the graphics side is idle; at the first draw each question would wait behind all earlier work
      for (const program of this.renderer.info.programs ?? []) {
        program.getUniforms();
        program.getAttributes();
      }
    });
    this.renderer.setRenderTarget(null);
    const shaders = new Map<THREE.Material, number>();
    scene.traverse((object) => {
      const { material } = object as THREE.Mesh;
      for (const item of Array.isArray(material) ? material : material ? [material] : []) {
        const { currentProgram } = this.renderer.properties.get(item) as { currentProgram?: { id: number } };
        if (currentProgram) shaders.set(item, currentProgram.id);
      }
    });
    return { shaders, built };
  }

  /**
   * Draws one object for every shader (and every shape inside `complete`) a few at a time, calling `rest` in between, and
   * sends all textures to the graphics card. Drivers finish a shader only when it is first drawn, so drawing everything
   * at once would freeze the screen. Without `rest` it only hands the work over and does not wait for any of it.
   */
  async warm(
    scene: THREE.Scene, camera: THREE.Camera, shaders: Map<THREE.Material, number>, complete: THREE.Object3D,
    rest?: (share: number) => Promise<void>,
  ): Promise<void> {
    const LAYER = 30;
    const seen = this.warmed;
    const queue: THREE.Object3D[] = [];
    const textures: THREE.Texture[] = [];
    const lights: THREE.Object3D[] = [];
    const isNew = (key: unknown) => !seen.has(key) && !!seen.add(key);
    const collect = (value: unknown) => {
      const texture = value as THREE.Texture | null;
      if (texture?.isTexture && !texture.isRenderTargetTexture && texture.image && isNew(texture)) textures.push(texture);
    };
    const visit = (object: THREE.Object3D, all: boolean) => {
      if (!object.visible) return;
      if (object instanceof THREE.Light) {
        object.layers.enable(LAYER);
        lights.push(object);
      }
      const { material, geometry } = object as THREE.Mesh;
      if (material && geometry) {
        // The driver makes a variant of a shader for each layout of the shape's data
        let layout = (object as THREE.InstancedMesh).isInstancedMesh ? 'i' : '';
        for (const [name, { itemSize, array, normalized }] of Object.entries(geometry.attributes)) {
          layout += `${name}${itemSize}${array.constructor.name}${normalized}`;
        }
        let draw = all && isNew(geometry);
        for (const item of Array.isArray(material) ? material : [material]) {
          if (isNew(`${shaders.get(item) ?? item.uuid}|${layout}`)) draw = true;
          Object.values(item).forEach(collect);
          Object.values((item as THREE.ShaderMaterial).uniforms ?? {}).forEach((uniform) => collect(uniform?.value));
        }
        if (draw) queue.push(object);
      }
      for (const child of object.children) visit(child, all || child === complete);
    };
    visit(scene, false);
    const gl = this.renderer.getContext();
    // An answer comes only once the graphics side has caught up
    const settle = () => (rest ? gl.getError() : gl.flush());
    let since = performance.now();
    const total = queue.length + textures.length / 4;
    const breathe = async (done: number) => {
      if (!rest || performance.now() - since < 160) return;
      await rest(done / total);
      since = performance.now();
    };
    for (let i = 0; i < textures.length; i++) {
      this.renderer.initTexture(textures[i]);
      if (i % 4 === 3) {
        settle();
        await breathe(i / 4);
      }
    }

    const eye = camera.clone();
    eye.layers.set(LAYER);
    const { background } = scene;
    scene.background = null;
    const { shadowMap } = this.renderer;
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    const shadows = shadowMap.autoUpdate;
    shadowMap.autoUpdate = false;
    let size = 4;
    for (let i = 0; i < queue.length;) {
      const started = performance.now();
      const batch = queue.slice(i, i + size);
      i += size;
      const culled = batch.map((object) => object.frustumCulled);
      batch.forEach((object) => { object.layers.enable(LAYER); object.frustumCulled = false; });
      this.renderer.setRenderTarget(this.enabled ? this.sceneTarget : null);
      this.renderer.render(scene, eye);
      settle();
      this.renderer.setRenderTarget(null);
      batch.forEach((object, k) => { object.layers.disable(LAYER); object.frustumCulled = culled[k]; });
      // Bigger helpings while the driver already knows the shaders, small ones while it has to build them
      const took = performance.now() - started;
      if (rest) size = took < 140 ? Math.min(64, size * 2) : took > 320 ? Math.max(3, size >> 1) : size;
      await breathe(textures.length / 4 + i);
    }
    scene.matrixWorldAutoUpdate = true;
    shadowMap.autoUpdate = shadows;
    scene.background = background;
    lights.forEach((light) => light.layers.disable(LAYER));
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.enabled) {
      this.renderer.render(scene, camera);
      return;
    }
    const { renderer, quad } = this;
    const pass = (material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => {
      renderer.setRenderTarget(target);
      quad.material = material;
      quad.render(renderer);
    };
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene, camera);
    if (this.bloom) {
      pass(this.brightMaterial, this.bright);
      let source = this.bright;
      for (const { across, down, blur } of this.levels) {
        const [x, y] = blur.userData.texel as [number, number];
        blur.uniforms.source.value = source.texture;
        blur.uniforms.texel.value.set(x, 0);
        pass(blur, across);
        blur.uniforms.source.value = across.texture;
        blur.uniforms.texel.value.set(0, y);
        pass(blur, down);
        source = down;
      }
      pass(this.glowMaterial, this.levels[0].across);
    }
    pass(this.finalMaterial, null);
  }
}
