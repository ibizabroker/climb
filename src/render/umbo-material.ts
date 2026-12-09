import { DoubleSide, ShaderMaterial, Vector3, type Texture } from 'three';
import { ATLAS_SIZE } from './umbo-atlas';

const VERTEX = `
attribute vec3 flags;
varying vec2 vUv;
varying vec3 vFlags;
void main() {
  vUv = uv;
  vFlags = flags;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D atlas;
uniform float emissiveOnly;
uniform float rim;
uniform vec3 rimColor;
uniform float spark;
uniform float sick;
uniform float opacity;
varying vec2 vUv;
varying vec3 vFlags;
void main() {
  vec4 texel = texture2D(atlas, vUv);
  // Where the alpha falls off nearby, the part's edge catches the world's glow behind it.
  float step = ${(6 / ATLAS_SIZE).toFixed(5)};
  float around = min(min(texture2D(atlas, vUv + vec2(step, 0.0)).a, texture2D(atlas, vUv - vec2(step, 0.0)).a),
    min(texture2D(atlas, vUv + vec2(0.0, step)).a, texture2D(atlas, vUv - vec2(0.0, step)).a));
  float edge = clamp(texel.a - around, 0.0, 1.0) * vFlags.z * rim;
  vec3 drawn = mix(texel.rgb, vec3(1.0, 0.3, 0.43) * max(texel.g, texel.r), sick * vFlags.y);
  vec3 color = (drawn + rimColor * edge * texel.a) * (1.0 + spark * vFlags.y);
  vec4 lit = vec4(color, texel.a) * mix(1.0, vFlags.y, emissiveOnly);
  gl_FragColor = lit * (1.0 - vFlags.x) * opacity;
}`;

const SILHOUETTE_FRAGMENT = `
uniform sampler2D atlas;
uniform vec3 color;
uniform float opacity;
varying vec2 vUv;
varying vec3 vFlags;
void main() {
  float alpha = texture2D(atlas, vUv).a * opacity * (1.0 - vFlags.x);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

export interface UmboSilhouette {
  readonly material: ShaderMaterial;
  readonly setAtlas: (atlas: Texture) => void;
}

/** Umbo's shape in one flat `color`, premultiplied, at the `opacity` uniform. The dash's afterimages draw with it. */
export function createSilhouetteMaterial(color: Vector3): UmboSilhouette {
  const atlas: { value: Texture | null } = { value: null };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: SILHOUETTE_FRAGMENT,
    uniforms: { atlas, color: { value: color }, opacity: { value: 0 } },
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
  };
}

export interface UmboMaterial {
  readonly material: ShaderMaterial;
  readonly setAtlas: (atlas: Texture) => void;
}

/**
 * Draws the atlas, premultiplied, with three flags per vertex in `flags`: x hides a part, y marks it emissive,
 * and z lets its edges catch the world's glow, `rim` strong in `rimColor`. Setting the `emissiveOnly` uniform
 * to 1 draws only the emissive parts. `spark` brightens the emissive parts alone, 0 for none. `sick` turns them red.
 */
export function createUmboMaterial(rim: number): UmboMaterial {
  const atlas: { value: Texture | null } = { value: null };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { atlas, emissiveOnly: { value: 0 }, rim: { value: rim }, rimColor: { value: new Vector3(1, 1, 1) }, spark: { value: 0 }, sick: { value: 0 }, opacity: { value: 1 } },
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
  };
}
