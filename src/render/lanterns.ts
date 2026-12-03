import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import type { Lantern } from '../level/entities';
import type { Rect } from '../sim/types';
import { BANDS_GLSL, bandUniforms, LAMP_CONE_GLSL, LAMPS, rgb, type SharedUniforms } from './glsl';
import { TERRAIN_COLOR } from './terrain';

/** Umbo's light colour, which a lit lantern shares: mint means Umbo's, or usable by Umbo. */
const MINT = 0x52ffc6;
/** The lantern is drawn at this many tiles per unit of its own drawing, so the pods are big enough to read at a glance. */
const SCALE = 1.5;
/** The quad around a lantern, in tiles from its base: the stalk, the arch, the pods, and the halo's reach. */
const HALF_WIDTH = 1.9 * SCALE;
const HEIGHT = 3.7 * SCALE;
/** The drawing, in its own units from the base: the arch's centre and radius, the stalk's root, and each pod's top and size. */
const ARC = { x: 0.2, y: 1.9 };
const RADIUS = 0.7;
const ROOT = -0.5;
const PODS = [
  { dx: 0.34, dy: 0.61, size: 0.19 },
  { dx: 0.62, dy: 0.34, size: 0.145 },
  { dx: 0.17, dy: 0.68, size: 0.12 },
] as const;
/** Where a lit lantern's light comes from, in the drawing's units: the middle of the big pod, 1.5 sizes under its top. */
const LAMP = { x: ARC.x + PODS[0].dx, y: ARC.y + PODS[0].dy - PODS[0].size * 1.5 };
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
/** How long a lantern's pods and pouring light take to catch, in seconds. A lantern lit for longer counts as settled. */
const IGNITE_SECONDS = 0.9;
const SETTLED_SECONDS = 10;
/** How fast a lantern's brightness rises to 1 after it lit: the time constant, in seconds. */
const CATCH_SECONDS = 0.3;

function catching(t: number): number {
  return 1 - Math.exp(-t / CATCH_SECONDS);
}

/** A slow, uneven breathing, so a lit lantern never holds perfectly still. */
function breathing(now: number, seed: number): number {
  return 1 + 0.05 * Math.sin(1.1 * now + seed) + 0.035 * Math.sin(2.9 * now + 1.7 * seed);
}

const VERTEX = `
attribute vec2 corner;
attribute vec2 state;
attribute float seed;
attribute vec2 socket;
varying vec2 vQ;
varying vec2 vState;
varying vec2 vSocket;
varying float vSeed;
varying float vH;
void main() {
  vQ = corner;
  vState = state;
  vSocket = socket;
  vSeed = seed;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vH = world.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

// A pod-lamp: a thin stalk that rises at the left of the base and arches over to the right, with three teardrop pods
// hanging from the arch on threads. It has no dome and no spots, so it cannot read as another Umbo. Unlit the pods are
// dark with a gleam of haze on one side. Lit they glow mint and pour a cone of light down onto the ledge. A dormant
// lantern, a socket, has empty husks for pods and no mint at all, until Umbo carries a spark that could light it: then
// a mint ember beats slowly in its big husk.
const FRAGMENT = `
uniform float time;
uniform vec3 base;
varying vec2 vQ;
varying vec2 vState;
varying vec2 vSocket;
varying float vSeed;
varying float vH;
${BANDS_GLSL}
const vec3 MINT = vec3(${[...rgb(MINT).toArray()].map((v) => v.toFixed(3)).join(', ')});
${LAMP_CONE_GLSL}
const vec2 ARC = vec2(${glsl(ARC.x)}, ${glsl(ARC.y)});
const float RADIUS = ${glsl(RADIUS)};
const float ROOT = ${glsl(ROOT)};
const vec2 LAMP = vec2(${glsl(LAMP.x)}, ${glsl(LAMP.y)});
const float EDGE = ${(HALF_WIDTH / SCALE).toFixed(3)};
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
// The pod's rim alone: the pod less a smaller pod round the same centre.
float husk(vec2 p, vec2 top, float size, float aa) {
  vec2 centre = top - vec2(0.0, size * 1.5);
  return max(pod(p, top, size, aa) - pod(p, centre + vec2(0.0, size * 0.9), size * 0.6, aa), 0.0);
}
void main() {
  float lit = vState.x;
  // A socket shows as one until it lights. The flag drops on the frame it lights, while its bloom still starts from 0.
  float empty = vSocket.x;
  float ignite = vState.y;
  vec2 u = vQ / ${SCALE.toFixed(2)};
  float aa = max(fwidth(u.y), 1e-4);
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
  float podA = mix(pod(p, padA, ${glsl(PODS[0].size)}, aa), husk(p, padA, ${glsl(PODS[0].size)}, aa), empty);
  float podB = mix(pod(p, padB, ${glsl(PODS[1].size)}, aa), husk(p, padB, ${glsl(PODS[1].size)}, aa), empty);
  float podC = mix(pod(p, padC, ${glsl(PODS[2].size)}, aa), husk(p, padC, ${glsl(PODS[2].size)}, aa), empty);
  float pods = max(podA, max(podB, podC));
  float threads = max(threadA, max(threadB, threadC));
  float shape = max(max(stem, threads), pods);
  vec3 haze = hazeAt(vH);
  // The pods are lit from within: brightest at their centres, with a gleam of haze down one side when dark.
  float coreA = podA * (1.0 - smoothstep(0.0, 0.16, length(p - (padA - vec2(0.0, 0.2)))));
  float coreB = podB * (1.0 - smoothstep(0.0, 0.12, length(p - (padB - vec2(0.0, 0.16)))));
  float coreC = podC * (1.0 - smoothstep(0.0, 0.1, length(p - (padC - vec2(0.0, 0.14)))));
  float core = max(coreA, max(coreB, coreC));
  vec3 dark = base * 3.0 + haze * 0.05;
  // The pods catch one after another: the big one first, then the light runs on to the small ones.
  float glowA = lit * smoothstep(0.0, 0.25, ignite);
  float glowB = lit * smoothstep(0.15, 0.45, ignite);
  float glowC = lit * smoothstep(0.3, 0.6, ignite);
  float podLight = max(podA * glowA, max(podB * glowB, podC * glowC));
  float coreLight = max(coreA * glowA, max(coreB * glowB, coreC * glowC));
  vec2 L = p - LAMP;
  float r2 = dot(L, L);
  // The stalk and threads are not lamps: they only catch the pods' light, more of it the nearer they hang.
  float catchLight = lit / (1.0 + r2 * 6.0);
  vec3 color = dark * shape
    + haze * 0.5 * arc * (1.0 - 0.6 * min(lit, 1.0))
    + haze * (0.12 + 0.3 * (1.0 - min(lit, 1.0))) * pods * (0.4 + 0.6 * core)
    + MINT * stem * catchLight * 0.9
    + MINT * threads * catchLight * 1.2
    + MINT * (podLight * 0.5 + coreLight * 1.4);
  // A small light: a hot core round the pods and a faint tail, falling off with the square of distance and gone before
  // the quad's edge. The arch above the pods shades the light that goes up.
  float archShade = mix(1.0, 0.3, smoothstep(-0.1, 0.6, L.y));
  float hot = 0.14 / (1.0 + r2 / 0.03);
  float halo = 0.17 / (1.0 + r2 / 0.25) * (1.0 - smoothstep(0.7, EDGE - LAMP.x, sqrt(r2)));
  // Lit haze pours down from the pods and stops on the ledge, reaching it as the lamp catches. The terrain draws the
  // pool where it lands.
  vec2 from = vec2(L.x, -L.y);
  float widthAt = lampConeWidth(from.y * ${SCALE.toFixed(2)}) / ${SCALE.toFixed(2)};
  float reach = mix(0.3, 2.4, smoothstep(0.0, 0.7, ignite));
  float cone = exp(-from.x * from.x / (widthAt * widthAt)) * smoothstep(-0.1, 0.15, from.y) * (1.0 - smoothstep(reach - 0.5, reach, from.y))
    / (1.0 + from.y * from.y * 0.25) * smoothstep(0.0, 0.2, u.y) * (1.0 - smoothstep(EDGE - 0.4, EDGE, abs(u.x)));
  color += MINT * ((hot + halo) * archShade * lit + cone * 0.36 * glowA);
  // A spark carried makes a socket usable, so only then does mint show in it: an ember beating in the big husk.
  vec2 centreA = padA - vec2(0.0, ${glsl(PODS[0].size * 1.5)});
  float ember = (1.0 - smoothstep(0.04, 0.16, length(p - centreA))) * empty * vSocket.y * (0.55 + 0.45 * sin(time * 3.0));
  color += MINT * ember * 1.6;
  gl_FragColor = vec4(color, max(shape, ember));
}`;

export interface Lanterns {
  readonly mesh: Mesh;
  /**
   * Draws each lantern lit or not and sets the lamps that light the rock near the nearest lit ones. `lit` is null in a
   * run with no lit lanterns to show, such as a gamer run, where every lantern looks like an unlit one. `carrying` says a
   * spark is carried, so every dark socket shows it could be lit. `now` is in seconds.
   */
  frame(lit: readonly boolean[] | null, carrying: boolean, playerY: number, now: number): void;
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
  /** Whether each lantern is a dark socket, and whether a spark is carried. */
  const socket = new BufferAttribute(new Float32Array(count * 8), 2).setUsage(DynamicDrawUsage);
  lanterns.forEach(({ dormant }, i) => {
    for (let k = 0; k < 4; k++) socket.setX(i * 4 + k, dormant ? 1 : 0);
  });
  let ready = false;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('corner', new BufferAttribute(corners, 2));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  geometry.setAttribute('state', state);
  geometry.setAttribute('socket', socket);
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

  /** Seconds since each lantern lit, or -1 while it is dark. */
  const since = new Float32Array(count).fill(-1);
  const bloom = new Float32Array(count);
  const taken = new Uint8Array(count);
  let seen = false;
  let last = 0;
  return {
    mesh,
    frame(lit, carrying, playerY, now) {
      if (carrying !== ready) {
        ready = carrying;
        for (let v = 0; v < count * 4; v++) socket.setY(v, carrying ? 1 : 0);
        socket.needsUpdate = true;
      }
      const dt = seen ? Math.min(0.1, Math.max(0, now - last)) : 0;
      for (let i = 0; i < count; i++) {
        if (!lit?.[i]) since[i] = -1;
        else if (since[i]! < 0) since[i] = seen ? 0 : SETTLED_SECONDS;
        else since[i] = Math.min(SETTLED_SECONDS, since[i]! + dt);
        const t = since[i]!;
        bloom[i] = t < 0 ? 0 : catching(t) * breathing(now, i * 2.39);
        for (let k = 0; k < 4; k++) state.setXY(i * 4 + k, bloom[i]!, t < 0 ? 0 : Math.min(1, t / IGNITE_SECONDS));
        const empty = lanterns[i]!.dormant && t < 0 ? 1 : 0;
        if (socket.getX(i * 4) !== empty) {
          for (let k = 0; k < 4; k++) socket.setX(i * 4 + k, empty);
          socket.needsUpdate = true;
        }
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
          const distance = Math.abs(lanterns[i]!.base.y + LAMP.y * SCALE - playerY);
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
          lamp.set(base.x + LAMP.x * SCALE, base.y + LAMP.y * SCALE, bloom[nearest]!);
          lamps++;
        }
      }
      taken.fill(0);
      uniforms.lampCount.value = lamps;
    },
  };
}
