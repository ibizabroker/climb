import { Vector3, Vector4 } from 'three';
import { MARKS } from './wake';

/** A hex colour as raw sRGB, for shaders that write display colours directly. */
export function rgb(hex: number): Vector3 {
  return new Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

/** Uniforms every style material shares, updated once per frame by the stage. */
export interface SharedUniforms {
  /** Seconds since the page loaded. */
  readonly time: { value: number };
  /** Where Umbo is: x and y in tiles at its chest, z how strongly its presence wakes the world. */
  readonly light: { value: Vector3 };
  /** Height in tiles of the view's centre. */
  readonly camera: { value: number };
  /** Height of the climb in tiles, for the colour bands. */
  readonly span: { value: number };
  /** The wake's marks that can light the view this frame, the first `markCount` of them, the `markRings` with a running ring first. */
  readonly marks: { value: Vector4[] };
  readonly markCount: { value: number };
  readonly markRings: { value: number };
  /** 0 with scenery beside the column, 1 when the column spans the screen (`columnFill` in layout.ts). */
  readonly columnFill: { value: number };
}

export function sharedUniforms(span: number): SharedUniforms {
  return {
    time: { value: 0 },
    light: { value: new Vector3(0, -100, 0) },
    camera: { value: 0 },
    span: { value: span },
    marks: { value: Array.from({ length: MARKS }, () => new Vector4()) },
    markCount: { value: 0 },
    markRings: { value: 0 },
    columnFill: { value: 0 },
  };
}

export const NOISE = `
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}`;

/**
 * Height bands of the climb, bottom to top: deep teal, violet, then warm amber spore light near the top. Each band
 * keeps its sky and haze to one hue and its glow to one accent. The third stop is a muted dusk whose glow has
 * already turned warm, so violet turns to amber without a loud rose between them.
 */
export const BAND_STOPS = [0, 0.38, 0.7, 1] as const;

/** One colour per height band, as hex, bottom to top. */
export type Bands = readonly [number, number, number, number];

export const BANDS = {
  /** The far sky. */
  sky: [0x041e26, 0x1a1844, 0x2c1f38, 0x46241a],
  /** Light wells in the sky. */
  haze: [0x16565e, 0x56409c, 0x7c5070, 0xc8783c],
  /** Gills, spores, and anything that glows. */
  glow: [0x2ee6ea, 0x9070ff, 0xff8a5c, 0xffa634],
  /** Mist drifting between the stalks. */
  mist: [0x1b5c66, 0x433889, 0x5e4262, 0xa0603a],
} as const satisfies Record<string, Bands>;

const vec3Of = (hex: number) => {
  const { x, y, z } = rgb(hex);
  return `vec3(${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`;
};

/** A GLSL function `vec3 <name>(float h)` that blends the bands at height fraction `h`. */
export function bandGlsl(name: string, bands: Bands): string {
  const [s0, s1, s2, s3] = BAND_STOPS;
  const [c0, c1, c2, c3] = bands.map(vec3Of);
  return `
vec3 ${name}(float h) {
  vec3 c = mix(${c0}, ${c1}, smoothstep(${s0.toFixed(2)}, ${s1.toFixed(2)}, h));
  c = mix(c, ${c2}, smoothstep(${s1.toFixed(2)}, ${s2.toFixed(2)}, h));
  return mix(c, ${c3}, smoothstep(${s2.toFixed(2)}, ${s3.toFixed(2)}, h));
}`;
}

/** Every band as a GLSL function: skyAt, hazeAt, glowAt, mistAt. */
export const BANDS_GLSL = Object.entries(BANDS)
  .map(([name, bands]) => bandGlsl(`${name}At`, bands))
  .join('\n');

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const bandColors = new WeakMap<Bands, readonly [Vector3, Vector3, Vector3, Vector3]>();

/** The same blend as `bandGlsl`, on the CPU, written into `out`. */
export function bandAt(bands: Bands, h: number, out: Vector3): Vector3 {
  const [s0, s1, s2, s3] = BAND_STOPS;
  let colors = bandColors.get(bands);
  if (!colors) bandColors.set(bands, (colors = bands.map(rgb) as [Vector3, Vector3, Vector3, Vector3]));
  const [c0, c1, c2, c3] = colors;
  return out.copy(c0).lerp(c1, smoothstep(s0, s1, h)).lerp(c2, smoothstep(s1, s2, h)).lerp(c3, smoothstep(s2, s3, h));
}
