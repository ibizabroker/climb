import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import type { Rect } from '../sim/types';
import { seeded } from './fungi';
import { BANDS_GLSL, bandUniforms, type SharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';

/** Width of a moth's sprite in tiles; its open wings span about seven tenths of it. */
const SIZE = 1.0;
/** Fading dots a fleeing moth leaves behind it, and how many seconds of its flight they span. */
const TRAIL = 3;
const TRAIL_SPAN = 0.22;

const VERTEX = `
attribute vec4 moth;
attribute vec2 pose;
uniform float pointScale;
uniform float veiled;
varying float vOpen;
varying float vAlarm;
varying float vHue;
varying float vY;
varying float vTrail;
varying float vPx;
varying vec2 vTurn;
void main() {
  vAlarm = moth.y;
  vHue = moth.z;
  vY = position.y;
  vTrail = pose.y;
  vOpen = mix(0.9, 0.12 + 0.88 * (0.5 + 0.5 * cos(moth.x)), moth.w);
  vTurn = vec2(cos(pose.x), sin(pose.x));
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vPx = (pose.y > 0.0 ? 0.3 : ${SIZE.toFixed(2)} - 0.4 * veiled) * pointScale / -view.z;
  gl_PointSize = vPx;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform float veiled;
varying float vOpen;
varying float vAlarm;
varying float vHue;
varying float vY;
varying float vTrail;
varying float vPx;
varying vec2 vTurn;
${BANDS_GLSL}
void main() {
  vec2 q = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float h = vY;
  vec3 color = mix(glowAt(h), hazeAt(h) * 1.8, vHue);
  if (vTrail > 0.0) {
    float g = max(0.0, 1.0 - dot(q, q) * 4.0);
    gl_FragColor = vec4(color * g * g * vTrail, 1.0);
    return;
  }
  // In the veil a moth is small and dim: a pale one on the light skin looks like Umbo.
  q = mat2(vTurn.x, -vTurn.y, vTurn.y, vTurn.x) * q;
  float px = 1.0 / vPx;
  // Seen from behind: the wings fold toward the body as they beat, so x past the body shrinks with the opening.
  vec2 w = vec2((abs(q.x) - 0.025) / vOpen, q.y);
  // Forewings taper to a point out at the tip, swept a little up; hindwings are small and round beneath them.
  vec2 f = w - vec2(0.2, 0.06);
  f = vec2(f.x * 0.97 + f.y * 0.26, f.y * 0.97 - f.x * 0.26);
  float fore = length(f / vec2(0.21, 0.12 - 0.05 * clamp(f.x / 0.21, -1.0, 1.0)));
  float hind = length((w - vec2(0.1, -0.08)) / vec2(0.1, 0.085));
  float edge = 1.4 * px / max(vOpen, 0.3) / 0.1;
  float wing = smoothstep(1.0 + edge * 0.5, 1.0 - edge * 0.5, min(fore, hind)) * step(0.0, abs(q.x) - 0.01);
  float rim = smoothstep(0.45, 0.95, min(fore, hind));
  float eye = smoothstep(0.32, 0.12, length(f / vec2(0.21, 0.12) - vec2(0.2, 0.05)));
  vec2 b = q / vec2(max(0.028, 0.6 * px), 0.13);
  float body = smoothstep(1.0, 0.4, length(b - vec2(0.0, 0.05)));
  vec2 a = vec2(abs(q.x), q.y - 0.14);
  float antenna = step(0.0, a.y) * step(a.y, 0.1) * smoothstep(px, 0.0, abs(a.x - a.y * 0.7)) * 0.5;
  float halo = 0.06 * exp(-dot(q, q) * 24.0);
  float light = wing * (0.22 + 0.45 * rim + 0.7 * eye) * (1.0 + 0.4 * (1.0 - vOpen)) + body * 1.1 + antenna + halo;
  gl_FragColor = vec4(color * light * (1.0 + 0.6 * vAlarm) * (1.0 - 0.65 * veiled), 1.0);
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
 * Spore moths: a few small glowing moths that flutter in lazy loops in the air behind the ledges, beating their wings
 * as they climb and gliding as they sink. When Umbo comes close they scatter, beating hard and shedding a short trail
 * of light, then drift home. They draw before the terrain, so a ledge always covers them.
 */
export function createMoths(count: number, solids: readonly Rect[], height: number, uniforms: SharedUniforms, pointScale: { value: number }): Moths {
  const random = seeded(11);
  const inRock = (x: number, y: number) => solids.some((r) => x > r.left - 1 && x < r.right + 1 && y > r.bottom - 1 && y < r.top + 1);
  // Per moth: home x, y, then x, y, vx, vy, wander phase, alarm from 0 to 1, wingbeat phase, and lean.
  const STRIDE = 10;
  const state = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 20 && (tries === 0 || inRock(x, y)); tries++) {
      x = 2 + random() * (COLUMN_WIDTH - 4);
      y = 6 + ((i + random()) / count) * (height - 10);
    }
    state.set([x, y, x, y, 0, 0, random() * 6.28, 0, random() * 6.28, 0], i * STRIDE);
  }
  // The moths first, then each moth's trail dots.
  const vertices = count * (1 + TRAIL);
  const positions = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage);
  const looks = new BufferAttribute(new Float32Array(vertices * 4), 4).setUsage(DynamicDrawUsage);
  const poses = new BufferAttribute(new Float32Array(vertices * 2), 2).setUsage(DynamicDrawUsage);
  for (let i = 0; i < count; i++) {
    const hue = random() * 0.6;
    looks.setZ(i, hue);
    for (let k = 0; k < TRAIL; k++) looks.setZ(count + i * TRAIL + k, hue);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('moth', looks);
  geometry.setAttribute('pose', poses);
  const points = new Points(geometry, new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { pointScale, veiled: uniforms.veiled, ...bandUniforms(uniforms) },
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
        const o = i * STRIDE;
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
        // The wingbeat runs on its own clock, so a change of pace never jumps the wings.
        const beat = ((state[o + 8] ?? 0) + dt * (11 + 22 * alarm)) % (Math.PI * 2);
        const lean = (state[o + 9] ?? 0) + (Math.max(-0.5, Math.min(0.5, -vx * 0.14)) - (state[o + 9] ?? 0)) * Math.min(1, dt * 6);
        state[o + 8] = beat;
        state[o + 9] = lean;
        positions.setXYZ(i, x, y, -1.2);
        looks.setX(i, beat);
        looks.setY(i, alarm);
        looks.setW(i, Math.min(1, Math.max(alarm * 2, 0.2 + vy * 1.6)));
        poses.setX(i, lean);
        const trail = alarm * Math.min(1, Math.hypot(vx, vy) / 3) * 0.45;
        for (let k = 1; k <= TRAIL; k++) {
          const j = count + i * TRAIL + k - 1;
          const back = (TRAIL_SPAN * k) / TRAIL;
          positions.setXYZ(j, x - vx * back, trail > 0.01 ? y - vy * back : -100, -1.2);
          poses.setY(j, Math.max(1e-3, trail * (1 - k / (TRAIL + 1))));
        }
      }
      positions.needsUpdate = true;
      looks.needsUpdate = true;
      poses.needsUpdate = true;
    },
  };
}
