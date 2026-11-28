import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial } from 'three';
import { seeded } from './forest';
import { rgb, type SharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';

const VERTEX = `
attribute vec4 mote;
uniform float time;
uniform float camera;
uniform float pixelRatio;
varying float vGlow;
void main() {
  vec3 p = position;
  p.x += sin(time * 0.3 * mote.y + mote.x) * 1.2;
  float span = 50.0 + abs(p.z) * 1.4;
  p.y = mod(p.y * span + time * mote.y - camera + span * 0.5, span) + camera - span * 0.5;
  vGlow = mote.w * (0.55 + 0.45 * sin(time * (1.0 + mote.y) + mote.x * 3.0));
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = mote.z * pixelRatio * 150.0 / -view.z;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform vec3 color;
varying float vGlow;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = dot(q, q) * 4.0;
  float glow = max(0.0, 1.0 - r);
  gl_FragColor = vec4(color * glow * glow * vGlow, 1.0);
}`;

export interface MoteField {
  readonly count: number;
  readonly near: number;
  readonly far: number;
  readonly seed: number;
}

/** Glowing motes that drift upwards through the view forever, wrapped around the camera so they cost no per-frame work. */
export function motes(field: MoteField, uniforms: SharedUniforms, pixelRatio: { value: number }): Points {
  const random = seeded(field.seed);
  const positions: number[] = [];
  const motes: number[] = [];
  for (let i = 0; i < field.count; i++) {
    const z = field.far + random() * (field.near - field.far);
    const halfWidth = 30 + Math.abs(z) * 0.9;
    positions.push(COLUMN_WIDTH / 2 + (random() - 0.5) * 2 * halfWidth, random(), z);
    motes.push(random() * 6.28, 0.15 + random() * 0.5, 0.6 + random() * 1.4, 0.35 + random() * 0.65);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('mote', new Float32BufferAttribute(motes, 4));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { time: uniforms.time, camera: uniforms.camera, pixelRatio, color: { value: rgb(0x9fd8d0) } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return points;
}
