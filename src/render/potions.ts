import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, Vector4, type Vector3 } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Entities, PotionKind } from '../level/entities';
import { POTIONS, SPOT_RETURN_STEPS } from '../sim/potions';
import { stateAt, type PotionSpotState, type RunState } from '../sim/run-types';
import { msToSteps } from '../sim/tuning';
import { rgb, type SharedUniforms } from './glsl';
import { endingPulse } from './hidden';

/**
 * One hue per potion: three warm ones and a pale silver. Biome 1 holds only teal and cyan, violet is Biome 3's alone,
 * and Umbo's spots are mint, so a pod is the one thing of its hue on the screen. Each also has its own outline, for a player who
 * cannot tell two of the hues apart.
 */
const POD: Readonly<Record<PotionKind, { readonly shape: number; readonly tint: Vector3 }>> = {
  feather: { shape: 0, tint: rgb(0xff9ad5) },
  ember: { shape: 1, tint: rgb(0xff6238) },
  wisp: { shape: 2, tint: rgb(0xdce6f5) },
  lumen: { shape: 3, tint: rgb(0xffd84d) },
};
const SEED = 4;
const RING = 5;
/** Half the side of a pod's quad, in tiles. */
const POD_HALF = 0.9;
/** The time-left ring's radius, just outside Umbo's body, and half its quad's side, in tiles. */
const RING_RADIUS = 0.78;
const RING_HALF = 0.85;
/** A returning pod grows back over this last part of its wait, so its return is seen coming. */
const REGROW_STEPS = msToSteps(600);
/** Depth between the terrain and Umbo: a pod and the time-left ring never draw over Umbo. */
const UNDER_UMBO = 0.005;

const VERTEX = `
attribute vec4 quad;
attribute vec3 tint;
attribute float presence;
uniform vec3 light;
uniform float time;
uniform vec4 potion;
uniform float pulse;
varying vec2 vAt;
varying float vShape;
varying vec3 vTint;
varying float vState;
varying float vBreath;
void main() {
  bool ring = quad.z > ${RING - 0.5};
  vAt = quad.xy;
  vShape = quad.z;
  vTint = ring ? potion.rgb : tint;
  vState = ring ? potion.a : presence;
  vBreath = 0.85 + 0.15 * sin(time * 2.0 + quad.w);
  vec3 p = position;
  // With no potion the ring's quad shrinks to a point and draws nothing.
  if (ring) p.xy = light.xy + quad.xy * step(0.001, pulse);
  else p.y += sin(time * 1.3 + quad.w) * 0.06;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = `
uniform vec3 mint;
uniform float veiled;
uniform float pulse;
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
  if (vShape > ${RING - 0.5}) {
    // The ring drains clockwise from the top as the potion runs out, over a faint track of its full length.
    // Only the ring glows: Umbo never glows as a whole, so no light fills the space around it.
    float turn = fract(atan(vAt.x, vAt.y) / 6.2832);
    float ring = (1.0 - smoothstep(0.012, 0.03, abs(r - ${RING_RADIUS}))) * (step(turn, vState) * 0.7 + 0.12);
    gl_FragColor = vec4(vTint * ring * pulse, 0.0);
    return;
  }
  float pod = vShape < ${SEED - 0.5} ? 1.0 : 0.0;
  float grown = outline(vAt / max(vState, 0.001)) * vState;
  float body = (1.0 - smoothstep(-0.02, 0.02, grown)) * step(0.001, vState);
  // The halo reaches zero inside the quad, so the quad's square edge never shows. Wisp's pale pod has none:
  // a pale glow around a pale body reads as a white light orb.
  float haloed = abs(vShape - ${POD.wisp.shape}.0) < 0.5 ? 0.0 : 1.0;
  float halo = exp(-max(grown, 0.0) * 4.0) * 0.7 * vState * vBreath * haloed * (1.0 - smoothstep(0.45, ${POD_HALF}, r));
  // An empty spot keeps a faint husk of its pod, so the place a potion returns to stays marked.
  float husk = (1.0 - smoothstep(0.0, 0.03, abs(outline(vAt)))) * 0.3 * pod;
  // A pod carries one mint spot like those on Umbo's cap: the mark of a thing Umbo can use.
  float spot = (1.0 - smoothstep(0.07, 0.1, r)) * pod;
  // Darker toward its edge, so the pod reads as a round thing lit from inside and not a flat sticker.
  vec3 fill = mix(vTint * (0.7 + 0.5 * clamp(-grown / 0.12, 0.0, 1.0)), mint, spot);
  // The veil's skin is too light for a glow to mark a pod, so there each pod sits in a near-black husk.
  float shell = (1.0 - smoothstep(0.09, 0.13, grown)) * step(0.001, vState) * pod * veiled;
  float dark = max(shell, husk * 2.0 * veiled);
  gl_FragColor = vec4(fill * body + vTint * (halo * (1.0 - shell) + husk * (1.0 - veiled)) * (1.0 - body), max(body, dark * 0.92));
}`;

/** How much of a spot's pod is there, from 0 to 1: whole when ready, gone while its potion lasts, regrowing at the end of its wait. */
export function podPresence(state: PotionSpotState): number {
  if (state.kind === 'ready') return 1;
  if (state.kind === 'taken') return 0;
  return Math.max(0, 1 - (SPOT_RETURN_STEPS - state.steps) / REGROW_STEPS);
}

export interface PotionsView {
  /** Every pod and seed, and the active potion's ring, in one draw call. */
  readonly mesh: Mesh;
  /** Shows the pods, seeds and active potion of `run`. Call once per rendered frame. */
  readonly frame: (run: RunState) => void;
}

/**
 * The potion pods and seeds where the level put them, and the potion Umbo carries: a thin ring of the potion's
 * colour around Umbo's light that drains as the potion runs out.
 */
export function createPotions({ potions, seeds }: Pick<Entities, 'potions' | 'seeds'>, uniforms: SharedUniforms): PotionsView {
  const mint = rgb(Number.parseInt(UMBO.palettes.cap.spot.slice(1), 16));
  const quads = [
    ...potions.map(({ pos, kind }) => ({ pos, half: POD_HALF, ...POD[kind] })),
    ...seeds.map(({ pos }) => ({ pos, half: POD_HALF, shape: SEED, tint: mint })),
    { pos: { x: 0, y: 0 }, half: RING_HALF, shape: RING, tint: mint },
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
  const active = { value: new Vector4() };
  const pulse = { value: 0 };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { light: uniforms.light, time: uniforms.time, potion: active, pulse, veiled: uniforms.veiled, mint: { value: mint } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'potions';
  mesh.position.z = UNDER_UMBO;
  mesh.frustumCulled = false;
  // A level with nothing to take never shows a ring either, so it pays no draw call.
  mesh.visible = quads.length > 1;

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
      const { potion } = run;
      pulse.value = potion ? endingPulse(potion) : 0;
      if (!potion) return;
      const { x, y, z } = POD[potion.kind].tint;
      active.value.set(x, y, z, potion.stepsLeft / POTIONS[potion.kind].steps);
    },
  };
}
