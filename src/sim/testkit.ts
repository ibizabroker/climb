import { stepPlayer } from './player';
import { DEFAULT_TUNING, type Tuning } from './tuning';
import type { InputFrame, Player } from './types';
import { TEST_TOWER } from '../level/chunks/test-tower';
import { worldOf, type World } from './world';

/** A stretch of constant input. `jump` is the physical button. */
export interface Segment {
  readonly steps: number;
  readonly move?: -1 | 0 | 1;
  readonly jump?: boolean;
}

/** Expands segments into one frame per step. `jumpPressed` is true on each rising edge of `jump`. */
export function script(...segments: readonly Segment[]): InputFrame[] {
  const frames: InputFrame[] = [];
  let wasHeld = false;
  for (const { steps, move = 0, jump = false } of segments) {
    for (let i = 0; i < steps; i++) {
      frames.push({ move, jumpHeld: jump, jumpPressed: jump && !wasHeld });
      wasHeld = jump;
    }
  }
  return frames;
}

/** Runs the frames from `start`. `trace[i]` is the player after frame `i`. */
export function simulate(
  start: Player,
  frames: readonly InputFrame[],
  world: World,
  tuning: Tuning = DEFAULT_TUNING,
): Player[] {
  const trace: Player[] = [];
  let player = start;
  for (const frame of frames) {
    player = stepPlayer(player, frame, world, tuning);
    trace.push(player);
  }
  return trace;
}

export const TOWER: World = worldOf(TEST_TOWER);
