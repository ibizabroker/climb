import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  type Scene,
} from 'three';
import type { Rect } from '../sim/types';
import { BLOOM_LAYER, type Glow } from './glow';
import { COLUMN_WIDTH } from './layout';
import { NEON } from './palette';
import { edges, facets, type EdgeSide } from './terrain-shape';

const glsl = (hex: number) => {
  const c = new Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/** Light from Umbo falls off in hard steps, so it lands on the facets as sharp-edged highlights. */
const UMBO_LIGHT = `
vec3 umboLight(vec3 n, vec3 world, vec3 umbo) {
  vec3 toLight = umbo + vec3(0.0, 0.0, 1.4) - world;
  float d = length(toLight.xy);
  float fall = clamp(1.0 - d / 7.5, 0.0, 1.0);
  float stepped = floor(fall * 4.0) / 4.0;
  return ${glsl(NEON.umboLight)} * max(dot(n, normalize(toLight)), 0.0) * (stepped * stepped * 1.1 + fall * 0.15);
}`;

const FACE_VERTEX = `
attribute float shade;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vShade;
varying vec3 vBary;
attribute vec3 bary;
void main() {
  vNormal = normal;
  vShade = shade;
  vBary = bary;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const FACE_FRAGMENT = `
uniform vec3 umbo;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vShade;
varying vec3 vBary;
${UMBO_LIGHT}
void main() {
  vec3 n = normalize(vNormal);
  float key = max(dot(n, normalize(vec3(-0.35, 0.8, 0.5))), 0.0);
  vec3 colour = mix(${glsl(NEON.terrainDeep)}, ${glsl(NEON.terrainLit)}, 0.05 + key * key * 1.3 + vShade * 0.4);
  vec3 lit = umboLight(n, vWorld, umbo);
  vec3 width = fwidth(vBary);
  vec3 a = smoothstep(vec3(0.0), width * 1.2, vBary);
  float seam = 1.0 - min(min(a.x, a.y), a.z);
  colour += lit + seam * (0.05 + length(lit) * 0.35) * ${glsl(NEON.rimSide)};
  gl_FragColor = vec4(colour, 1.0);
}`;

/** Each rim vertex carries its side and how far across the strip it sits, 0 at the edge. */
const RIM_VERTEX = `
attribute vec2 rim;
varying vec2 vRim;
varying vec3 vWorld;
void main() {
  vRim = rim;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const RIM_FRAGMENT = `
uniform vec3 umbo;
uniform float time;
varying vec2 vRim;
varying vec3 vWorld;
void main() {
  vec3 colour = vRim.x < 0.5 ? ${glsl(NEON.rimTop)} : vRim.x < 1.5 ? ${glsl(NEON.rimSide)} : ${glsl(NEON.rimBottom)};
  float core = 1.0 - step(0.16, vRim.y);
  float glow = pow(1.0 - vRim.y, 3.0) * 0.45;
  float near = clamp(1.0 - length(vWorld.xy - umbo.xy) / 6.0, 0.0, 1.0);
  float pulse = 0.85 + 0.15 * sin(time * 1.7 + vWorld.y * 0.35 + vWorld.x * 0.2);
  gl_FragColor = vec4(colour * (core + glow) * (pulse + near * 0.8), 1.0);
}`;

const RIM_KIND: Readonly<Record<EdgeSide, number>> = { top: 0, left: 1, right: 1, bottom: 2 };
const RIM_DEPTH: Readonly<Record<EdgeSide, number>> = { top: 0.42, left: 0.22, right: 0.22, bottom: 0.18 };
const OUTWARD: Readonly<Record<EdgeSide, readonly [number, number]>> = {
  top: [0, 1],
  bottom: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};
/** Rims overhang their edge by this much, never into a solid's collision. */
const OVERHANG = 0.03;

function faceGeometry(solids: readonly Rect[]): BufferGeometry {
  const { positions, normals, shades } = facets(solids);
  const bary = new Float32Array(positions.length);
  for (let i = 0; i < bary.length; i += 9) bary.set([1, 0, 0, 0, 1, 0, 0, 0, 1], i);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('shade', new Float32BufferAttribute(shades, 1));
  geometry.setAttribute('bary', new Float32BufferAttribute(bary, 3));
  return geometry;
}

function rimGeometry(solids: readonly Rect[]): BufferGeometry {
  const positions: number[] = [];
  const rims: number[] = [];
  for (const { side, from, to } of edges(solids, COLUMN_WIDTH)) {
    const depth = RIM_DEPTH[side];
    const [ox, oy] = OUTWARD[side];
    const outer = (p: readonly [number, number]) => [p[0] + ox * OVERHANG, p[1] + oy * OVERHANG, 0.005];
    const inner = (p: readonly [number, number]) => [p[0] - ox * depth, p[1] - oy * depth, 0.005];
    const [a, b, c, d] = [outer(from), outer(to), inner(to), inner(from)];
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    const k = RIM_KIND[side];
    rims.push(k, 0, k, 0, k, 1, k, 0, k, 1, k, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('rim', new Float32BufferAttribute(rims, 2));
  return geometry;
}

/** Faceted low-poly rock over the collision solids, lit by Umbo, with neon rims along every open edge. */
export function addTerrain(scene: Scene, solids: readonly Rect[], glow: Glow): void {
  const faces = new Mesh(
    faceGeometry(solids),
    new ShaderMaterial({ vertexShader: FACE_VERTEX, fragmentShader: FACE_FRAGMENT, uniforms: { umbo: glow.umbo } }),
  );
  const rims = new Mesh(
    rimGeometry(solids),
    new ShaderMaterial({
      vertexShader: RIM_VERTEX,
      fragmentShader: RIM_FRAGMENT,
      uniforms: { umbo: glow.umbo, time: glow.time },
      blending: AdditiveBlending,
      side: DoubleSide,
      depthWrite: false,
      transparent: true,
    }),
  );
  rims.layers.enable(BLOOM_LAYER);
  scene.add(faces, rims);
}
