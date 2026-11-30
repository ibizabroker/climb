import { stepPlayer } from './player';
import { DEFAULT_TUNING, type Tuning } from './tuning';
import type { InputFrame, Player } from './types';
import { TEST_TOWER } from '../level/chunks/test-tower';
import { worldOf, type World } from './world';

/** A stretch of constant input. `jump` and `dash` are the physical buttons. */
export interface Segment {
  readonly steps: number;
  readonly move?: -1 | 0 | 1;
  readonly jump?: boolean;
  readonly dash?: boolean;
}

/** Expands segments into one frame per step. `jumpPressed` and `dashPressed` are true on each rising edge of their button. */
export function script(...segments: readonly Segment[]): InputFrame[] {
  const frames: InputFrame[] = [];
  let jumpWasHeld = false;
  let dashWasHeld = false;
  for (const { steps, move = 0, jump = false, dash = false } of segments) {
    for (let i = 0; i < steps; i++) {
      frames.push({
        move,
        jumpHeld: jump,
        jumpPressed: jump && !jumpWasHeld,
        dashHeld: dash,
        dashPressed: dash && !dashWasHeld,
      });
      jumpWasHeld = jump;
      dashWasHeld = dash;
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
