import { entitiesOf } from '../level/entities.js';
import { stepPlayer } from './player.js';
import { stepRun } from './run.js';
import { NO_POWERS, type RunState } from './run-types.js';
import { DEFAULT_TUNING, type Tuning } from './tuning.js';
import type { InputFrame, Player } from './types.js';
import { TEST_TOWER } from '../level/chunks/test-tower.js';
import { FALL_LIMIT_TILES, TEST_ROOM, worldOf, type World } from './world.js';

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

/** Runs the frames from `start`. `trace[i]` is the run after frame `i`. */
export function simulateRun(
  start: RunState,
  frames: readonly InputFrame[],
  world: World,
  tuning: Tuning = DEFAULT_TUNING,
): RunState[] {
  const trace: RunState[] = [];
  let run = start;
  for (const frame of frames) {
    run = stepRun(run, frame, world, tuning);
    trace.push(run);
  }
  return trace;
}

export const TOWER: World = worldOf(TEST_TOWER);

/** The test room with two lanterns, a crumbler on the step platform, a potion, two seeds, and two sections. */
export const GARDEN: World = {
  ...TEST_ROOM,
  entities: entitiesOf({
    lanterns: [{ id: 'room:0', base: { x: 7.5, y: 6 }, dormant: false }, { id: 'room:1', base: { x: 9, y: 15 }, dormant: false }],
    crumblers: [{ rect: { left: 6, bottom: 5, right: 9, top: 6 } }],
    potions: [{ kind: 'wisp', pos: { x: 15, y: 2 } }],
    seeds: [{ id: 'room:0', pos: { x: 3, y: 4 } }, { id: 'room:1', pos: { x: 16, y: 9 } }],
    sections: [{ id: 'low', bottom: 0, top: 10 }, { id: 'high', bottom: 10, top: 32 }],
  }),
};

/**
 * A ledge 40 tiles over a floor, so walking right off it is a fatal fall. The floor has a lantern, a
 * crumbler, a hidden platform, a potion, a seed, and a crown shrine at its right end.
 */
export const PIT: World = {
  solids: [
    { left: 0, bottom: 0, right: 30, top: 1 },
    { left: 0, bottom: 40, right: 4, top: 41 },
  ],
  spawn: { x: 2, y: 41 },
  fallLimit: FALL_LIMIT_TILES,
  height: 60,
  entities: entitiesOf({
    lanterns: [{ id: 'pit:0', base: { x: 10.5, y: 1 }, dormant: false }],
    crumblers: [{ rect: { left: 14, bottom: 3, right: 17, top: 4 } }],
    hidden: [{ rect: { left: 18, bottom: 3, right: 21, top: 4 } }],
    potions: [{ kind: 'lumen', pos: { x: 12.5, y: 1.5 } }],
    seeds: [{ id: 'pit:0', pos: { x: 13.5, y: 1.5 } }],
    shrines: [{ kind: 'gate', base: { x: 26.5, y: 1 } }],
  }),
  entry: NO_POWERS,
};
