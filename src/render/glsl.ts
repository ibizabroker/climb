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
 * Height bands of the climb, bottom to top: deep teal, violet, a muted dusk, then warm amber spore light near the top.
 * Each band holds its own colours through most of its height, so it reads as its own place, and hands over to the
 * next while the player climbs between the screens where a climb rests: spawn (column height 0 to 35), about 113 m
 * (91 to 130), about 178 m (157 to 196), 224 m (201 to 241) and the top. Those ranges are the tallest phone view
 * around the measured camera heights, out of a span of 283 tiles, so each of those screens shows one band. The dusk
 * band is short and its neighbours close, so its handovers are quick. Each band keeps to about three hues: a dark sky,
 * a lit haze, and one glowing accent. The dusk's glow has already turned warm, so violet turns to amber without a
 * loud rose between them.
 */
export const BAND_EDGES = [
  { at: 0.223, half: 0.06 },
  { at: 0.507, half: 0.042 },
  { at: 0.704, half: 0.017 },
] as const;

/** GLSL for how far height fraction `h` has crossed one band edge, 0 below it to 1 above it. */
export const bandEdgeGlsl = ({ at, half }: (typeof BAND_EDGES)[number]) =>
  `smoothstep(${(at - half).toFixed(3)}, ${(at + half).toFixed(3)}, h)`;

/** One colour per height band, as hex, bottom to top. */
export type Bands = readonly [number, number, number, number];

export const BANDS = {
  /** The far sky. */
  sky: [0x071338, 0x17143e, 0x2a1a3a, 0x30151a],
  /** Light wells in the sky. */
  haze: [0x1c7a6c, 0x5a40a8, 0x8a5072, 0xd88a3e],
  /** Gills, spores, and anything that glows. */
  glow: [0x2ee6ea, 0xa877ff, 0xff8a5c, 0xffb43c],
  /** Mist drifting between the stalks. */
  mist: [0x175260, 0x433889, 0x5e4262, 0x9a5a36],
} as const satisfies Record<string, Bands>;

const vec3Of = (hex: number) => {
  const { x, y, z } = rgb(hex);
  return `vec3(${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`;
};

/** A GLSL function `vec3 <name>(float h)` that blends the bands at height fraction `h`. */
export function bandGlsl(name: string, bands: Bands): string {
  const [c0, c1, c2, c3] = bands.map(vec3Of);
  const [e1, e2, e3] = BAND_EDGES.map(bandEdgeGlsl);
  return `
vec3 ${name}(float h) {
  return mix(mix(mix(${c0}, ${c1}, ${e1}), ${c2}, ${e2}), ${c3}, ${e3});
}`;
}

/**
 * Every band as a GLSL function: skyAt, hazeAt, glowAt, mistAt. Also `seenHeight(y, z)`: the height on the column
 * that shares a screen row with height `y` at depth `z`. Deep layers that take their band from it change band on the
 * same screen row as the column, instead of showing the next band's colours far below it.
 */
export const BANDS_GLSL = [
  `float seenHeight(float y, float z) {
  return cameraPosition.y + (y - cameraPosition.y) * cameraPosition.z / (cameraPosition.z - z);
}`,
  ...Object.entries(BANDS).map(([name, bands]) => bandGlsl(`${name}At`, bands)),
].join('\n');

const [toViolet, toDusk] = BAND_EDGES;

/**
 * The violet band's own light, as GLSL `vec3 aurora(color, world, z, h, amount, fill)`: veils of glowing spores hang
 * high in its sky like an aurora, a bright wavering hem with faint rays rising from it, folding and drifting slowly.
 * They hang so far off that they barely move as the camera climbs, so they are placed in screen rows and columns, in
 * column tiles from the view's centre. `amount` scales them and `fill` is `columnFill`: a portrait phone shows only
 * the column, where giants hide most of the sky, so there the hem hangs lower, in the screen's open middle. Needs
 * NOISE, BANDS_GLSL and a `time` uniform.
 */
export const AURORA_GLSL = `
vec3 aurora(vec3 color, vec2 world, float z, float h, float amount, float fill) {
  float violet = ${bandEdgeGlsl(toViolet)} * (1.0 - ${bandEdgeGlsl(toDusk)}) * amount;
  if (violet < 0.002) return color;
  float d = cameraPosition.z;
  float across = (world.x - cameraPosition.x) * d / (d - z);
  float up = seenHeight(world.y, z) - cameraPosition.y - mix(7.0, 3.0, fill) + 0.1 * (cameraPosition.y - 110.0);
  float hem = up - 2.6 * sin(across * 0.21 + time * 0.05) - 2.4 * vnoise(vec2(across * 0.16 + time * 0.03, 1.7));
  float rise = hem > 0.0 ? exp(-hem / 8.0) : exp(-hem * hem * 0.5);
  float rays = 0.45 + 0.55 * vnoise(vec2(across * 0.8 + time * 0.04, hem * 0.04 - time * 0.02));
  float fold = 0.3 + 0.7 * smoothstep(0.15, 0.75, vnoise(vec2(across * 0.08 + time * 0.012, 3.1)));
  float veil = rise * rays * fold * violet;
  float seam = exp(-hem * hem * 0.35) * fold * violet;
  return mix(color, hazeAt(h) * 1.3, min(veil * 0.75, 1.0)) + glowAt(h) * (seam * (0.45 + 0.35 * fill) + veil * 0.12) * rays;
}`;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const bandColors = new WeakMap<Bands, readonly [Vector3, Vector3, Vector3, Vector3]>();

/** The same blend as `bandGlsl`, on the CPU, written into `out`. */
export function bandAt(bands: Bands, h: number, out: Vector3): Vector3 {
  let colors = bandColors.get(bands);
  if (!colors) bandColors.set(bands, (colors = bands.map(rgb) as [Vector3, Vector3, Vector3, Vector3]));
  const [c0, c1, c2, c3] = colors;
  const [e1, e2, e3] = BAND_EDGES.map(({ at, half }) => smoothstep(at - half, at + half, h));
  return out.copy(c0).lerp(c1, e1 ?? 0).lerp(c2, e2 ?? 0).lerp(c3, e3 ?? 0);
}
