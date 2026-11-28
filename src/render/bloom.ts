import {
  AdditiveBlending,
  Color,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Quality } from './quality';

/** Something that glows: an object, and a switch that makes it draw only its emissive parts. */
export interface GlowSource {
  readonly object: Object3D;
  readonly emissiveOnly: (on: boolean) => void;
}

export interface Bloom {
  readonly resize: (width: number, height: number) => void;
  /** Draws the glow sources into the bloom buffer and blurs it. Call before the frame's on-screen passes. */
  readonly prepare: (sources: readonly GlowSource[], camera: Camera) => void;
  /** Adds the blurred glow over the canvas, inside whatever scissor is set. */
  readonly composite: () => void;
}

const QUAD_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const STRENGTH = 1.35;

export function createBloom(renderer: WebGLRenderer, quality: Quality): Bloom {
  const targets = [new WebGLRenderTarget(1, 1), new WebGLRenderTarget(1, 1)] as const;
  const quadCamera = new OrthographicCamera();
  const clearColor = new Color();
  const blur = new ShaderMaterial({
    uniforms: { uSource: { value: null as Texture | null }, uStep: { value: new Vector2() } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: `
uniform sampler2D uSource;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec4 sum = texture2D(uSource, vUv) * 0.227;
  sum += (texture2D(uSource, vUv + uStep * 1.38) + texture2D(uSource, vUv - uStep * 1.38)) * 0.316;
  sum += (texture2D(uSource, vUv + uStep * 3.23) + texture2D(uSource, vUv - uStep * 3.23)) * 0.07;
  gl_FragColor = sum;
}`,
    depthTest: false,
    depthWrite: false,
  });
  const composite = new ShaderMaterial({
    uniforms: { uSource: { value: targets[0].texture }, uStrength: { value: STRENGTH } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: `
uniform sampler2D uSource;
uniform float uStrength;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uSource, vUv).rgb * uStrength, 1.0);
}`,
    blending: AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blur);
  quad.frustumCulled = false;

  function pass(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, quadCamera);
  }

  return {
    resize(width, height) {
      const ratio = renderer.getPixelRatio();
      for (const target of targets) {
        target.setSize(
          Math.max(1, Math.round(width * ratio * quality.bloom.scale)),
          Math.max(1, Math.round(height * ratio * quality.bloom.scale)),
        );
      }
    },
    prepare(sources, camera) {
      const [a, b] = targets;
      renderer.getClearColor(clearColor);
      const clearAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(a);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      for (const source of sources) {
        source.object.updateMatrixWorld();
        source.emissiveOnly(true);
        renderer.render(source.object, camera);
        source.emissiveOnly(false);
      }
      for (let round = 0; round < quality.bloom.rounds; round++) {
        const spread = 1 + round;
        blur.uniforms.uSource!.value = a.texture;
        blur.uniforms.uStep!.value.set(spread / a.width, 0);
        pass(blur, b);
        blur.uniforms.uSource!.value = b.texture;
        blur.uniforms.uStep!.value.set(0, spread / a.height);
        pass(blur, a);
      }
      renderer.setRenderTarget(null);
      renderer.setClearColor(clearColor, clearAlpha);
    },
    composite() {
      pass(composite, null);
    },
  };
}
