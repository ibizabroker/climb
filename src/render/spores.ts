import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, type SharedUniforms } from './glsl';

const COUNT = 90;
/** Seconds a spore glows once it sticks, and how long one drifts before it fades unstuck. */
const STUCK_LIFE = 14;
const FREE_LIFE = 3.5;

const VERTEX = `
attribute float glow;
uniform float pixelRatio;
varying float vGlow;
varying float vY;
void main() {
  vGlow = glow;
  vY = position.y;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = (0.6 + 0.6 * glow) * pixelRatio * 7.0 * 44.0 / -view.z;
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform float span;
varying float vGlow;
varying float vY;
${BANDS_GLSL}
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = dot(q, q) * 4.0;
  float g = max(0.0, 1.0 - r);
  gl_FragColor = vec4(glowAt(clamp(vY / span, 0.0, 1.0)) * (g * g * 0.8 + pow(g, 8.0)) * vGlow, 1.0);
}`;

interface Spore {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  stuck: boolean;
}

export interface Spores {
  readonly points: Points;
  /** Sheds spores from Umbo's cap at `x`, `y` while it moves, `burst` more at once, and moves the rest on. */
  readonly update: (x: number, y: number, speed: number, burst: number, now: number) => void;
}

/** Glowing spores Umbo sheds as it moves. They drift, stick to the rock they touch, and glow there a while. */
export function createSpores(solids: readonly Rect[], uniforms: SharedUniforms, pixelRatio: { value: number }, onStick: (x: number, y: number, now: number) => void): Spores {
  const spores: Spore[] = [];
  const positions = new BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(DynamicDrawUsage);
  const glow = new BufferAttribute(new Float32Array(COUNT), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('glow', glow);
  const points = new Points(geometry, new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { pixelRatio, span: uniforms.span },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  points.frustumCulled = false;
  let last = 0;
  let owed = 0;
  const solidAt = (x: number, y: number) => solids.some((r) => x > r.left && x < r.right && y > r.bottom && y < r.top);

  return {
    points,
    update(x, y, speed, burst, now) {
      const dt = last === 0 ? 0 : Math.min(0.05, now - last);
      last = now;
      owed += Math.min(speed, 12) * dt * 0.9 + burst;
      for (; owed >= 1; owed--) {
        if (spores.length >= COUNT) spores.shift();
        const a = Math.random() * Math.PI * 2;
        spores.push({ x: x + Math.cos(a) * 0.3, y: y + Math.sin(a) * 0.15, vx: Math.cos(a) * 0.9, vy: Math.sin(a) * 0.5 + 0.2, born: now, stuck: false });
      }
      for (let i = spores.length - 1; i >= 0; i--) {
        const s = spores[i];
        if (!s) continue;
        const age = now - s.born;
        if (age > (s.stuck ? STUCK_LIFE : FREE_LIFE)) {
          spores.splice(i, 1);
          continue;
        }
        if (s.stuck) continue;
        s.vx *= 1 - dt * 1.2;
        s.vy = s.vy * (1 - dt * 1.2) - dt * 0.35;
        const nx = s.x + s.vx * dt;
        const ny = s.y + s.vy * dt;
        if (solidAt(nx, ny)) {
          s.stuck = true;
          s.born = now;
          onStick(s.x, s.y, now);
        } else {
          s.x = nx;
          s.y = ny;
        }
      }
      for (let i = 0; i < COUNT; i++) {
        const s = spores[i];
        positions.setXYZ(i, s?.x ?? 0, s?.y ?? -100, 0.02);
        const age = s ? now - s.born : 0;
        glow.setX(i, !s ? 0 : s.stuck ? 1.2 * Math.exp(-age * 0.18) : Math.min(1, age * 4) * (1 - age / FREE_LIFE) * 0.8);
      }
      positions.needsUpdate = true;
      glow.needsUpdate = true;
    },
  };
}
