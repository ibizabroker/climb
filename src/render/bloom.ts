import {
  AdditiveBlending,
  Color,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { BLOOM_LAYER, type Glow } from './glow';
import type { QualityProfile } from './quality';

/** A rectangle in CSS pixels with its origin at the canvas's bottom left, as `setViewport` takes it. */
export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Bloom {
  /** Draws what glows in `scene`, blurred, and adds it over the canvas inside `rect`. */
  readonly render: (scene: Scene, camera: PerspectiveCamera, rect: PixelRect, canvas: Vector2) => void;
}

const QUAD_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Nine taps folded into five by linear filtering. */
const BLUR_FRAGMENT = `
uniform sampler2D source;
uniform vec2 step;
varying vec2 vUv;
void main() {
  vec4 sum = texture2D(source, vUv) * 0.2270;
  sum += (texture2D(source, vUv + step * 1.3846) + texture2D(source, vUv - step * 1.3846)) * 0.3162;
  sum += (texture2D(source, vUv + step * 3.2308) + texture2D(source, vUv - step * 3.2308)) * 0.0703;
  gl_FragColor = sum;
}`;

const COMPOSITE_FRAGMENT = `
uniform sampler2D source;
uniform float strength;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(source, vUv).rgb * strength, 1.0);
}`;

const STRENGTH = 1.35;
const BLACK = new Color(0x000000);

/** Bloom on the column only: the scenery bakes its glow into its strokes, which costs nothing per frame. */
export function createBloom(renderer: WebGLRenderer, quality: QualityProfile, glow: Glow): Bloom {
  const targets = [new WebGLRenderTarget(1, 1), new WebGLRenderTarget(1, 1)] as const;
  const source: { value: Texture | null } = { value: null };
  const blur = new ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    uniforms: { source, step: { value: new Vector2() } },
    depthTest: false,
    depthWrite: false,
  });
  const composite = new ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: COMPOSITE_FRAGMENT,
    uniforms: { source, strength: { value: STRENGTH } },
    blending: AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blur);
  quad.frustumCulled = false;
  const quadScene = new Scene().add(quad);
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const emissiveCamera = new PerspectiveCamera();
  const savedClear = new Color();

  return {
    render(scene, camera, rect, canvas) {
      const scale = renderer.getPixelRatio() * quality.bloomScale;
      const width = Math.max(1, Math.round(rect.width * scale));
      const height = Math.max(1, Math.round(rect.height * scale));
      for (const target of targets) if (target.width !== width || target.height !== height) target.setSize(width, height);

      emissiveCamera.copy(camera);
      emissiveCamera.setViewOffset(canvas.x, canvas.y, rect.x, canvas.y - rect.y - rect.height, rect.width, rect.height);
      emissiveCamera.layers.set(BLOOM_LAYER);
      renderer.getClearColor(savedClear);
      const savedAlpha = renderer.getClearAlpha();
      renderer.setScissorTest(false);
      renderer.setClearColor(BLACK, 1);
      renderer.setRenderTarget(targets[0]);
      renderer.clear();
      glow.bloomPass.value = 1;
      renderer.render(scene, emissiveCamera);
      glow.bloomPass.value = 0;

      quad.material = blur;
      const step = blur.uniforms.step!.value as Vector2;
      for (let pass = 0; pass < quality.bloomPasses; pass++) {
        const spread = 1 + pass;
        source.value = targets[0].texture;
        step.set(spread / width, 0);
        renderer.setRenderTarget(targets[1]);
        renderer.render(quadScene, quadCamera);
        source.value = targets[1].texture;
        step.set(0, spread / height);
        renderer.setRenderTarget(targets[0]);
        renderer.render(quadScene, quadCamera);
      }

      renderer.setRenderTarget(null);
      renderer.setClearColor(savedClear, savedAlpha);
      renderer.setViewport(rect.x, rect.y, rect.width, rect.height);
      renderer.setScissor(rect.x, rect.y, rect.width, rect.height);
      renderer.setScissorTest(true);
      quad.material = composite;
      source.value = targets[0].texture;
      renderer.render(quadScene, quadCamera);
      renderer.setViewport(0, 0, canvas.x, canvas.y);
    },
  };
}
