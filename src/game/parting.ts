import type { Pose } from '../rig/pose';
import { SHADOW_DELAY } from '../sim/shadow';
import { STEP_SECONDS, type Player, type Side, type Vec2 } from '../sim/types';
import { ease, stepTo } from './scene';

/** The beat the shadow is behind, the same as in play. */
export const LATE = SHADOW_DELAY * STEP_SECONDS;

/** Each beat of the parting, in seconds from the touch of the gate. */
export const PART = {
  /** The light comes through, he backs off from it, and it throws his shadow along the ledge. */
  light: 0.5,
  back: 0.7,
  /** He steps up to the light, and his shadow stays where it was. */
  tear: 1.65,
  /** Its eye opens on the ground, and it gets up. */
  eye: 2.35,
  rise: 2.7,
  up: 3.3,
  /** He looks round and jumps. */
  look: 3.45,
  hop: 3.85,
  /** He goes through. */
  go: 5.6,
  end: 8,
} as const;

/** Where he stands from the gate when the light throws his shadow, and then when he looks back, in tiles. */
const FAR = 2;
const NEAR = 0.85;
const SPEED = 2.6;
const HOP_SPEED = 8;

/** One step of either of them at `t`. Both jump and go by the same beats, and the shadow reads them `LATE`. */
function act(actor: Player, t: number, gate: Vec2, rest: number): Player {
  const next = stepTo(actor, { x: t >= PART.go ? gate.x : rest, y: gate.y }, SPEED);
  if (Math.round((t - PART.hop) / STEP_SECONDS) !== 0) return next;
  return { ...next, vel: { x: next.vel.x, y: HOP_SPEED }, mode: { kind: 'airborne', origin: { via: 'jump' }, steps: 0, bufferedJump: null, fallFrom: gate.y } };
}

/** Where his shadow falls and stays. */
export const castAt = (gate: Vec2, side: Side): Vec2 => ({ x: gate.x + side * FAR, y: gate.y });

/** He drops to the ledge if he came by air, backs off, steps up, jumps, and goes through. */
export const stepHero = (hero: Player, t: number, gate: Vec2, side: Side): Player =>
  act(hero, t, gate, t < PART.back ? hero.pos.x : gate.x + side * (t < PART.tear ? FAR : NEAR));

export const stepShade = (shade: Player, t: number, gate: Vec2, side: Side): Player => act(shade, t - LATE, gate, castAt(gate, side).x);

/** Which way he faces: the gate, but for his look back. */
export const heroFacing = (t: number, side: Side): Side => (t >= PART.look && t < PART.go ? side : side === 1 ? -1 : 1);

/** How far an actor who reached the gate at `at` has gone into its light, 0 to 1. */
export const gone = (at: number | null, t: number): number => (at === null ? 0 : ease(at, at + 0.35, t));

/** His spots turn from mint to red in fits, then stay. */
export function sickness(t: number): number {
  const k = (t - PART.tear) / 0.85;
  if (k <= 0) return 0;
  return k >= 1 ? 1 : [0.9, 0.1, 1, 0.2, 0, 1, 0.35, 1][Math.floor(k * 8)]!;
}

/** What he feels, over the pose his body has. */
export function heroFeels(pose: Pose, t: number): Pose {
  const dazzled = ease(PART.light, PART.light + 0.2, t) * (1 - ease(PART.tear - 0.25, PART.tear, t));
  const afraid = ease(PART.look + 0.05, PART.look + 0.2, t) * (1 - ease(PART.go, PART.go + 0.15, t));
  const unwell = ease(PART.tear + 0.35, PART.tear + 0.5, t) * (1 - ease(PART.look - 0.3, PART.look, t));
  return {
    ...pose,
    lean: pose.lean - 7 * dazzled - 7 * afraid + 5 * unwell,
    eye: { ...pose.eye, open: pose.eye.open * (1 - 0.55 * dazzled), wide: Math.max(pose.eye.wide, afraid), lookY: pose.eye.lookY - 2.4 * unwell },
  };
}
