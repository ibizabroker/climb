import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import type { Rect, Vec2 } from '../sim/types';
import { seeded } from './fungi';
import { BANDS_GLSL, rgb, type SharedUniforms } from './glsl';
import { TERRAIN_COLOR } from './terrain';

const SIZE = 0.7;

const VERTEX = `
attribute vec2 peeper;
uniform float pointScale;
varying vec2 vPeeper;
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
varying vec2 vPeeper;
varying float vY;
${BANDS_GLSL}
void main() {
  vec2 q = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float e = length(q / vec2(0.3, 0.26));
  float alpha = smoothstep(1.0, 0.85, e);
  if (alpha <= 0.0) discard;
  float h = clamp(vY / span, 0.0, 1.0);
  vec3 glow = glowAt(h);
  vec2 eye = vec2(abs(q.x) - 0.1, (q.y + 0.03) / max(vPeeper.y, 0.05));
  float eyes = smoothstep(0.065, 0.035, length(eye));
  float gills = smoothstep(0.65, 0.98, e) * smoothstep(0.05, -0.2, q.y);
  vec3 color = base * 2.0 + hazeAt(h) * 0.22 + glow * (gills * 0.55 + eyes * 1.3) * vPeeper.x;
  gl_FragColor = vec4(color, alpha);
}`;

/** Tiles from Umbo inside which a peeper hides, and seconds it waits after Umbo leaves before it peeks again. */
const SHY = 2.6;
const WAIT = 2.2;

/** GLSL's `fract` and `hash12` from `NOISE` in single precision, so the CPU finds the same fungi the terrain draws. */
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

export interface Peepers {
  readonly points: Points;
  /** Hides the peepers near Umbo at `x`, `y` and lets the rest peek out. Call once per rendered frame. */
  readonly update: (x: number, y: number, now: number) => void;
}

/**
 * Peepers: tiny shy cap-creatures living under the ledges. They hang out below a ledge's underside, blinking, and
 * pull up into it when Umbo comes close. They draw before the terrain, so the ledge itself hides them.
 */
export function createPeepers(sites: readonly Vec2[], uniforms: SharedUniforms, pointScale: { value: number }): Peepers {
  const count = sites.length;
  // Per peeper: how far out from 0 to 1, when Umbo last scared it, and its blink phase.
  const state = new Float32Array(count * 3);
  sites.forEach((_, i) => state.set([1, -Infinity, i * 2.39], i * 3));
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const looks = new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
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
        const o = i * 3;
        const x = sites[i]?.x ?? 0;
        const y = sites[i]?.y ?? 0;
        if (Math.hypot(x - ux, y - uy) < SHY) state[o + 1] = now;
        const out = state[o] ?? 0;
        const phase = state[o + 2] ?? 0;
        const target = now - (state[o + 1] ?? 0) > WAIT + (phase % 1.5) ? 1 : 0;
        const next = out + (target - out) * (1 - Math.exp(-dt * (target < out ? 14 : 1.4)));
        state[o] = next;
        const blink = Math.sin(now * 0.7 + phase) > 0.985 ? 0.1 : 1;
        positions.setXYZ(i, x + Math.sin(now * 0.5 + phase) * 0.03, y + SIZE * 0.32 - next * SIZE * 0.5, -0.02);
        looks.setXY(i, next * next, blink);
      }
      positions.needsUpdate = true;
      looks.needsUpdate = true;
    },
  };
}
