import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import type { Glow } from './glow';
import { NEON } from './palette';

const REACH = 8;
const LIGHT = new Color(NEON.umboLight);

const VERTEX = `
uniform vec3 umbo;
varying vec2 vOffset;
void main() {
  vOffset = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(umbo.xy + position.xy, position.z, 1.0);
}`;

/**
 * A soft core, hard-edged rings of falling light, and a triangle lattice on the back wall that only Umbo's light
 * shows. Line families run at 0, 60 and 120 degrees in world space, so the lattice stays put as Umbo moves.
 */
const FRAGMENT = `
uniform vec3 umbo;
varying vec2 vOffset;
float lattice(vec2 p, vec2 dir) {
  float u = dot(p, dir) / 1.6;
  float d = abs(fract(u) - 0.5);
  return 1.0 - smoothstep(0.0, fwidth(u) * 1.2, 0.5 - d);
}
void main() {
  float d = length(vOffset);
  float fall = clamp(1.0 - d / ${REACH.toFixed(1)}, 0.0, 1.0);
  float stepped = floor(fall * 4.0) / 4.0;
  vec2 p = umbo.xy + vOffset;
  float grid = max(max(lattice(p, vec2(0.0, 1.0)), lattice(p, vec2(0.866, 0.5))), lattice(p, vec2(-0.866, 0.5)));
  float core = exp(-d * d * 0.9);
  float light = core * 0.55 + stepped * stepped * 0.16 + grid * stepped * 0.4;
  gl_FragColor = vec4(vec3(${LIGHT.r.toFixed(4)}, ${LIGHT.g.toFixed(4)}, ${LIGHT.b.toFixed(4)}) * light, 1.0);
}`;

/** The light Umbo throws on the wall behind it. It follows Umbo through the shared `umbo` uniform. */
export function createUmboLight(glow: Glow): Mesh {
  const r = REACH;
  const z = -0.02;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([-r, -r, z, r, -r, z, r, r, z, -r, -r, z, r, r, z, -r, r, z], 3),
  );
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { umbo: glow.umbo },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}
