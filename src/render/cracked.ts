import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { HiddenPlatform } from '../level/entities';
import { PLAYER_BODY } from '../sim/player';
import type { RunState } from '../sim/run-types';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, bandUniforms, NOISE, rgb, type SharedUniforms } from './glsl';
import { SICK_RED } from './shadow';
import { TERRAIN_COLOR } from './terrain';

type Point = readonly [number, number];

/** Tiles between the middles of neighbouring shards, before each is pushed off its place: in a ledge or a thin wall, and in a big block, where small ones would be more crack than rock. */
const SHARD = 0.78;
const BIG_SHARD = 1.15;
/** How much is broken off each corner that stands in the open, in tiles. */
const CHIP = 0.16;
/** Seconds the shards fly once the rock is gone. */
const BURST_SECONDS = 0.5;
/** A `brokenAt` for rock that stands. */
const WHOLE = -1;

/** A fixed pseudo-random 0..1 for a point, so the same rock always cracks the same way. */
function hash(x: number, y: number, k: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** The part of a convex polygon that is nearer `a` than `b`. */
function nearer(polygon: readonly Point[], a: Point, b: Point): Point[] {
  const side = ([x, y]: Point) => (x - (a[0] + b[0]) / 2) * (b[0] - a[0]) + (y - (a[1] + b[1]) / 2) * (b[1] - a[1]);
  return polygon.flatMap((p, i) => {
    const q = polygon[(i + 1) % polygon.length]!;
    const [sp, sq] = [side(p), side(q)];
    const cut: Point[] = sp < 0 !== sq < 0 ? [[p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)]] : [];
    return sp < 0 ? [p, ...cut] : cut;
  });
}

/** The shards `rect` is cracked into. Together they fill it, less the corners `open` says stand in the open, so the rock looks as solid as it is. */
function shardsOf({ left, right, bottom, top }: Rect, open: (x: number, y: number) => boolean): Point[][] {
  const size = Math.min(right - left, top - bottom) < 3 ? SHARD : BIG_SHARD;
  const columns = Math.max(2, Math.round((right - left) / size));
  const rows = Math.max(2, Math.round((top - bottom) / size));
  const width = (right - left) / columns;
  const height = (top - bottom) / rows;
  const middles = Array.from({ length: columns * rows }, (_, n): Point => {
    const x = left + width * ((n % columns) + 0.5);
    const y = bottom + height * (Math.floor(n / columns) + 0.5);
    return [x + (hash(x, y, 1) - 0.5) * 0.8 * width, y + (hash(x, y, 2) - 0.5) * 0.8 * height];
  });
  const corners: Point[] = [[left, bottom], [right, bottom], [right, top], [left, top]];
  const whole = corners.flatMap(([x, y], i): Point[] => {
    const dx = x === left ? 1 : -1;
    const dy = y === bottom ? 1 : -1;
    if (!open(x - dx * 0.05, y + dy * 0.05) || !open(x + dx * 0.05, y - dy * 0.05)) return [[x, y]];
    const cut = CHIP * (0.6 + 0.8 * hash(x, y, 4));
    const ends: [Point, Point] = [[x + dx * CHIP, y], [x, y + dy * cut]];
    return i % 2 === 0 ? [ends[1], ends[0]] : ends;
  });
  return middles
    .map((a) => middles.reduce((shard, b) => (a === b || Math.hypot(a[0] - b[0], a[1] - b[1]) > 4 * size ? shard : nearer(shard, a, b)), whole))
    .filter((shard) => shard.length > 2);
}

const VERTEX = `
uniform float now;
attribute vec2 middle;
attribute vec2 rock;
attribute vec3 edge;
attribute float brokenAt;
varying vec2 vAt;
varying vec2 vWorld;
varying vec3 vEdge;
varying float vAge;
${NOISE}
void main() {
  vAt = position.xy;
  vEdge = edge;
  vAge = brokenAt < 0.0 ? -1.0 : (now - brokenAt) / ${BURST_SECONDS.toFixed(2)};
  vec2 at = position.xy;
  if (vAge >= 1.0) at = vec2(0.0, -1000.0);
  else if (vAge >= 0.0) {
    // Already apart and small on the first frame, so no shard looks like a place to stand.
    float seed = hash12(middle * 7.3);
    float turn = (seed - 0.5) * 9.0 * vAge;
    vec2 off = (at - middle) * 0.55 * (1.0 - vAge * vAge);
    off = vec2(off.x * cos(turn) - off.y * sin(turn), off.x * sin(turn) + off.y * cos(turn));
    vec2 way = normalize(middle - rock + vec2(hash12(middle.yx * 5.1) - 0.5, seed - 0.3));
    at = middle + off + way * (0.2 + (1.0 + seed) * (1.0 - (1.0 - vAge) * (1.0 - vAge))) - vec2(0.0, 1.6 * vAge * vAge);
  }
  vWorld = at;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0);
}`;

const FRAGMENT = `
uniform float now;
uniform vec3 red;
uniform vec3 base;
uniform vec3 shadow;
varying vec2 vAt;
varying vec2 vWorld;
// x is tiles in from the shard's edge, y half the width of the crack there or 0 at the open air, z tiles below the rock's open top.
varying vec3 vEdge;
varying float vAge;
${NOISE}
${BANDS_GLSL}
void main() {
  float px = fwidth(vEdge.x);
  bool flying = vAge >= 0.0;
  float width = flying ? 0.06 : vEdge.y;
  // Chipped where it meets the air, and least on top, where Umbo stands.
  float chip = width > 0.0 ? -1.0 : vnoise(vAt * 5.0) * mix(0.03, 0.09, smoothstep(0.05, 0.2, vEdge.z));
  float crack = width > 0.0 ? 1.0 - smoothstep(width - px * 0.5, width + px, vEdge.x + (vnoise(vAt * 9.0) - 0.5) * 0.05) : 0.0;
  float bleed = width > 0.0 ? exp(-max(vEdge.x - width, 0.0) * 13.0) : 0.0;
  vec2 off = vWorld - shadow.xy;
  float near = shadow.z * exp(-dot(off, off) * 0.12);
  float beat = flying ? 1.0 : 0.86 + 0.08 * sin(now * 2.2 + vAt.x * 0.5 + vAt.y * 0.4) + 0.3 * near;
  vec3 haze = hazeAt(vWorld.y);
  float air = width > 0.0 ? 0.0 : 1.0;
  vec3 color = base * (0.8 + 0.4 * vnoise(vAt * 1.7)) + haze * (0.32 * exp(-pow(vEdge.z * 5.0, 2.0)) + 0.14 * air * exp(-(vEdge.x - chip) * 16.0));
  color += red * bleed * (0.22 + 0.3 * near);
  gl_FragColor = vec4(mix(color, red * beat, crack), smoothstep(chip - px, chip + px, vEdge.x));
}`;

/** Every shard of `platforms` as a fan of triangles, one per edge. `firsts` is where each platform's vertices start, and where the last's end. */
function buildShards(platforms: readonly HiddenPlatform[], solids: readonly Rect[]) {
  const position: number[] = [];
  const middle: number[] = [];
  const rock: number[] = [];
  const edge: number[] = [];
  const firsts = [0];
  for (const { rect } of platforms) {
    const touching = solids.filter((s) => s.left <= rect.right && s.right >= rect.left && s.bottom <= rect.top && s.top >= rect.bottom);
    const inRock = (x: number, y: number) =>
      (x > rect.left && x < rect.right && y > rect.bottom && y < rect.top) || touching.some((s) => x > s.left && x < s.right && y > s.bottom && y < s.top);
    const lipped = !inRock((rect.left + rect.right) / 2, rect.top + 0.05);
    for (const shard of shardsOf(rect, (x, y) => !inRock(x, y))) {
      const cx = shard.reduce((sum, [x]) => sum + x, 0) / shard.length;
      const cy = shard.reduce((sum, [, y]) => sum + y, 0) / shard.length;
      shard.forEach(([x0, y0], i) => {
        const [x1, y1] = shard[(i + 1) % shard.length]!;
        const length = Math.hypot(x1 - x0, y1 - y0);
        if (length < 1e-6) return;
        const [nx, ny] = [(y1 - y0) / length, (x0 - x1) / length];
        const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
        // Both shards of a crack round its middle to the same place, so its two halves match.
        const width = inRock(mx + nx * CHIP, my + ny * CHIP) ? 0.03 + 0.045 * hash(Math.round(mx * 64), Math.round(my * 64), 3) : 0;
        const inner = (mx - cx) * nx + (my - cy) * ny;
        position.push(cx, cy, 0, x0, y0, 0, x1, y1, 0);
        for (const [depth, y] of [[inner, cy], [0, y0], [0, y1]] as const) {
          edge.push(depth, width, lipped ? rect.top - y : 9);
          middle.push(cx, cy);
          rock.push((rect.left + rect.right) / 2, (rect.bottom + rect.top) / 2);
        }
      });
    }
    firsts.push(position.length / 3);
  }
  const brokenAt = new BufferAttribute(new Float32Array(position.length / 3).fill(WHOLE), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('middle', new BufferAttribute(new Float32Array(middle), 2));
  geometry.setAttribute('rock', new BufferAttribute(new Float32Array(rock), 2));
  geometry.setAttribute('edge', new BufferAttribute(new Float32Array(edge), 3));
  geometry.setAttribute('brokenAt', brokenAt);
  return { geometry, brokenAt, firsts };
}

/**
 * Cracked rock: dark shards that fit together, with sick red light in the cracks between them and where they meet plain
 * rock. The cracks brighten as the shadow comes near, and its touch bursts the rock into those same shards. It is all
 * one mesh, and it is no part of the terrain, so a break rebakes nothing.
 */
export function createCracked(platforms: readonly HiddenPlatform[], solids: readonly Rect[], uniforms: SharedUniforms) {
  const { geometry, brokenAt, firsts } = buildShards(platforms, solids);
  const now = { value: 0 };
  const shadow = { value: new Vector3() };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { now, shadow, red: { value: rgb(SICK_RED) }, base: { value: rgb(TERRAIN_COLOR) }, ...bandUniforms(uniforms) },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'cracked-rock';
  mesh.position.z = 0.002;
  mesh.frustumCulled = false;
  const broken = platforms.map(() => false);
  return {
    mesh,
    /** Draws the rock as `run` has it. `seconds` times the burst. */
    frame({ sick }: RunState, seconds: number) {
      now.value = seconds;
      const at = sick?.path[0];
      if (at) shadow.value.set(at.x, at.y + PLAYER_BODY.height / 2, 1);
      else shadow.value.z = 0;
      platforms.forEach(({ index }, k) => {
        const gone = sick?.woken[index] ?? false;
        if (gone === broken[k]) return;
        broken[k] = gone;
        brokenAt.array.fill(gone ? seconds : WHOLE, firsts[k], firsts[k + 1]);
        brokenAt.needsUpdate = true;
      });
    },
  };
}
