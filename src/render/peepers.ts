import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import type { Rect, Vec2 } from '../sim/types';
import { seeded } from './fungi';
import { BANDS_GLSL, rgb, type SharedUniforms } from './glsl';
import { TERRAIN_COLOR } from './terrain';

const SIZE = 0.85;

const VERTEX = `
attribute vec3 peeper;
uniform float pointScale;
varying vec3 vPeeper;
varying float vY;
void main() {
  vPeeper = peeper;
  vY = position.y;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = ${SIZE.toFixed(2)} * pointScale / -view.z;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform float span;
uniform vec3 base;
varying vec3 vPeeper;
varying float vY;
${BANDS_GLSL}
void main() {
  vec2 q = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float e = length(q / vec2(0.3, 0.26));
  float alpha = smoothstep(1.0, 0.85, e);
  if (alpha <= 0.0) discard;
  float h = clamp(vY / span, 0.0, 1.0);
  vec3 glow = glowAt(h);
  vec2 eye = vec2(abs(q.x - 0.05 * vPeeper.z) - 0.1, (q.y + 0.03) / max(vPeeper.y, 0.05));
  float eyes = smoothstep(0.065, 0.035, length(eye));
  float gills = smoothstep(0.65, 0.98, e) * smoothstep(0.05, -0.2, q.y);
  vec3 color = base * 2.0 + hazeAt(h) * 0.22 + glow * (gills * 0.55 + eyes * 1.3) * vPeeper.x;
  gl_FragColor = vec4(color, alpha);
}`;

/** GLSL's `fract`, `hash12` and `vnoise` from `NOISE` in single precision, so the CPU finds the same lumps the terrain draws. */
const f32 = Math.fround;
const fract = (v: number) => f32(v - Math.floor(v));
function hash12(x: number, y: number): number {
  let a = fract(f32(x * f32(0.1031)));
  let b = fract(f32(y * f32(0.1031)));
  let c = a;
  const dot = f32(f32(a * f32(b + f32(33.33))) + f32(f32(b * f32(c + f32(33.33))) + f32(c * f32(a + f32(33.33)))));
  a = f32(a + dot);
  b = f32(b + dot);
  c = f32(c + dot);
  return fract(f32(f32(a + b) * c));
}
function vnoise(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((f) => f * f * (3 - 2 * f)) as [number, number];
  const bottom = hash12(i, j) + (hash12(i + 1, j) - hash12(i, j)) * u;
  const top = hash12(i, j + 1) + (hash12(i + 1, j + 1) - hash12(i, j + 1)) * u;
  return bottom + (top - bottom) * v;
}

/**
 * Height of the drawn rock's underside at `x` under a flat ledge bottom at `bottom`: the terrain shader's lumps, which
 * hang up to about 0.15 tiles below the collision edge or lift up to 0.1 above it. `detail` adds the high tier's fine lumps.
 */
export function undersideAt(x: number, bottom: number, detail: boolean): number {
  let y = bottom;
  for (let k = 0; k < 4; k++) {
    const fine = detail ? (vnoise(x * 4.7, y * 4.7) - 0.5) * 0.05 : 0;
    y = bottom - (vnoise(x * 1.6, y * 1.6) - 0.4) * 0.21 - fine;
  }
  return y;
}

/** Where peepers live: under ledges with open air below, never on the floor or under a wall, spread evenly up the climb. */
export function peeperSites(solids: readonly Rect[], count: number, seed: number): Vec2[] {
  const random = seeded(seed);
  const open = (x: number, y: number) => !solids.some((r) => x > r.left && x < r.right && y > r.bottom && y < r.top);
  const ledges = solids.filter((r) => r.bottom > 2 && r.top - r.bottom <= 2 && r.right - r.left >= 2);
  const sites = ledges.map((r) => ({ x: plainSpot(r.left + 0.6, r.right - 0.6, random()), y: r.bottom }));
  const free = sites.filter(({ x, y }) => open(x, y - 0.6) && open(x - 0.3, y - 0.3) && open(x + 0.3, y - 0.3)).sort((a, b) => a.y - b.y);
  const picked = Math.min(count, free.length);
  return Array.from({ length: picked }, (_, i) => free[Math.floor(((i + 0.5) * free.length) / picked)] as Vec2);
}

/**
 * The terrain hangs a glowing cup or a beaded thread from about two in three of the 1/2.6-tile cells along each
 * underside. A spot between `left` and `right` at the middle of a bare cell, chosen by `pick` from 0 to 1, keeps them
 * off the peeper's eyes; the middle of the range when there is none.
 */
function plainSpot(left: number, right: number, pick: number): number {
  const plain: number[] = [];
  for (let n = Math.ceil(left * 2.6 - 0.5); (n + 0.5) / 2.6 <= right; n++) {
    const kind = hash12(n, 7);
    if (kind >= 0.22 && kind < 0.55) plain.push((n + 0.5) / 2.6);
  }
  return plain[Math.floor(pick * plain.length)] ?? (left + right) / 2;
}

/** Tiles from Umbo inside which a peeper hides, and seconds it waits after Umbo leaves before it peeks, then before it comes all the way out. */
const SHY = 2.6;
const WAIT = 2.2;
const PEEK = 1.4;
/** The body's half height and the eyes' depth below its middle, in tiles, from the fragment shader's ellipse and eye rows. */
const HALF = 0.26 * SIZE;
const EYES = 0.03 * SIZE + 0.065 * SIZE;

export interface Peepers {
  readonly points: Points;
  /** Hides the peepers near Umbo at `x`, `y` and lets the rest peek out. Call once per rendered frame. */
  readonly update: (x: number, y: number, now: number) => void;
}

/**
 * Where a peeper's middle sits under a ledge bottom at `y`: hidden with its whole body up in the rock, peeking with
 * only its eyes out, and all the way out with its eyes and the bottom of its body hanging below. Measured against the
 * drawn underside's lumps across the body, so no sliver shows while it hides and its eyes always clear the rock.
 */
export function peeperStops(x: number, y: number, detail: boolean): { hidden: number; peek: number; out: number } {
  let high = -Infinity;
  let low = Infinity;
  for (let dx = -0.25; dx <= 0.25; dx += 0.05) {
    const rock = undersideAt(x + dx, y, detail);
    high = Math.max(high, rock);
    if (Math.abs(dx) < 0.15) low = Math.min(low, rock);
  }
  return { hidden: high + HALF + 0.06, peek: low + EYES - 0.07, out: low + EYES - 0.16 };
}

/**
 * Peepers: tiny shy cap-creatures living under the ledges. They hang out below a ledge's underside, blinking and
 * watching Umbo, and pull up into it when Umbo comes close. Once Umbo has gone they peek out eyes first, then come
 * all the way out. They draw before the terrain, so the ledge itself hides them.
 */
export function createPeepers(sites: readonly Vec2[], detail: boolean, uniforms: SharedUniforms, pointScale: { value: number }): Peepers {
  const count = sites.length;
  // Per peeper: how far out (0 hidden, 1 all the way), when Umbo last scared it, its blink phase, where it looks,
  // then its hidden, peeking and out heights.
  const STRIDE = 7;
  const state = new Float32Array(count * STRIDE);
  sites.forEach(({ x, y }, i) => {
    const stops = peeperStops(x, y, detail);
    state.set([1, -Infinity, i * 2.39, 0, stops.hidden, stops.peek, stops.out], i * STRIDE);
  });
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const looks = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('peeper', looks);
  const points = new Points(geometry, new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { pointScale, span: uniforms.span, base: { value: rgb(TERRAIN_COLOR) } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }));
  points.frustumCulled = false;
  points.renderOrder = -1;
  let last = 0;

  return {
    points,
    update(ux, uy, now) {
      const dt = last === 0 ? 0 : Math.min(0.05, now - last);
      last = now;
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        const x = sites[i]?.x ?? 0;
        const y = sites[i]?.y ?? 0;
        const dx = ux - x;
        const far = Math.hypot(dx, uy - y);
        if (far < SHY) state[o + 1] = now;
        const out = state[o] ?? 0;
        const phase = state[o + 2] ?? 0;
        const hidden = state[o + 4] ?? 0;
        const peek = state[o + 5] ?? 0;
        const low = state[o + 6] ?? 0;
        const since = now - (state[o + 1] ?? 0) - (phase % 1.5);
        const target = since > WAIT + PEEK ? 1 : since > WAIT ? (hidden - peek) / (hidden - low) : 0;
        const next = out + (target - out) * (1 - Math.exp(-dt * (target < out ? 14 : 2.2)));
        state[o] = next;
        // It watches Umbo when Umbo is near enough to matter, and glances about when not.
        const gaze = far < 9 ? Math.max(-1, Math.min(1, dx / 3)) : Math.sin(now * 0.4 + phase * 3) > 0.6 ? Math.sign(Math.sin(now * 0.13 + phase)) : 0;
        const look = (state[o + 3] ?? 0) + (gaze - (state[o + 3] ?? 0)) * Math.min(1, dt * 8);
        state[o + 3] = look;
        const blink = Math.sin(now * 0.7 + phase) > 0.985 ? 0.1 : 1;
        positions.setXYZ(i, x + Math.sin(now * 0.5 + phase) * 0.03, hidden + (low - hidden) * next, -0.02);
        looks.setXYZ(i, Math.min(1, next * 1.6), blink, look);
      }
      positions.needsUpdate = true;
      looks.needsUpdate = true;
    },
  };
}
