import { describe, expect, it } from 'vitest';
import { startAtLantern } from '../../sim/lanterns';
import { stepRun } from '../../sim/run';
import { NEW_CLIMB, NO_POWERS, startRun, type RunStart, type RunState } from '../../sim/run-types';
import { script, type Segment } from '../../sim/testkit';
import { DEFAULT_TUNING } from '../../sim/tuning';
import type { World } from '../../sim/world';
import { loadWorld } from '../worlds';

const world = loadWorld('proving-glide');
const bare: World = { ...world, entities: { ...world.entities, potions: [] } };
const GLIDE = { dash: false, glide: true };
type NormalStart = Extract<RunStart, { readonly mode: 'normal' }>;
const lantern = (id: string) => startAtLantern(world, id)!;

interface Room {
  readonly start: NormalStart;
  /** The stick that crosses the pit. */
  readonly side: -1 | 1;
  /** The far ledge: its top and the feet that stand on it. */
  readonly far: { readonly y: number; readonly left: number; readonly right: number };
}

const OPEN: Room = { start: { ...NEW_CLIMB, powers: GLIDE }, side: 1, far: { y: 3, left: 14, right: 17 } };
const FEATHER: Room = { start: lantern('proving-glide:0'), side: -1, far: { y: 12, left: 1, right: 3 } };
const WISP: Room = { start: lantern('proving-glide:1'), side: 1, far: { y: 18, left: 15, right: 17 } };

/** Every crossing of a run-up, a jump held `hold` steps, and for `again` a second press held to the end, as a glide or Wisp's jump needs. */
function* crossings(side: -1 | 1): Generator<Segment[]> {
  for (const runUp of [0, 8, 16, 20, 24, 28, 32, 40]) {
    for (const hold of [1, 8, 16, 27, 60, 400]) {
      yield [{ steps: runUp, move: side }, { steps: hold, move: side, jump: true }, { steps: 400, move: side }];
      for (const again of [20, 40, 60, 80, 100, 120]) {
        if (again <= hold) continue;
        yield [{ steps: runUp, move: side }, { steps: hold, move: side, jump: true }, { steps: again - hold, move: side }, { steps: 400, move: side, jump: true }];
      }
    }
  }
}

function crosses(room: Room, level: World, start: RunStart = room.start): boolean {
  for (const segments of crossings(room.side)) {
    let run: RunState = startRun(level, start);
    for (const frame of script(...segments)) {
      run = stepRun(run, frame, level, DEFAULT_TUNING);
      const { mode, pos } = run.player;
      if (mode.kind === 'dead') break;
      if (mode.kind === 'grounded' && pos.y === room.far.y && pos.x > room.far.left && pos.x < room.far.right) return true;
    }
  }
  return false;
}

const powerless = (room: Room): RunStart => ({ ...room.start, powers: NO_POWERS });

describe('proving-glide', () => {
  it('has an open pit that a jump falls into and a jump held into a glide crosses', () => {
    expect(crosses(OPEN, world, powerless(OPEN))).toBe(false);
    expect(crosses(OPEN, world)).toBe(true);
  });

  it('starts a run from either lantern with the glide, since both stand above the shrine', () => {
    expect(FEATHER.start.powers).toEqual(GLIDE);
    expect(WISP.start.powers).toEqual(GLIDE);
  });

  it('has a tunnel that Feather alone and a glide alone fall short in, and a glide under Feather crosses', () => {
    expect(crosses(FEATHER, world, powerless(FEATHER))).toBe(false);
    expect(crosses(FEATHER, bare)).toBe(false);
    expect(crosses(FEATHER, world)).toBe(true);
  });

  it("has a tunnel that Wisp's jump alone and a glide alone fall short in, and a glide either side of that jump crosses", () => {
    expect(crosses(WISP, world, powerless(WISP))).toBe(false);
    expect(crosses(WISP, bare)).toBe(false);
    expect(crosses(WISP, world)).toBe(true);
  });
});
