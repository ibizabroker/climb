/**
 * The lumps of the drawn rock, in GLSL for the terrain shader and in JavaScript for anything that must sit against the
 * rock the terrain draws. Both read the same numbers, so they cannot drift apart.
 */

/** Coarse lumps: noise scale, its middle, and how far they reach on every face, more on walls and undersides. */
const COARSE = { scale: 1.6, mid: 0.4, all: 0.07, notTop: 0.09, under: 0.05 };
/** The high tier's fine lumps, on every face but tops. */
const FINE = { scale: 4.7, mid: 0.5, reach: 0.05 };

const g = (v: number) => v.toFixed(2);

/**
 * `rockLumps` is how far the rock's edge pulls in at `p` (out where negative), with `up` and `down` how much the face
 * points up or down. `rockFineLumps` adds the high tier's fine lumps. Needs `NOISE` before it.
 */
export const ROCK_GLSL = `
float rockLumps(vec2 p, float up, float down) {
  return (vnoise(p * ${g(COARSE.scale)}) - ${g(COARSE.mid)}) * (${g(COARSE.all)} + ${g(COARSE.notTop)} * (1.0 - up) + ${g(COARSE.under)} * down);
}
float rockFineLumps(vec2 p, float up) {
  return (vnoise(p * ${g(FINE.scale)}) - ${g(FINE.mid)}) * ${g(FINE.reach)} * (1.0 - up);
}`;

/** GLSL's `fract`, and `hash12` and `vnoise` from `NOISE`, in single precision so they find the same values the GPU does. */
const f32 = Math.fround;
const fract = (v: number) => f32(v - Math.floor(v));
export function hash12(x: number, y: number): number {
  let a = fract(f32(x * f32(0.1031)));
  let b = fract(f32(y * f32(0.1031)));
  let c = a;
  const dot = f32(f32(a * f32(b + f32(33.33))) + f32(f32(b * f32(c + f32(33.33))) + f32(c * f32(a + f32(33.33)))));
  a = f32(a + dot);
  b = f32(b + dot);
  c = f32(c + dot);
  return fract(f32(f32(a + b) * c));
}
export function vnoise(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((f) => f * f * (3 - 2 * f)) as [number, number];
  const bottom = hash12(i, j) + (hash12(i + 1, j) - hash12(i, j)) * u;
  const top = hash12(i, j + 1) + (hash12(i + 1, j + 1) - hash12(i, j + 1)) * u;
  return bottom + (top - bottom) * v;
}

export function rockLumps(x: number, y: number, up: number, down: number): number {
  return (vnoise(x * COARSE.scale, y * COARSE.scale) - COARSE.mid) * (COARSE.all + COARSE.notTop * (1 - up) + COARSE.under * down);
}
export function rockFineLumps(x: number, y: number, up: number): number {
  return (vnoise(x * FINE.scale, y * FINE.scale) - FINE.mid) * FINE.reach * (1 - up);
}

/**
 * Height of the drawn rock's underside at `x` under a flat ledge bottom at `bottom`, where the face points straight
 * down: the lumps hang up to about 0.15 tiles below the collision edge or lift up to 0.1 above it. `detail` adds the
 * high tier's fine lumps. The lumps change with height too, so this walks down from inside the rock to the first point
 * the shader draws as open air, then narrows in on the edge.
 */
export function undersideAt(x: number, bottom: number, detail: boolean): number {
  const open = (y: number) => bottom - y - rockLumps(x, y, 0, 1) - (detail ? rockFineLumps(x, y, 0) : 0) > 0;
  let [rock, air] = [bottom + 0.15, bottom + 0.15];
  while (!open(air)) [rock, air] = [air, air - 0.01];
  for (let k = 0; k < 16; k++) {
    const mid = (rock + air) / 2;
    if (open(mid)) air = mid;
    else rock = mid;
  }
  return (rock + air) / 2;
}
