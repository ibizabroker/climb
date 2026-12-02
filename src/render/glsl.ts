import { Vector3, Vector4 } from 'three';
import type { BandRole, BandSet } from './bands';
import { MARKS } from './wake';

/** A hex colour as raw sRGB, for shaders that write display colours directly. */
export function rgb(hex: number): Vector3 {
  return new Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

/** A band set as uniforms: a material that includes `BANDS_GLSL` binds these through `bandUniforms`. */
export interface BandUniforms {
  /** Heights in tiles where each of the three handovers starts. */
  readonly bandLow: { value: Vector3 };
  /** Heights in tiles where each of the three handovers ends. */
  readonly bandHigh: { value: Vector3 };
  /** Camera height in tiles the aurora's hem is placed from. */
  readonly auroraAt: { value: number };
  /** 1 where the set's second band holds the aurora, 0 for a set with none. */
  readonly auroraAmount: { value: number };
  /** Each role's colour per band, bottom to top, as raw sRGB. */
  readonly skyBand: { value: Vector3[] };
  readonly hazeBand: { value: Vector3[] };
  readonly glowBand: { value: Vector3[] };
  readonly mistBand: { value: Vector3[] };
}

export const bandUniforms = ({ bandLow, bandHigh, auroraAt, auroraAmount, skyBand, hazeBand, glowBand, mistBand }: BandUniforms): BandUniforms => ({
  bandLow,
  bandHigh,
  auroraAt,
  auroraAmount,
  skyBand,
  hazeBand,
  glowBand,
  mistBand,
});

/** Umbo's light colour, which a lit lantern and its light share: mint means Umbo's, or usable by Umbo. */
export const MINT_GLSL = `const vec3 MINT = vec3(${[...rgb(0x52ffc6).toArray()].map((v) => v.toFixed(3)).join(', ')});`;

/**
 * How wide, in tiles, the light a lantern pours down is at `below` tiles under its pods. The lantern draws the lit haze
 * and the terrain draws the pool where it lands, so both read this one width.
 */
export const LAMP_CONE_GLSL = `float lampConeWidth(float below) { return 0.225 + 0.38 * max(below, 0.0); }`;

/** The most lit lanterns whose light the terrain's rim reads: the nearest ones. */
export const LAMPS = 2;

/** Uniforms every style material shares, updated once per frame by the stage. */
export interface SharedUniforms extends BandUniforms {
  /** Seconds since the page loaded. */
  readonly time: { value: number };
  /** Where Umbo is: x and y in tiles at its chest, z how strongly its presence wakes the world. */
  readonly light: { value: Vector3 };
  /** The lit lanterns that light the rock: x and y in tiles at the cap, z how strongly. A lamp with z 0 is off. */
  readonly lamps: { value: Vector3[] };
  /** How many of `lamps` are on, the first ones: the terrain skips its lamp loop when none is. */
  readonly lampCount: { value: number };
  /** Height in tiles of the view's centre. */
  readonly camera: { value: number };
  /** The wake's marks that can light the view this frame, the first `markCount` of them, the `markRings` with a running ring first. */
  readonly marks: { value: Vector4[] };
  readonly markCount: { value: number };
  readonly markRings: { value: number };
  /** 0 with scenery beside the column, 1 when the column spans the screen (`columnFill` in layout.ts). */
  readonly columnFill: { value: number };
}

export function sharedUniforms(bands: BandSet): SharedUniforms {
  return {
    time: { value: 0 },
    light: { value: new Vector3(0, -100, 0) },
    lamps: { value: Array.from({ length: LAMPS }, () => new Vector3(0, -100, 0)) },
    lampCount: { value: 0 },
    camera: { value: 0 },
    bandLow: { value: new Vector3(...bands.edges.map(({ at, half }) => at - half)) },
    bandHigh: { value: new Vector3(...bands.edges.map(({ at, half }) => at + half)) },
    auroraAt: { value: bands.aurora ?? 0 },
    auroraAmount: { value: bands.aurora === null ? 0 : 1 },
    skyBand: { value: bands.colors.sky.map(rgb) },
    hazeBand: { value: bands.colors.haze.map(rgb) },
    glowBand: { value: bands.colors.glow.map(rgb) },
    mistBand: { value: bands.colors.mist.map(rgb) },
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

const EDGE_AXES = ['x', 'y', 'z'] as const;

export const bandEdgeGlsl = (edge: 0 | 1 | 2) => `smoothstep(bandLow.${EDGE_AXES[edge]}, bandHigh.${EDGE_AXES[edge]}, h)`;

const BAND_ROLES = ['sky', 'haze', 'glow', 'mist'] as const satisfies readonly BandRole[];

/** A GLSL function `vec3 <role>At(float h)` that blends the role's band colours at height `h` in tiles. */
function bandGlsl(role: BandRole): string {
  const [e1, e2, e3] = ([0, 1, 2] as const).map(bandEdgeGlsl);
  const c = (k: number) => `${role}Band[${k}]`;
  return `
uniform vec3 ${role}Band[4];
vec3 ${role}At(float h) {
  return mix(mix(mix(${c(0)}, ${c(1)}, ${e1}), ${c(2)}, ${e2}), ${c(3)}, ${e3});
}`;
}

/**
 * Every band as a GLSL function: skyAt, hazeAt, glowAt, mistAt. Also `seenHeight(y, z)`: the height on the column
 * that shares a screen row with height `y` at depth `z`. Deep layers that take their band from it change band on the
 * same screen row as the column, instead of showing the next band's colours far below it.
 */
export const BANDS_GLSL = [
  `uniform vec3 bandLow;
uniform vec3 bandHigh;
uniform float auroraAt;
uniform float auroraAmount;
float seenHeight(float y, float z) {
  return cameraPosition.y + (y - cameraPosition.y) * cameraPosition.z / (cameraPosition.z - z);
}`,
  ...BAND_ROLES.map(bandGlsl),
].join('\n');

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
  float violet = ${bandEdgeGlsl(0)} * (1.0 - ${bandEdgeGlsl(1)}) * amount * auroraAmount;
  if (violet < 0.002) return color;
  float d = cameraPosition.z;
  float across = (world.x - cameraPosition.x) * d / (d - z);
  float up = seenHeight(world.y, z) - cameraPosition.y - mix(7.0, 3.0, fill) + 0.1 * (cameraPosition.y - auroraAt);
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

/** The same blend as `<role>At` in `BANDS_GLSL`, on the CPU, written into `out`. `colors` is one role's uniform value. */
export function bandAt(colors: readonly Vector3[], h: number, bands: BandSet, out: Vector3): Vector3 {
  const [c0, c1, c2, c3] = colors;
  const [e1, e2, e3] = bands.edges.map(({ at, half }) => smoothstep(at - half, at + half, h));
  return out.copy(c0!).lerp(c1!, e1 ?? 0).lerp(c2!, e2 ?? 0).lerp(c3!, e3 ?? 0);
}
