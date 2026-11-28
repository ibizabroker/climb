import { DoubleSide, ShaderMaterial, type Texture } from 'three';

const VERTEX = `
attribute vec2 light;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  vUv = uv;
  vLight = light;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D atlas;
uniform float emissiveOnly;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  vec4 texel = texture2D(atlas, vUv) * mix(1.0, vLight.y, emissiveOnly);
  gl_FragColor = vec4(texel.rgb, texel.a * (1.0 - vLight.x));
}`;

export interface UmboMaterial {
  readonly material: ShaderMaterial;
  readonly setAtlas: (atlas: Texture) => void;
  readonly setEmissiveOnly: (on: boolean) => void;
}

/**
 * Draws the atlas, premultiplied, with two flags per vertex in `light`: x makes a part add its light to what is
 * behind it, and y marks it emissive. Setting the `emissiveOnly` uniform to 1 draws only the emissive parts.
 */
export function createUmboMaterial(): UmboMaterial {
  const atlas: { value: Texture | null } = { value: null };
  const emissiveOnly = { value: 0 };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { atlas, emissiveOnly },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: DoubleSide,
  });
  return {
    material,
    setAtlas(texture) {
      atlas.value = texture;
    },
    setEmissiveOnly(on) {
      emissiveOnly.value = on ? 1 : 0;
    },
  };
}
