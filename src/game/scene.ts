import type { Animator } from '../rig/animator';
import type { Pose } from '../rig/pose';
import type { MusicKey } from '../audio/music';
import type { TimedSound } from '../audio/scenes';
import type { RunState } from '../sim/run-types';
import { DEFAULT_TUNING } from '../sim/tuning';
import { STEP_SECONDS, type Player, type Vec2 } from '../sim/types';

/** A scene that plays after a run has finished. It draws over the run and never changes it. */
export interface Scene {
  /** When it hands over to what comes next, in seconds. It keeps playing under that. */
  readonly length: number;
  readonly sounds: readonly TimedSound[];
  /** The score `t` seconds in, where the level's own is `level`. */
  readonly music: (t: number, level: MusicKey) => MusicKey | null;
  /** Follows play, for a scene that needs to know how Umbo came. */
  readonly follow?: (before: Player, run: RunState, pose: Pose) => void;
  readonly begin: (run: RunState, animator: Animator) => void;
  /** Advances one simulation step. */
  readonly step: () => void;
  /** Jumps to the last picture. A scene without one is left where it is. */
  readonly skip?: () => void;
  /** Back to rest, for a run just placed. */
  readonly reset: () => void;
  /** Draws the scene at rest, or playing over a camera at `cameraY`, and returns the height the camera is at. */
  readonly frame: (cameraY: number, now: number) => number;
  /** How far the cinema bars are in, 0 to 1. */
  readonly bars?: () => number;
  /** Seconds since it began, or null before that. */
  readonly time: () => number | null;
}

/** How far `t` is from `from` to `to`, 0 to 1, with a soft start and end. */
export function ease(from: number, to: number, t: number): number {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
}

/** 0 at both ends and 1 halfway. */
export const bump = (from: number, to: number, t: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, (t - from) / (to - from))));

export const standing = (pos: Vec2, speed = 0): Player => ({ pos, vel: { x: speed, y: 0 }, mode: { kind: 'grounded' } });

/** One step of an actor toward `goal` at `speed`, dropping to the goal's height if it is in the air. */
export function stepTo({ pos, vel }: Player, goal: Vec2, speed: number): Player {
  const airborne = pos.y > goal.y || vel.y > 0;
  const vy = airborne ? vel.y - DEFAULT_TUNING.gravity * STEP_SECONDS : 0;
  const y = Math.max(goal.y, pos.y + vy * STEP_SECONDS);
  const gap = goal.x - pos.x;
  const dx = Math.sign(gap) * Math.min(Math.abs(gap), speed * STEP_SECONDS);
  if (y <= goal.y) return standing({ x: pos.x + dx, y }, dx / STEP_SECONDS);
  return { pos: { x: pos.x + dx, y }, vel: { x: dx / STEP_SECONDS, y: vy }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 1, bufferedJump: null, fallFrom: y } };
}
