import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import type { Lantern } from '../level/entities';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, bandUniforms, LAMPS, rgb, type SharedUniforms } from './glsl';
import { TERRAIN_COLOR } from './terrain';

/** Umbo's light colour, which a lit lantern shares: mint means Umbo's, or usable by Umbo. */
const MINT = 0x52ffc6;
/** The lantern is drawn at this many tiles per unit of its own drawing, so the pods are big enough to read at a glance. */
const SCALE = 1.5;
/** Where a lit lantern lights the rock from, in tiles from its base: the big pod. */
const LIGHT_DX = 0.6 * SCALE;
const LIGHT_DY = 2 * SCALE;
/** The quad around a lantern, in tiles from its base: the stalk, the arch, the pods, and the halo's reach. */
const HALF_WIDTH = 1.9 * SCALE;
const HEIGHT = 3.4 * SCALE;
/** The drawing, in its own units from the base: the arch's centre and radius, the stalk's root, and each pod's top and size. */
const ARC = { x: 0.2, y: 1.9 };
const RADIUS = 0.7;
const ROOT = -0.5;
const PODS = [
  { dx: 0.34, dy: 0.61, size: 0.19 },
  { dx: 0.62, dy: 0.34, size: 0.145 },
  { dx: 0.17, dy: 0.68, size: 0.12 },
] as const;
const glsl = (v: number) => v.toFixed(3);
/** The stalk's half-width at its root and how far it wobbles, and the arch line's half-width, in the drawing's units. */
const STALK = 0.085;
const WOBBLE = 0.03;
const ARC_LINE = 0.05;

/** The lantern's drawn shape in tiles from its base, which the sim's touch reach must match. */
export function drawnLantern(): Rect {
  const pods = PODS.map(({ dx, dy, size }) => ({ x: ARC.x + dx, y: ARC.y + dy, size }));
  return {
    left: (ROOT - STALK - WOBBLE) * SCALE,
    bottom: 0,
    right: Math.max(...pods.map(({ x, size }) => x + size)) * SCALE,
    top: Math.max(ARC.y + RADIUS + ARC_LINE, ...pods.map(({ y }) => y)) * SCALE,
  };
}
/** Lit amount gained per second, and how long the bloom's flash takes to die away. */
const BLOOM_RATE = 2.2;
const FLASH_SECONDS = 1.4;

const VERTEX = `
attribute vec2 corner;
attribute vec2 state;
attribute float seed;
varying vec2 vQ;
varying vec2 vState;
varying float vSeed;
varying float vH;
void main() {
  vQ = corner;
  vState = state;
  vSeed = seed;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vH = world.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

// A pod-lamp: a thin stalk that rises at the left of the base and arches over to the right, with three teardrop pods
// hanging from the arch on threads. It has no dome and no spots, so it cannot read as another Umbo. Unlit the pods are
// dark with a gleam of haze on one side. Lit they glow mint and pour a cone of light down onto the ledge.
const FRAGMENT = `
uniform float time;
uniform vec3 base;
varying vec2 vQ;
varying vec2 vState;
varying float vSeed;
varying float vH;
${BANDS_GLSL}
const vec3 MINT = vec3(${[...rgb(MINT).toArray()].map((v) => v.toFixed(3)).join(', ')});
const vec2 ARC = vec2(${glsl(ARC.x)}, ${glsl(ARC.y)});
const float RADIUS = ${glsl(RADIUS)};
const float ROOT = ${glsl(ROOT)};
float line(float d, float w, float aa) {
  return 1.0 - smoothstep(w - aa, w + aa, d);
}
// A teardrop pod hanging from its top at top: round at the bottom, narrowing to the thread above.
float pod(vec2 p, vec2 top, float size, float aa) {
  vec2 c = p - (top - vec2(0.0, size * 1.5));
  float narrow = mix(0.45, 1.0, smoothstep(-size * 1.4, size * 0.4, -c.y));
  float e = length(vec2(c.x / (size * narrow), c.y / (size * 1.5)));
  return 1.0 - smoothstep(1.0 - aa / size, 1.0 + aa / size, e);
}
void main() {
  float lit = vState.x;
  float flash = vState.y;
  vec2 u = vQ / ${SCALE.toFixed(2)};
  float aa = max(fwidth(u.y), 1e-4);
  float breathe = 0.9 + 0.1 * sin(time * 1.3 + vSeed);
  float sway = sin(time * 0.7 + vSeed) * 0.025;
  vec2 p = vec2(u.x - sway * smoothstep(1.0, 2.6, u.y), u.y);
  float wobble = ${glsl(WOBBLE)} * sin(p.y * 3.1 + vSeed);
  vec2 q = p - ARC;
  float rise = line(abs(p.x - ROOT - wobble * smoothstep(0.0, 1.0, p.y)), mix(${glsl(STALK)}, 0.05, smoothstep(0.0, 1.9, p.y)), aa) * step(-aa, p.y) * step(p.y, ARC.y);
  float arc = line(abs(length(q) - RADIUS), ${glsl(ARC_LINE)} * (1.0 - 0.3 * clamp(q.x / RADIUS, 0.0, 1.0)), aa) * step(0.0, q.y) * step(q.x, RADIUS * 0.9);
  float stem = max(rise, arc);
  vec2 padA = ARC + vec2(${glsl(PODS[0].dx)}, ${glsl(PODS[0].dy)});
  vec2 padB = ARC + vec2(${glsl(PODS[1].dx)}, ${glsl(PODS[1].dy)});
  vec2 padC = ARC + vec2(${glsl(PODS[2].dx)}, ${glsl(PODS[2].dy)});
  float threadA = line(abs(p.x - padA.x), 0.018, aa) * step(padA.y - 0.18, p.y) * step(p.y, padA.y);
  float threadB = line(abs(p.x - padB.x), 0.018, aa) * step(padB.y - 0.42, p.y) * step(p.y, padB.y);
  float threadC = line(abs(p.x - padC.x), 0.018, aa) * step(padC.y - 0.5, p.y) * step(p.y, padC.y);
  float podA = pod(p, padA, ${glsl(PODS[0].size)}, aa);
  float podB = pod(p, padB, ${glsl(PODS[1].size)}, aa);
  float podC = pod(p, padC, ${glsl(PODS[2].size)}, aa);
  float pods = max(podA, max(podB, podC));
  float threads = max(threadA, max(threadB, threadC));
  float shape = max(max(stem, threads), pods);
  vec3 haze = hazeAt(vH);
  // The pods are lit from within: brightest at their centres, with a gleam of haze down one side when dark.
  float core = max(podA * (1.0 - smoothstep(0.0, 0.16, length(p - (padA - vec2(0.0, 0.2))))),
    max(podB * (1.0 - smoothstep(0.0, 0.12, length(p - (padB - vec2(0.0, 0.16))))), podC * (1.0 - smoothstep(0.0, 0.1, length(p - (padC - vec2(0.0, 0.14)))))));
  float glowing = lit * (1.0 + flash * 1.3);
  vec3 dark = base * 3.0 + haze * 0.05;
  float nearPods = smoothstep(0.6, 2.0, p.y) * smoothstep(-0.6, 0.6, p.x - ROOT);
  vec3 color = dark * shape
    + haze * 0.5 * arc * (1.0 - 0.5 * lit)
    + haze * (0.12 + 0.3 * (1.0 - lit)) * pods * (0.4 + 0.6 * core)
    + MINT * stem * lit * 0.5 * nearPods
    + MINT * threads * glowing * 0.6
    + MINT * pods * glowing * (0.55 + 1.6 * core) * breathe;
  // Light pours from the big pod down onto the ledge, and a soft halo hangs around the pods.
  vec2 from = vec2(p.x - (ARC.x + 0.4), (ARC.y + 0.61 - 0.3) - p.y);
  float widthAt = 0.18 + 0.4 * max(from.y, 0.0);
  float cone = exp(-from.x * from.x / (widthAt * widthAt)) * exp(-max(from.y, 0.0) * 0.7) * smoothstep(-0.25, 0.1, from.y) * smoothstep(0.0, 0.5, u.y);
  vec2 around = (p - vec2(ARC.x + 0.4, ARC.y + 0.2)) / vec2(1.0, 1.1);
  float halo = exp(-dot(around, around) * 1.4) * smoothstep(0.0, 0.4, u.y);
  float bloom = lit * (0.55 + 0.8 * flash) * breathe;
  color += MINT * (cone * 0.45 + halo * 0.5) * bloom;
  gl_FragColor = vec4(color, shape);
}`;

export interface Lanterns {
  readonly mesh: Mesh;
  /**
   * Draws each lantern lit or not and sets the lamps that light the rock near the nearest lit ones. `lit` is null in a
   * run with no lit lanterns to show, such as a gamer run, where every lantern looks like an unlit one. `now` is in seconds.
   */
  frame(lit: readonly boolean[] | null, playerY: number, now: number): void;
}

/** Each lantern as a stalk and its hanging pods in one quad, all in one draw call, so a lit one costs only its fragments. */
export function createLanterns(lanterns: readonly Lantern[], uniforms: SharedUniforms): Lanterns {
  const count = lanterns.length;
  const positions = new Float32Array(count * 12);
  const corners = new Float32Array(count * 8);
  const seeds = new Float32Array(count * 4);
  const index: number[] = [];
  lanterns.forEach(({ base }, i) => {
    const offsets = [[-HALF_WIDTH, 0], [HALF_WIDTH, 0], [-HALF_WIDTH, HEIGHT], [HALF_WIDTH, HEIGHT]] as const;
    offsets.forEach(([dx, dy], k) => {
      positions.set([base.x + dx, base.y + dy, 0.005], (i * 4 + k) * 3);
      corners.set([dx, dy], (i * 4 + k) * 2);
      seeds[i * 4 + k] = i * 2.39;
    });
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  });
  const state = new BufferAttribute(new Float32Array(count * 8), 2).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('corner', new BufferAttribute(corners, 2));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  geometry.setAttribute('state', state);
  geometry.setIndex(index);
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { time: uniforms.time, base: { value: rgb(TERRAIN_COLOR) }, ...bandUniforms(uniforms) },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.name = 'lanterns';

  const bloom = new Float32Array(count);
  const flash = new Float32Array(count);
  const taken = new Uint8Array(count);
  let seen = false;
  let last = 0;
  return {
    mesh,
    frame(lit, playerY, now) {
      const dt = seen ? Math.min(0.1, Math.max(0, now - last)) : 0;
      for (let i = 0; i < count; i++) {
        const target = lit?.[i] ? 1 : 0;
        if (!seen) bloom[i] = target;
        else if (target > bloom[i]!) {
          bloom[i] = Math.min(1, bloom[i]! + BLOOM_RATE * dt);
          flash[i] = 1;
        } else if (target < bloom[i]!) bloom[i] = target;
        flash[i] = Math.max(0, flash[i]! - dt / FLASH_SECONDS);
        for (let k = 0; k < 4; k++) state.setXY(i * 4 + k, bloom[i]!, flash[i]! * bloom[i]!);
      }
      state.needsUpdate = true;
      seen = true;
      last = now;
      // The LAMPS nearest lit lanterns, by height, found without building a list: each pass takes the nearest one not yet taken.
      let lamps = 0;
      for (let k = 0; k < LAMPS; k++) {
        let nearest = -1;
        let nearestDistance = Infinity;
        for (let i = 0; i < count; i++) {
          if (bloom[i]! <= 0.01 || taken[i]) continue;
          const distance = Math.abs(lanterns[i]!.base.y + LIGHT_DY - playerY);
          if (distance < nearestDistance) {
            nearest = i;
            nearestDistance = distance;
          }
        }
        const lamp = uniforms.lamps.value[k]!;
        if (nearest < 0) lamp.set(0, -100, 0);
        else {
          taken[nearest] = 1;
          const { base } = lanterns[nearest]!;
          lamp.set(base.x + LIGHT_DX, base.y + LIGHT_DY, bloom[nearest]! * (0.8 + 0.6 * flash[nearest]!));
          lamps++;
        }
      }
      taken.fill(0);
      uniforms.lampCount.value = lamps;
    },
  };
}
