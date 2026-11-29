import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import type { Rect } from '../sim/types';
import { seeded } from './fungi';
import { BANDS_GLSL, type SharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';

const VERTEX = `
attribute vec3 moth;
uniform float pointScale;
uniform float time;
varying float vFlap;
varying float vAlarm;
varying float vHue;
varying float vY;
void main() {
  vAlarm = moth.y;
  vHue = moth.z;
  vY = position.y;
  vFlap = abs(sin(time * (5.0 + moth.y * 13.0) + moth.x));
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = 0.75 * pointScale / -view.z;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform float span;
varying float vFlap;
varying float vAlarm;
varying float vHue;
varying float vY;
${BANDS_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  vec2 wing = vec2(abs(q.x) - 0.1 - 0.12 * vFlap, q.y + 0.04 * (1.0 - vFlap));
  float w = smoothstep(1.0, 0.4, length(wing / vec2(0.05 + 0.09 * vFlap, 0.16)));
  float body = smoothstep(1.0, 0.3, length(q / vec2(0.035, 0.09)));
  float h = clamp(vY / span, 0.0, 1.0);
  vec3 color = mix(glowAt(h), hazeAt(h) * 1.8, vHue);
  gl_FragColor = vec4(color * (w * 0.5 + body * 1.1) * (1.0 + 0.6 * vAlarm), 1.0);
}`;

/** Tiles from Umbo inside which a moth takes fright, and how hard it flies off. */
const FRIGHT = 3.2;
const FLEE = 16;

export interface Moths {
  readonly points: Points;
  /** Moves the moths on, away from Umbo at `x`, `y`. Call once per rendered frame. */
  readonly update: (x: number, y: number, now: number) => void;
}

/**
 * Spore moths: a few soft lights that flutter in lazy loops in the air behind the ledges and scatter when Umbo
 * comes close, then drift home. They draw before the terrain, so a ledge always covers them.
 */
export function createMoths(count: number, solids: readonly Rect[], height: number, uniforms: SharedUniforms, pointScale: { value: number }): Moths {
  const random = seeded(11);
  const inRock = (x: number, y: number) => solids.some((r) => x > r.left - 1 && x < r.right + 1 && y > r.bottom - 1 && y < r.top + 1);
  // Per moth: home x, y, then x, y, vx, vy, phase, and alarm from 0 to 1.
  const state = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 20 && (tries === 0 || inRock(x, y)); tries++) {
      x = 2 + random() * (COLUMN_WIDTH - 4);
      y = 6 + ((i + random()) / count) * (height - 10);
    }
    state.set([x, y, x, y, 0, 0, random() * 6.28, 0], i * 8);
  }
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const looks = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  for (let i = 0; i < count; i++) looks.setXYZ(i, state[i * 8 + 6] ?? 0, 0, random() * 0.6);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('moth', looks);
  const points = new Points(geometry, new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { pointScale, time: uniforms.time, span: uniforms.span },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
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
        const o = i * 8;
        const phase = state[o + 6] ?? 0;
        const x = state[o + 2] ?? 0;
        const y = state[o + 3] ?? 0;
        const tx = (state[o] ?? 0) + Math.sin(now * 0.23 + phase) * 1.8;
        const ty = (state[o + 1] ?? 0) + Math.sin(now * 0.37 + phase * 1.7) * 0.9;
        let ax = (tx - x) * 0.7 - (state[o + 4] ?? 0) * 1.1;
        let ay = (ty - y) * 0.7 - (state[o + 5] ?? 0) * 1.1;
        const dx = x - ux;
        const dy = y - uy;
        const d = Math.hypot(dx, dy);
        let alarm = (state[o + 7] ?? 0) * Math.exp(-dt * 0.6);
        if (d < FRIGHT) {
          const push = FLEE * (1 - d / FRIGHT);
          ax += (dx / (d || 1)) * push;
          ay += (dy / (d || 1)) * push + push * 0.4;
          alarm = Math.max(alarm, 1 - d / FRIGHT);
        }
        const vx = (state[o + 4] ?? 0) + ax * dt;
        const vy = (state[o + 5] ?? 0) + ay * dt;
        state[o + 2] = x + vx * dt;
        state[o + 3] = y + vy * dt;
        state[o + 4] = vx;
        state[o + 5] = vy;
        state[o + 7] = alarm;
        positions.setXYZ(i, x, y, -1.2);
        looks.setY(i, alarm);
      }
      positions.needsUpdate = true;
      looks.needsUpdate = true;
    },
  };
}
