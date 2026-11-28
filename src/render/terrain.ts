import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  type Scene,
} from 'three';
import type { Rect } from '../sim/types';
import type { Glow } from './glow';
import { NEON } from './palette';
import { facets } from './terrain-shape';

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

/** Faceted low-poly rock over the collision solids, lit by Umbo. */
export function addTerrain(scene: Scene, solids: readonly Rect[], glow: Glow): void {
  const faces = new Mesh(
    faceGeometry(solids),
    new ShaderMaterial({ vertexShader: FACE_VERTEX, fragmentShader: FACE_FRAGMENT, uniforms: { umbo: glow.umbo } }),
  );
  scene.add(faces);
}
