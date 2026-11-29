import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import { UMBO } from '../art/umbo/spec';
import { BANDS_GLSL, rgb, type SharedUniforms } from './glsl';
import type { Moment } from './moments';

const VERTEX = `
attribute vec3 puff;
uniform float pointScale;
varying float vGlow;
varying float vKind;
varying float vY;
void main() {
  vGlow = puff.x;
  vKind = puff.z;
  vY = position.y;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(1.5, puff.y * pointScale / -view.z);
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform float span;
uniform vec3 spot;
varying float vGlow;
varying float vKind;
varying float vY;
${BANDS_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float g = max(0.0, 1.0 - dot(q, q) * 4.0);
  float cap = step(0.5, vKind) * step(vKind, 1.5);
  float cloud = step(1.5, vKind);
  vec3 color = mix(glowAt(clamp(vY / span, 0.0, 1.0)), spot, cap);
  float shape = mix(g * g * 0.8 + pow(g, 10.0) * 0.9, g * g * 0.2, cloud);
  gl_FragColor = vec4(color * shape * vGlow, 1.0);
}`;

/** Per spore: x, y, vx, vy, birth time, lifetime, size in tiles, and its kind. */
const STRIDE = 8;
/** How fast a fresh spore slows, per second, and how fast it rises once slowed, in tiles per second. */
const DRAG = 3.2;
const LIFT = 0.6;
/** Kinds of spore: a bright one tinted by the height band, one shaken from Umbo's cap in its spots' colour, and a faint cloud. */
const SPORE = 0;
const CAP = 1;
const CLOUD = 2;
/** Depth between the terrain and Umbo, so the spores glow over the rock but never over Umbo. */
const UNDER_UMBO = 0.005;
/** Seconds the cap spots stay bright after a jump or a kick. */
const SPARK_DECAY = 0.22;

export interface Puffs {
  readonly points: Points;
  /** Answers one of Umbo's moments with a puff of spores, and with the cap spots brightening on a jump or kick. */
  readonly react: (moment: Moment, now: number) => void;
  /** Moves the spores on. Call once per rendered frame. */
  readonly update: (now: number) => void;
}

/**
 * Spores the world puffs where Umbo lands, and the few its cap shakes loose when it jumps or kicks off a wall. A
 * fixed pool of `count` spores, the oldest reused first, so it allocates nothing per frame and costs one draw call.
 */
export function createPuffs(count: number, uniforms: SharedUniforms, pointScale: { value: number }, setSpark: (amount: number) => void): Puffs {
  const state = new Float32Array(count * STRIDE);
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const looks = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('puff', looks);
  const points = new Points(geometry, new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { pointScale, span: uniforms.span, spot: { value: rgb(Number.parseInt(UMBO.palettes.cap.spot.slice(1), 16)) } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  points.frustumCulled = false;
  let next = 0;
  let last = 0;
  let spark = { at: -Infinity, peak: 0 };

  const emit = (x: number, y: number, vx: number, vy: number, now: number, life: number, size: number, kind: number) => {
    state.set([x, y, vx, vy, now, life, size, kind], next * STRIDE);
    next = (next + 1) % count;
  };

  /** A puff off the ground at `x`, `y`, `impact` from 0 for a hop to 1 for a long fall. */
  const puff = (x: number, y: number, impact: number, now: number) => {
    const speed = 0.9 + impact * 2.6;
    for (let i = Math.round(4 + impact * 14); i > 0; i--) {
      const out = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.65);
      emit(x + out * 0.25, y + 0.04, out * speed, 0.3 + Math.random() * speed * 0.4, now, 1.3 + Math.random() * 1.2 + impact, 0.14 + Math.random() * 0.1, SPORE);
    }
    for (let i = Math.round(1 + impact * 5); i > 0; i--) {
      const out = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);
      emit(x + out * 0.5, y + 0.15, out * speed * 0.4, 0.2 + Math.random() * 0.3, now, 0.9 + Math.random() * 0.6 + impact * 0.5, 0.5 + Math.random() * 0.4 + impact * 0.4, CLOUD);
    }
  };

  const shake = (x: number, y: number, n: number, vx: number, now: number) => {
    for (let i = 0; i < n; i++) {
      emit(x + (Math.random() - 0.5) * 0.3, y, vx + (Math.random() - 0.5) * 1.2, -0.3 - Math.random() * 0.6, now, 0.9 + Math.random() * 0.6, 0.1 + Math.random() * 0.06, CAP);
    }
  };

  return {
    points,
    react(moment, now) {
      switch (moment.kind) {
        case 'land':
          puff(moment.x, moment.y, Math.min(1, moment.fall / 8), now);
          return;
        case 'jump':
          shake(moment.x, moment.y + 0.85, 2, 0, now);
          spark = { at: now, peak: 0.9 };
          return;
        case 'wallKick':
          puff(moment.x, moment.y, 0, now);
          shake(moment.x, moment.y + 0.4, 2, -moment.side * 0.8, now);
          spark = { at: now, peak: 1.3 };
      }
    },
    update(now) {
      const dt = last === 0 ? 0 : Math.min(0.05, now - last);
      last = now;
      const drag = Math.exp(-DRAG * dt);
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        const age = now - (state[o + 4] ?? 0);
        const life = state[o + 5] ?? 0;
        if (life === 0 || age > life) {
          positions.setXYZ(i, 0, -100, 0);
          looks.setXYZ(i, 0, 0, 0);
          continue;
        }
        const vx = (state[o + 2] ?? 0) * drag;
        const vy = (state[o + 3] ?? 0) * drag + LIFT * (1 - drag);
        const x = (state[o] ?? 0) + vx * dt + Math.sin(now * 1.7 + i) * 0.05 * dt;
        const y = (state[o + 1] ?? 0) + vy * dt;
        state[o] = x;
        state[o + 1] = y;
        state[o + 2] = vx;
        state[o + 3] = vy;
        const t = age / life;
        positions.setXYZ(i, x, y, UNDER_UMBO);
        looks.setXYZ(i, Math.min(1, age * 12) * (1 - t) * (1 - t), state[o + 6] ?? 0, state[o + 7] ?? 0);
      }
      positions.needsUpdate = true;
      looks.needsUpdate = true;
      setSpark(spark.peak * Math.exp(-(now - spark.at) / SPARK_DECAY));
    },
  };
}
