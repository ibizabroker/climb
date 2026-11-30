import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, type Vector3 } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Entities, PotionKind } from '../level/entities';
import { SPOT_RETURN_STEPS } from '../sim/potions';
import { stateAt, type PotionSpotState, type RunState } from '../sim/run-types';
import { msToSteps } from '../sim/tuning';
import { rgb, type SharedUniforms } from './glsl';

/**
 * One hue per potion, from the warm and violet half of the wheel. Biome 1 holds only teal and cyan and Umbo's spots
 * are mint, so a pod is the one thing of its hue on the screen. Each also has its own outline, for a player who
 * cannot tell two of the hues apart.
 */
const POD: Readonly<Record<PotionKind, { readonly shape: number; readonly tint: Vector3 }>> = {
  feather: { shape: 0, tint: rgb(0xff9ad5) },
  ember: { shape: 1, tint: rgb(0xff6238) },
  wisp: { shape: 2, tint: rgb(0xb59cff) },
  lumen: { shape: 3, tint: rgb(0xffd84d) },
};
const SEED = 4;
/** Half the side of a pod's quad, in tiles. */
const POD_HALF = 0.9;
/** A returning pod grows back over this last part of its wait, so its return is seen coming. */
const REGROW_STEPS = msToSteps(600);
/** Depth between the terrain and Umbo: a pod, and the light a potion puts around Umbo, never draw over Umbo. */
const UNDER_UMBO = 0.005;

const VERTEX = `
attribute vec4 quad;
attribute vec3 tint;
attribute float presence;
uniform float time;
varying vec2 vAt;
varying float vShape;
varying vec3 vTint;
varying float vState;
varying float vBreath;
void main() {
  vAt = quad.xy;
  vShape = quad.z;
  vTint = tint;
  vState = presence;
  vBreath = 0.85 + 0.15 * sin(time * 2.0 + quad.w);
  vec3 p = position;
  p.y += sin(time * 1.3 + quad.w) * 0.06;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = `
uniform vec3 mint;
varying vec2 vAt;
varying float vShape;
varying vec3 vTint;
varying float vState;
varying float vBreath;
// Distance past the outline in tiles, near enough for an edge and a halo. Feather is a teardrop, Ember a burr,
// Wisp two spores stacked, Lumen a spore in a ring, and a seed a diamond.
float outline(vec2 q) {
  float r = length(q);
  float a = atan(q.x, q.y);
  if (vShape < 0.5) return r - 0.26 * (1.0 + 0.9 * pow(max(cos(a), 0.0), 4.0));
  if (vShape < 1.5) return r - 0.32 * (1.0 + 0.2 * cos(5.0 * a));
  if (vShape < 2.5) return min(length(q + vec2(0.0, 0.13)) - 0.25, length(q - vec2(0.0, 0.33)) - 0.14);
  if (vShape < 3.5) return min(r - 0.21, abs(r - 0.4) - 0.04);
  return abs(q.x) * 1.3 + abs(q.y) - 0.22;
}
void main() {
  float r = length(vAt);
  float pod = vShape < ${SEED - 0.5} ? 1.0 : 0.0;
  float grown = outline(vAt / max(vState, 0.001)) * vState;
  float body = (1.0 - smoothstep(-0.02, 0.02, grown)) * step(0.001, vState);
  // The halo reaches zero inside the quad, so the quad's square edge never shows.
  float halo = exp(-max(grown, 0.0) * 4.0) * 0.7 * vState * vBreath * (1.0 - smoothstep(0.45, ${POD_HALF}, r));
  // An empty spot keeps a faint husk of its pod, so the place a potion returns to stays marked.
  float husk = (1.0 - smoothstep(0.0, 0.03, abs(outline(vAt)))) * 0.3 * pod;
  // A pod carries one mint spot like those on Umbo's cap: the mark of a thing Umbo can use.
  float spot = (1.0 - smoothstep(0.07, 0.1, r)) * pod;
  // Darker toward its edge, so the pod reads as a round thing lit from inside and not a flat sticker.
  vec3 fill = mix(vTint * (0.7 + 0.5 * clamp(-grown / 0.12, 0.0, 1.0)), mint, spot);
  gl_FragColor = vec4(fill * body + vTint * (halo + husk) * (1.0 - body), body);
}`;

/** How much of a spot's pod is there, from 0 to 1: whole when ready, gone while its potion lasts, regrowing at the end of its wait. */
export function podPresence(state: PotionSpotState): number {
  if (state.kind === 'ready') return 1;
  if (state.kind === 'taken') return 0;
  return Math.max(0, 1 - (SPOT_RETURN_STEPS - state.steps) / REGROW_STEPS);
}

export interface PotionsView {
  /** Every pod and seed, in one draw call. */
  readonly mesh: Mesh;
  /** Shows the pods and seeds of `run`. Call once per rendered frame. */
  readonly frame: (run: RunState) => void;
}

/** The potion pods and seeds where the level put them. A spot whose pod is taken keeps a faint husk until it grows back. */
export function createPotions({ potions, seeds }: Pick<Entities, 'potions' | 'seeds'>, uniforms: SharedUniforms): PotionsView {
  const mint = rgb(Number.parseInt(UMBO.palettes.cap.spot.slice(1), 16));
  const quads = [
    ...potions.map(({ pos, kind }) => ({ pos, half: POD_HALF, ...POD[kind] })),
    ...seeds.map(({ pos }) => ({ pos, half: POD_HALF, shape: SEED, tint: mint })),
  ];
  const corners = [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const;
  const positions: number[] = [];
  const quad: number[] = [];
  const tints: number[] = [];
  const index: number[] = [];
  quads.forEach(({ pos, half, shape, tint }, k) => {
    for (const [cx, cy] of corners) {
      positions.push(pos.x + cx * half, pos.y + cy * half, 0);
      quad.push(cx * half, cy * half, shape, k * 2.4);
      tints.push(tint.x, tint.y, tint.z);
    }
    index.push(k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 2, k * 4 + 3, k * 4 + 1);
  });
  const presence = new BufferAttribute(new Float32Array(quads.length * 4), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('quad', new BufferAttribute(new Float32Array(quad), 4));
  geometry.setAttribute('tint', new BufferAttribute(new Float32Array(tints), 3));
  geometry.setAttribute('presence', presence);
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { time: uniforms.time, mint: { value: mint } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'potions';
  mesh.position.z = UNDER_UMBO;
  mesh.frustumCulled = false;
  mesh.visible = quads.length > 0;

  const show = (k: number, value: number): void => {
    if (presence.getX(k * 4) === value) return;
    for (let v = 0; v < 4; v++) presence.setX(k * 4 + v, value);
    presence.needsUpdate = true;
  };
  return {
    mesh,
    frame(run) {
      potions.forEach(({ index }, k) => show(k, podPresence(stateAt(run.potionSpots, index))));
      seeds.forEach(({ index }, k) => show(potions.length + k, stateAt(run.taken, index) ? 0 : 1));
    },
  };
}
