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
const POOL_HALF = 9;

const FOLLOW_LIGHT = `
uniform vec3 light;
uniform float side;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position.xy * side + light.xy, position.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const POOL_FRAGMENT = `
uniform vec3 light;
uniform vec3 lightColor;
varying vec2 vUv;
void main() {
  vec2 q = (vUv - 0.5) * 2.0;
  float r2 = dot(q, q);
  float glow = (exp(-r2 * 5.0) * 0.6 + exp(-r2 * 28.0) * 0.2) * (1.0 - smoothstep(0.7, 1.0, r2));
  gl_FragColor = vec4(lightColor * glow * 0.5 * light.z, 1.0);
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
  /** The light pool behind the terrain and the bloom over Umbo, to add to the gameplay scene. */
  readonly pool: Mesh;
  readonly bloom: Mesh;
  /** Draws Umbo's emissive parts into a small target around it and blurs them. Call before the gameplay pass. */
  readonly render: (renderer: WebGLRenderer, scene: Scene) => void;
}

/**
 * Umbo is the light source. A soft pool of its light colour washes the air around it, and its emissive parts
 * bloom. The bloom renders only a few tiles around Umbo, so its cost does not grow with the screen.
 */
export function createGlow(umbo: Umbo, uniforms: SharedUniforms, quality: QualityProfile): Glow {
  const pool = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: FOLLOW_LIGHT,
      fragmentShader: POOL_FRAGMENT,
      uniforms: { light: uniforms.light, lightColor: uniforms.lightColor, side: { value: POOL_HALF * 2 } },
      ...additive,
    }),
  );
  pool.frustumCulled = false;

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
  blurScene.add(blurQuad);

  const bloom = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: FOLLOW_LIGHT,
      fragmentShader: BLOOM_FRAGMENT,
      uniforms: { light: uniforms.light, side: { value: BLOOM_HALF * 2 }, bloom: { value: ping.texture }, strength: { value: 1.1 } },
      ...additive,
    }),
  );
  bloom.position.z = 0.005;
  bloom.frustumCulled = false;

  return {
    pool,
    bloom,
    render(renderer, scene) {
      const { x, y } = uniforms.light.value;
      camera.position.set(x, y, 5);
      umbo.setEmissiveOnly(true);
      renderer.setRenderTarget(ping);
      renderer.clear();
      renderer.render(scene, camera);
      umbo.setEmissiveOnly(false);
      const texel = 1 / quality.bloomPx;
      for (let i = 0; i < quality.bloomBlurs; i++) {
        for (const [from, to, dx, dy] of [[ping, pong, texel, 0], [pong, ping, 0, texel]] as const) {
          blurSource.value = from.texture;
          blurStep.value.set(dx, dy);
          renderer.setRenderTarget(to);
          renderer.render(blurScene, blurCamera);
        }
      }
      renderer.setRenderTarget(null);
    },
  };
}
