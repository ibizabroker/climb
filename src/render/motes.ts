import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial } from 'three';
import { seeded } from './fungi';
import { BANDS_GLSL, type SharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';

const VERTEX = `
attribute vec4 mote;
uniform float time;
uniform float camera;
uniform float pixelRatio;
uniform float size;
uniform vec3 light;
uniform float span;
varying float vGlow;
varying vec3 vColor;
${BANDS_GLSL}
void main() {
  vec3 p = position;
  p.x += sin(time * 0.3 * mote.y + mote.x) * 1.2;
  float span = 50.0 + abs(p.z) * 1.4;
  p.y = mod(p.y * span + time * mote.y - camera + span * 0.5, span) + camera - span * 0.5;
  vGlow = mote.w * (0.55 + 0.45 * sin(time * (1.0 + mote.y) + mote.x * 3.0));
  vColor = glowAt(clamp(p.y / span, 0.0, 1.0));
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  // Spores near Umbo on screen wake: they brighten and swell as it passes.
  vec4 umbo = projectionMatrix * viewMatrix * vec4(light.xy, 0.0, 1.0);
  vec2 apart = (gl_Position.xy / gl_Position.w - umbo.xy / umbo.w) * vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0);
  float wake = exp(-dot(apart, apart) * 60.0) * light.z;
  vGlow *= 1.0 + wake * 3.0;
  gl_PointSize = mote.z * size * pixelRatio * 150.0 / -view.z * (1.0 + wake * 0.8);
}`;

const FRAGMENT = `
uniform float size;
varying float vGlow;
varying vec3 vColor;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = dot(q, q) * 4.0;
  float glow = max(0.0, 1.0 - r);
  // Swollen spores are out of focus: a flat soft disc, dimmer the larger it is.
  float shape = size > 1.5 ? smoothstep(1.0, 0.55, r) * 2.5 / size : glow * glow;
  gl_FragColor = vec4(vColor * 0.8 * shape * vGlow, 1.0);
}`;

export interface MoteField {
  readonly count: number;
  readonly near: number;
  readonly far: number;
  readonly seed: number;
  /** Scales every spore, so spores near the camera can swell into soft out-of-focus discs. */
  readonly size?: number;
}

/** Glowing spores that drift upwards through the view forever, wrapped around the camera so they cost no per-frame work. */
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
    uniforms: { size: { value: field.size ?? 1 }, time: uniforms.time, camera: uniforms.camera, pixelRatio, light: uniforms.light, span: uniforms.span },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return points;
}
