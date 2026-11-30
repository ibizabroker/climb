import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import type { Lantern } from '../level/entities';
import { BANDS_GLSL, bandUniforms, LAMPS, rgb, type SharedUniforms } from './glsl';
import { TERRAIN_COLOR } from './terrain';

/** Umbo's light colour, which a lit lantern shares: mint means Umbo's, or usable by Umbo. */
const MINT = 0x52ffc6;
/** The lantern is drawn at this many tiles per unit of its own drawing, so the cap is wide enough to read at a glance. */
const SCALE = 1.25;
/** The cap's centre above the base in the lantern's own units, and in tiles, where the lantern lights the rock from. */
const CAP = 1.1;
const CAP_HEIGHT = CAP * SCALE;
/** The quad around a lantern, in tiles from its base: the stalk, the cap, and the halo's reach. */
const HALF_WIDTH = 1.7 * SCALE;
const HEIGHT = 2.9 * SCALE;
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

// A small cap-lantern on a stalk. Unlit it is a dark silhouette with a thread of haze on its dome. Lit, its gills and
// cap spots glow mint, the light blooms around the cap, and the stalk takes the glow near the cap.
const FRAGMENT = `
uniform float time;
uniform vec3 base;
varying vec2 vQ;
varying vec2 vState;
varying float vSeed;
varying float vH;
${BANDS_GLSL}
const vec3 MINT = vec3(${[...rgb(MINT).toArray()].map((v) => v.toFixed(3)).join(', ')});
float spot(vec2 c, vec2 at, float r, float aa) {
  return 1.0 - smoothstep(r - aa, r + aa, length(c - at));
}
void main() {
  float lit = vState.x;
  float flash = vState.y;
  vec2 u = vQ / ${SCALE.toFixed(2)};
  float aa = max(fwidth(u.y), 1e-4);
  float breathe = 0.88 + 0.12 * sin(time * 1.6 + vSeed);
  float sway = sin(time * 0.8 + vSeed) * 0.03 * u.y * u.y;
  vec2 p = vec2(u.x - sway, u.y);
  float lean = 0.05 * sin(p.y * 2.4 + vSeed);
  float stalkWidth = mix(0.075, 0.045, clamp(p.y / ${CAP.toFixed(2)}, 0.0, 1.0));
  float stalk = (1.0 - smoothstep(stalkWidth - aa, stalkWidth + aa, abs(p.x - lean))) * smoothstep(-aa, aa, p.y);
  vec2 c = vec2(p.x - 0.05 * sin(${CAP.toFixed(2)} * 2.4 + vSeed), p.y - ${CAP.toFixed(2)});
  float e = length(c / vec2(0.5, 0.36));
  float cutY = -0.06 + 0.07 * pow(c.x / 0.5, 2.0);
  float dome = (1.0 - smoothstep(1.0 - aa / 0.36, 1.0 + aa / 0.36, e)) * smoothstep(-aa, aa, c.y - cutY);
  float stem = stalk * (1.0 - dome) * (1.0 - smoothstep(0.0, aa * 2.0, p.y - ${CAP.toFixed(2)} + 0.05));
  float shape = max(stem, dome);
  float gills = dome * (1.0 - smoothstep(0.0, 0.12, c.y - cutY)) * (0.65 + 0.35 * sin(c.x * 70.0));
  float spots = dome * max(max(spot(c, vec2(-0.2, 0.13), 0.06, aa), spot(c, vec2(0.08, 0.2), 0.075, aa)), max(spot(c, vec2(0.25, 0.08), 0.05, aa), spot(c, vec2(-0.03, 0.06), 0.04, aa)));
  vec3 haze = hazeAt(vH);
  float rimTop = smoothstep(0.7, 1.0, e) * smoothstep(-0.05, 0.3, c.y);
  float glowing = lit * (1.0 + flash * 1.3);
  vec3 dark = base * 3.0 + haze * 0.05;
  vec3 color = dark * shape
    + haze * 0.6 * rimTop * dome * (1.0 - 0.5 * lit)
    + haze * 0.1 * stem
    + MINT * stem * lit * 0.35 * smoothstep(0.2, ${CAP.toFixed(2)}, p.y)
    + (haze * 0.1 * (1.0 - lit) + MINT * glowing * 1.5) * gills * breathe
    + (haze * 0.2 * (1.0 - lit) + MINT * glowing * 1.8) * spots * breathe;
  vec2 around = (p - vec2(0.0, ${CAP.toFixed(2)})) / vec2(1.0, 1.15);
  float halo = exp(-dot(around, around) * 1.6) * smoothstep(0.0, 0.5, u.y) * lit * (0.55 + 0.8 * flash) * breathe;
  color += MINT * halo * 0.8;
  gl_FragColor = vec4(color, shape);
}`;

export interface Lanterns {
  readonly mesh: Mesh;
  /**
   * Draws each lantern lit or not and sets the lamps that light the rock near the nearest lit ones. `lit` is null in a
   * run with no lit lanterns to show, such as hardcore, where every lantern looks like an unlit one. `now` is in seconds.
   */
  frame(lit: readonly boolean[] | null, playerY: number, now: number): void;
}

/** Each lantern as a stalk and a cap in one quad, all in one draw call, so a lit one costs only its fragments. */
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
  let seen = false;
  let last = 0;
  return {
    mesh,
    frame(lit, playerY, now) {
      const dt = seen ? Math.min(0.1, Math.max(0, now - last)) : 0;
      lanterns.forEach((_, i) => {
        const target = lit?.[i] ? 1 : 0;
        if (!seen) bloom[i] = target;
        else if (target > bloom[i]!) {
          bloom[i] = Math.min(1, bloom[i]! + BLOOM_RATE * dt);
          flash[i] = 1;
        } else if (target < bloom[i]!) bloom[i] = target;
        flash[i] = Math.max(0, flash[i]! - dt / FLASH_SECONDS);
        for (let k = 0; k < 4; k++) state.setXY(i * 4 + k, bloom[i]!, flash[i]! * bloom[i]!);
      });
      state.needsUpdate = true;
      seen = true;
      last = now;
      const nearest = lanterns
        .map(({ base }, i) => ({ base, i, distance: Math.abs(base.y + CAP_HEIGHT - playerY) }))
        .filter(({ i }) => bloom[i]! > 0.01)
        .sort((a, b) => a.distance - b.distance);
      for (let k = 0; k < LAMPS; k++) {
        const near = nearest[k];
        uniforms.lamps.value[k]!.set(
          near ? near.base.x : 0,
          near ? near.base.y + CAP_HEIGHT : -100,
          near ? bloom[near.i]! * (0.8 + 0.6 * flash[near.i]!) : 0,
        );
      }
    },
  };
}
