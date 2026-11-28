import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, NormalBlending, Points, ShaderMaterial } from 'three';
import { BLOOM_LAYER, type Glow } from './glow';
import { COLUMN_WIDTH } from './layout';
import { NEON } from './palette';
import { seeded } from './seeded';

interface Field {
  readonly count: number;
  readonly x: readonly [number, number];
  readonly z: readonly [number, number];
  /** Tall enough to cover the view at the deepest z. Points wrap inside it around the camera. */
  readonly window: number;
  /** Size in tiles. */
  readonly size: readonly [number, number];
  /** Rise speed in tiles per second. */
  readonly rise: readonly [number, number];
  readonly seed: number;
  readonly colours: readonly number[];
  /** Additive sparks sum where they overlap. Scenery motes blend over instead, so no overlap leaves their palette. */
  readonly additive: boolean;
}

const VERTEX = `
uniform float time;
uniform float cameraY;
uniform vec3 umbo;
uniform float pointScale;
uniform float window;
attribute vec4 seed;
attribute vec3 color;
varying vec3 vColor;
varying float vBright;
void main() {
  float low = cameraY - window * 0.5;
  float y = low + mod(position.y + time * seed.x - low, window);
  vec3 world = vec3(position.x + sin(time * 0.6 + seed.y * 6.2831) * 0.4, y, position.z);
  vec4 view = modelViewMatrix * vec4(world, 1.0);
  float twinkle = pow(0.5 + 0.5 * sin(time * (1.3 + seed.x * 2.0) + seed.y * 40.0), 3.0);
  float near = clamp(1.0 - length(world.xy - umbo.xy) / 4.0, 0.0, 1.0);
  vColor = color;
  vBright = 0.35 + twinkle * 0.9 + near * 1.5;
  gl_PointSize = seed.z * (1.0 + near) * pointScale * projectionMatrix[1][1] / -view.z;
  gl_Position = projectionMatrix * view;
}`;

/** A four-point star with a hard-edged core. */
const FRAGMENT = `
varying vec3 vColor;
varying float vBright;
void main() {
  vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
  float rays = max(1.0 - (p.x + p.y * 7.0), 1.0 - (p.y + p.x * 7.0));
  float core = 1.0 - step(0.22, p.x + p.y);
  float s = max(rays, core);
  if (s <= 0.0) discard;
#ifdef ADDITIVE
  gl_FragColor = vec4(vColor * s * vBright, 1.0);
#else
  gl_FragColor = vec4(vColor, min(s * vBright, 1.0));
#endif
}`;

/** Umbo's light, dimmed. Only the column's sparks use it: in the scenery it would match Umbo's own colours. */
const UMBO_TINT = new Color(NEON.umboLight).multiplyScalar(0.7).getHex();
const SCENERY_COLOURS = [NEON.cyan, NEON.magenta];

function field(spec: Field, glow: Glow): Points {
  const random = seeded(spec.seed);
  const positions: number[] = [];
  const seeds: number[] = [];
  const colors: number[] = [];
  const palette = spec.colours.map((hex) => new Color(hex));
  const between = ([a, b]: readonly [number, number]) => a + random() * (b - a);
  for (let i = 0; i < spec.count; i++) {
    positions.push(between(spec.x), random() * spec.window, between(spec.z));
    seeds.push(between(spec.rise), random(), between(spec.size), 0);
    const colour = palette[Math.floor(random() * palette.length)]!;
    colors.push(colour.r, colour.g, colour.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 4));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const points = new Points(
    geometry,
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...glow, window: { value: spec.window } },
      blending: spec.additive ? AdditiveBlending : NormalBlending,
      defines: spec.additive ? { ADDITIVE: '' } : {},
      transparent: true,
      depthWrite: false,
    }),
  );
  points.frustumCulled = false;
  return points;
}

/** Slow motes drifting up through the scenery on every depth. */
export function createMotes(count: number, glow: Glow): Points {
  const half = 70;
  return field(
    { count, x: [COLUMN_WIDTH / 2 - half, COLUMN_WIDTH / 2 + half], z: [-6, -45], window: 100, size: [0.25, 0.6], rise: [0.2, 0.8], seed: 21, colours: SCENERY_COLOURS, additive: false },
    glow,
  );
}

/** Sparks in the column, just behind the play plane, that flare as Umbo passes. */
export function createSparks(count: number, glow: Glow): Points {
  const points = field(
    { count, x: [0, COLUMN_WIDTH], z: [-0.4, -3], window: 50, size: [0.18, 0.42], rise: [0.3, 1.2], seed: 22, colours: [...SCENERY_COLOURS, UMBO_TINT], additive: true },
    glow,
  );
  points.layers.enable(BLOOM_LAYER);
  return points;
}
