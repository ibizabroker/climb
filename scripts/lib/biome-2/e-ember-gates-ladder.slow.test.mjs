import { describe, expect, it } from 'vitest';
import { stepRun } from '../../../src/sim/run.ts';
import { createSearch, dead, kind, pickedPotion } from '../route-search.mjs';
import { GATE_TIMEOUT, arrivalAt, lasting, tuning, world } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';
const TOP = 766;
// gates.mjs's search, played through a step that also notes every run standing at or above TOP.
const DEEP = process.env.BIOME_2_GATES_DEEP === '1';
const SEARCH = { dash: true, depth: DEEP ? 12 : 8, beam: DEEP ? 80 : 60, potions: false };

// Lumen's hidden rungs are the only way up from the ledge across the headwind at 748. The decoy Feather on the second rung
// gives eight seconds of float with the rungs dark, from higher up than a Feather carried from 746, so this gate holds
// that one too. The search aims at the step out of the hole, and any run it plays that stands at or above it without a
// new pod fails the gate: the floor past the wall, the Wisp ledge and the wall's top all lead on.
describe('the Lumen ladder of 2e-ember', () => {
  it('the decoy rung holding a full Feather to anywhere at or above the top of the ladder needs its pod', { timeout: GATE_TIMEOUT }, () => {
    const above = [];
    const watch = (run, frame, near) => {
      const next = stepRun(run, frame, near, tuning);
      if (kind(next) === 'grounded' && next.player.pos.y >= TOP && !dead(next) && !pickedPotion(run, next)) above.push(next.player.pos);
      return next;
    };
    const { solve } = createSearch({ world, tuning, stepRun: watch });
    const start = { ...arrivalAt(replay, 754), potion: lasting('feather', 8) };
    expect(solve(start, { x: [1, 16], y: TOP }, SEARCH)).toEqual([]);
    expect(above).toEqual([]);
  });
});
