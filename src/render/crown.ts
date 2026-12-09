import { Mesh, PlaneGeometry, ShaderMaterial, type Object3D } from 'three';
import type { Vec2 } from '../sim/types';
import { rgb } from './glsl';
import { ACTOR_LAYER } from './stage';

/** The quad, in tiles, with its base `FOOT` over the bottom edge. */
const WIDTH = 2.6;
const HEIGHT = 1.8;
const FOOT = 0.4;

const VERTEX = `
varying vec2 vAt;
void main() {
  vAt = vec2((uv.x - 0.5) * ${WIDTH.toFixed(2)}, uv.y * ${HEIGHT.toFixed(2)} - ${FOOT.toFixed(2)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// The torn edge of the giant's veil: a ring seen from a little above, with five points that lean out and curl. `near`
// draws the half in front of Umbo, and the other mesh the half behind him.
const FRAGMENT = `
uniform vec3 mint;
uniform float near;
uniform float lit;
uniform float time;
varying vec2 vAt;
const vec2 RING = vec2(0.64, 0.12);
void main() {
  vec2 p = vAt - vec2(0.0, 0.13);
  float aa = max(fwidth(p.y), 1e-4);
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = -1.5708 + 1.25664 * float(i);
    float front = step(sin(a), 0.0);
    if (front != near) continue;
    vec2 root = vec2(cos(a), sin(a)) * RING;
    float tall = 0.6 + 0.06 * sin(float(i) * 2.4);
    float s = clamp((p.y - root.y) / tall, -0.2, 1.0);
    float bend = root.x * (0.3 * s * s) + 0.03 * sin(s * 6.0 + float(i) * 2.0);
    float wide = (0.1 + 0.14 * abs(sin(a))) * pow(max(1.0 - s, 0.0), 0.75);
    float off = p.x - root.x - bend;
    float point = smoothstep(aa, -aa, abs(off) - wide) * step(p.y, root.y + tall) * step(root.y - 0.02, p.y);
    float shade = 0.62 + 0.3 * s + 0.16 * smoothstep(-wide, wide, off) - 0.12 * smoothstep(0.05, 0.0, abs(off) / max(wide, 0.01) - 0.08);
    color = mix(color, mix(vec3(0.5, 0.36, 0.52), vec3(1.0, 0.93, 0.8), shade * mix(0.55, 1.0, near)), point);
    alpha = max(alpha, point);
  }
  // The band that joins the points.
  float across = clamp(p.x / RING.x, -1.0, 1.0);
  float curve = RING.y * sqrt(1.0 - across * across) * mix(1.0, -1.0, near);
  float up = p.y - curve;
  float inside = smoothstep(aa, -aa, abs(p.x) - RING.x);
  float band = inside * smoothstep(-aa, aa, up + 0.03) * smoothstep(aa, -aa, up - 0.13 - 0.025 * sin(p.x * 19.0));
  color = mix(color, mix(vec3(0.5, 0.36, 0.52), vec3(1.0, 0.93, 0.8), mix(0.15, 0.6, near)), band * (1.0 - 0.4 * alpha));
  alpha = max(alpha, band);
  // Mint round the base, because Umbo can use it.
  float breath = 0.8 + 0.2 * sin(time * 1.9);
  float line = inside * exp(-pow((up + 0.035) / 0.026, 2.0));
  float halo = near * 0.3 * exp(-dot(p * vec2(1.5, 3.2), p * vec2(1.5, 3.2)) * 1.6) * (1.0 - alpha);
  color = mix(color, mint, line) * alpha + mint * line * (1.0 - alpha);
  gl_FragColor = vec4(color * (1.0 + 0.35 * max(lit - 1.0, 0.0)) + mint * halo * breath * lit, max(alpha, line));
}`;

export interface Crown {
  readonly objects: readonly Object3D[];
  /** Draws the ring with its base at `at`. `lit` is the mint's strength, 1 at rest. `worn` brings its near half in front of Umbo, which would hide his face on the ledge. */
  readonly draw: (at: Vec2, scale: number, tilt: number, lit: number, worn: boolean) => void;
}

/** The ring on top of the last giant, in two halves that his cap can sit between. */
export function createCrown(time: { value: number }): Crown {
  const lit = { value: 1 };
  const geometry = new PlaneGeometry(WIDTH, HEIGHT).translate(0, HEIGHT / 2 - FOOT, 0);
  const halves = [0, 1].map((near) => {
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { mint: { value: rgb(0x52ffc6) }, near: { value: near }, lit, time },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = near ? 'crown-near' : 'crown-far';
    mesh.layers.enable(ACTOR_LAYER);
    return mesh;
  });
  return {
    objects: halves,
    draw({ x, y }, scale, tilt, strength, worn) {
      lit.value = strength;
      for (const [near, half] of halves.entries()) {
        half.position.set(x, y, near && worn ? 0.015 : 0.0072 + near * 0.0003);
        half.scale.setScalar(scale);
        half.rotation.z = tilt;
      }
    },
  };
}
