import {
  AdditiveBlending,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  Vector2,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { SharedUniforms } from './glsl';
import type { QualityProfile } from './quality';
import type { Umbo } from './umbo';

/** Umbo draws on this camera layer as well, so the bloom pass can draw it alone. */
export const BLOOM_LAYER = 1;
/** Half the side of the square of world around Umbo that blooms, in tiles. */
const BLOOM_HALF = 2.4;

const FOLLOW_LIGHT = `
uniform vec3 light;
uniform float side;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position.xy * side + light.xy, position.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const BLUR_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

const BLUR_FRAGMENT = `
uniform sampler2D source;
uniform vec2 step;
varying vec2 vUv;
void main() {
  vec4 sum = texture2D(source, vUv) * 0.227;
  sum += (texture2D(source, vUv + step * 1.385) + texture2D(source, vUv - step * 1.385)) * 0.316;
  sum += (texture2D(source, vUv + step * 3.231) + texture2D(source, vUv - step * 3.231)) * 0.070;
  gl_FragColor = sum;
}`;

const BLOOM_FRAGMENT = `
uniform sampler2D bloom;
uniform float strength;
varying vec2 vUv;
void main() {
  vec2 q = abs(vUv - 0.5) * 2.0;
  float edge = 1.0 - smoothstep(0.75, 1.0, max(q.x, q.y));
  gl_FragColor = vec4(texture2D(bloom, vUv).rgb * strength * edge, 1.0);
}`;

const additive = { transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending } as const;

export interface Glow {
  /** The bloom over Umbo, to add to the gameplay scene. */
  readonly bloom: Mesh;
  /** Draws Umbo's emissive parts into a small target around it and blurs them. Call before the gameplay pass. */
  readonly render: (renderer: WebGLRenderer, scene: Scene) => void;
  /** Builds the programs `render` will use, into the same targets, so the first frame compiles nothing. */
  readonly compile: (renderer: WebGLRenderer, scene: Scene) => void;
}

/** Umbo's emissive parts bloom softly. The bloom renders only a few tiles around Umbo, so its cost does not grow with the screen. */
export function createGlow(umbo: Umbo, uniforms: SharedUniforms, quality: QualityProfile): Glow {
  const target = () => new WebGLRenderTarget(quality.bloomPx, quality.bloomPx);
  const ping = target();
  const pong = target();
  const camera = new OrthographicCamera(-BLOOM_HALF, BLOOM_HALF, BLOOM_HALF, -BLOOM_HALF, 0.1, 10);
  camera.layers.set(BLOOM_LAYER);
  umbo.object.layers.enable(BLOOM_LAYER);

  const blurSource: { value: Texture } = { value: ping.texture };
  const blurStep = { value: new Vector2() };
  const blurCamera = new OrthographicCamera();
  const blurScene = new Scene();
  const blurQuad = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({ vertexShader: BLUR_VERTEX, fragmentShader: BLUR_FRAGMENT, uniforms: { source: blurSource, step: blurStep }, depthTest: false }),
  );
  blurQuad.frustumCulled = false;
  blurScene.name = 'glow-blur';
  blurQuad.name = 'quad';
  blurScene.add(blurQuad);

  const bloom = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: FOLLOW_LIGHT,
      fragmentShader: BLOOM_FRAGMENT,
      uniforms: { light: uniforms.light, side: { value: BLOOM_HALF * 2 }, bloom: { value: ping.texture }, strength: { value: umbo.look.bloom.strength } },
      ...additive,
    }),
  );
  bloom.position.z = 0.005;
  bloom.frustumCulled = false;

  const blur = (renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget, dx: number, dy: number) => {
    blurSource.value = from.texture;
    blurStep.value.set(dx, dy);
    renderer.setRenderTarget(to);
    renderer.render(blurScene, blurCamera);
  };

  return {
    bloom,
    compile(renderer, scene) {
      renderer.setRenderTarget(ping);
      renderer.compile(umbo.object, camera, scene);
      renderer.setRenderTarget(pong);
      renderer.compile(blurScene, blurCamera);
      renderer.setRenderTarget(null);
    },
    render(renderer, scene) {
      const { x, y } = uniforms.light.value;
      camera.position.set(x, y, 5);
      umbo.setEmissiveOnly(true);
      renderer.setRenderTarget(ping);
      renderer.clear();
      renderer.render(scene, camera);
      umbo.setEmissiveOnly(false);
      const texel = umbo.look.bloom.spread / quality.bloomPx;
      for (let i = 0; i < quality.bloomBlurs; i++) {
        blur(renderer, ping, pong, texel, 0);
        blur(renderer, pong, ping, 0, texel);
      }
      renderer.setRenderTarget(null);
    },
  };
}
