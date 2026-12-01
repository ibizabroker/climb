import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import type { Hazard } from '../level/entities';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, bandUniforms, type SharedUniforms } from './glsl';

/** How far every spine reaches out of its face, in tiles: exactly the sim's deadly reach (the tile minus its 0.15 inset), so a graze that looks safe is safe. Spines vary in lean and width, never in height. */
const REACH = 0.85;
const SPINES_PER_TILE = 3;
const SPINE_HALF_WIDTH = 0.17;
const LEAN = 0.3;

interface Direction {
  readonly dx: number;
  readonly dy: number;
}

/** The faces a spine can grow from, in the order they are tried: the floor under the tile, the ceiling over it, then the walls. */
const FACES: readonly Direction[] = [
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
  { dx: -1, dy: 0 },
  { dx: 1, dy: 0 },
];

const covers = (solids: readonly Rect[], x: number, y: number) =>
  solids.some((s) => x > s.left && x < s.right && y > s.bottom && y < s.top);

/** The way a tile's spines point: away from the first neighbouring solid face, up when it has none. */
export function growthDirection(solids: readonly Rect[], tx: number, ty: number): Direction {
  for (const face of FACES) {
    if (covers(solids, tx + 0.5 - face.dx, ty + 0.5 - face.dy)) return face;
  }
  return { dx: 0, dy: 1 };
}

/** A fixed pseudo-random 0..1 for a tile and a spine, so the same level always grows the same thorns. */
function hash(tx: number, ty: number, k: number): number {
  const s = Math.sin(tx * 127.1 + ty * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

const VERTEX = `
attribute vec3 bary;
varying vec3 vBary;
varying float vY;
varying float vPhase;
void main() {
  vBary = bary;
  vY = position.y;
  vPhase = position.x * 2.3 + position.y * 1.7;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform float time;
varying vec3 vBary;
varying float vY;
varying float vPhase;
${BANDS_GLSL}
void main() {
  float side = min(vBary.y, vBary.z);
  float rim = 1.0 - smoothstep(0.0, max(0.24, 2.5 * fwidth(side)), side);
  rim *= 0.7 + 0.3 * vBary.x;
  float pulse = 0.78 + 0.22 * sin(time * 1.6 + vPhase);
  vec3 chitin = vec3(0.022, 0.028, 0.038) + glowAt(vY) * 0.03 * vBary.x;
  gl_FragColor = vec4(chitin + glowAt(vY) * rim * 0.7 * pulse, 1.0);
}`;

type Point = readonly [number, number];

/** One spine, in tiles: its tip, and the two corners of its base. Its rim runs along the two sides that meet at the tip. */
export interface Spine {
  readonly tip: Point;
  readonly left: Point;
  readonly right: Point;
}

/** Spines of each thorn tile of every bed. Each spine is a triangle with a leaning tip. */
export function spines(hazards: readonly Hazard[], solids: readonly Rect[]): Spine[] {
  const out: Spine[] = [];
  for (const { rect } of hazards) {
    for (let tx = Math.floor(rect.left); tx < Math.ceil(rect.right); tx++) {
      for (let ty = Math.floor(rect.bottom); ty < Math.ceil(rect.top); ty++) {
        const { dx, dy } = growthDirection(solids, tx, ty);
        const baseX = tx + 0.5 - dx * 0.5;
        const baseY = ty + 0.5 - dy * 0.5;
        for (let k = 0; k < SPINES_PER_TILE; k++) {
          const across = (k - (SPINES_PER_TILE - 1) / 2) * 0.32 + (hash(tx, ty, k) - 0.5) * 0.06;
          const halfWidth = SPINE_HALF_WIDTH * (0.8 + 0.4 * hash(tx, ty, k + 10));
          const lean = (hash(tx, ty, k + 20) - 0.5) * LEAN;
          const point = (u: number, v: number): Point => [baseX + dx * v - dy * u, baseY + dy * v + dx * u];
          out.push({ tip: point(across + lean, REACH), left: point(across - halfWidth, -0.02), right: point(across + halfWidth, -0.02) });
        }
      }
    }
  }
  return out;
}

/** All spines as one mesh. */
function spineGeometry(hazards: readonly Hazard[], solids: readonly Rect[]): BufferGeometry {
  const positions: number[] = [];
  const bary: number[] = [];
  for (const { tip, left, right } of spines(hazards, solids)) {
    positions.push(...tip, 0.02, ...left, 0.02, ...right, 0.02);
    bary.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('bary', new Float32BufferAttribute(bary, 3));
  return geometry;
}

/**
 * The level's thorns: near-black chitin spines that grow from the nearest solid face, edged by a thin rim in the
 * height band's glow colour that pulses faintly. One mesh, one draw call, no new hue.
 */
export function createThorns(hazards: readonly Hazard[], solids: readonly Rect[], uniforms: SharedUniforms): Mesh {
  const mesh = new Mesh(
    spineGeometry(hazards, solids),
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { time: uniforms.time, ...bandUniforms(uniforms) },
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.name = 'thorns';
  mesh.frustumCulled = false;
  return mesh;
}
