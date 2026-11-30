import { entitiesOf } from '../level/entities';
import { stepPlayer } from './player';
import { DEFAULT_TUNING, type Tuning } from './tuning';
import type { InputFrame, Player } from './types';
import { TEST_TOWER } from '../level/chunks/test-tower';
import { TEST_ROOM, worldOf, type World } from './world';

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

/** The test room with two lanterns, a crumbler on the step platform, a potion, two seeds, and two sections. */
export const GARDEN: World = {
  ...TEST_ROOM,
  entities: entitiesOf({
    lanterns: [{ id: 'room:0', base: { x: 7.5, y: 6 } }, { id: 'room:1', base: { x: 9, y: 15 } }],
    crumblers: [{ rect: { left: 6, bottom: 5, right: 9, top: 6 } }],
    potions: [{ kind: 'wisp', pos: { x: 15, y: 2 } }],
    seeds: [{ id: 'room:0', pos: { x: 3, y: 4 } }, { id: 'room:1', pos: { x: 16, y: 9 } }],
    sections: [{ id: 'low', bottom: 0, top: 10 }, { id: 'high', bottom: 10, top: 32 }],
  }),
};
