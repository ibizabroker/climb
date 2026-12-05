import { describe, expect, it } from 'vitest';
import { stepRun } from '../../../src/sim/run.ts';
import { createSearch, dead, kind, pickedPotion } from '../route-search.mjs';
import { GATE_TIMEOUT, arrivalAt, lasting, tuning, world } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';
const TOP = 766;
// gates.mjs's search, played through a step that also notes every run standing at or above TOP.
const DEEP = process.env.BIOME_2_GATES_DEEP === '1';
const SEARCH = { dash: true, depth: DEEP ? 12 : 8, beam: DEEP ? 80 : 60, potions: false };

// Lumen's hidden rungs are the only way up from the ledge across the headwind: a full Feather carried from the Feather
// ledge stands nowhere at or above the top of the ladder: not on the step out of the hole, the floor past the wall, the
// Wisp ledge or the wall's top. Every way on to the ledge past the lid leaves from one of those, so this gate also holds
// that one. The search aims at the step, and any run it plays that stands at or above it without a pod fails the gate.
describe('the Lumen ladder of 2e-ember', () => {
  // About 110 s alone, but close to 300 s beside the other files of its CI shard, so it gets twice the shared limit.
  it('the Feather ledge holding a full Feather to anywhere at or above the top of the ladder needs its pod', { timeout: 2 * GATE_TIMEOUT }, () => {
    const above = [];
    const watch = (run, frame) => {
      const next = stepRun(run, frame, world, tuning);
      if (kind(next) === 'grounded' && next.player.pos.y >= TOP && !dead(next) && !pickedPotion(run, next)) above.push(next.player.pos);
      return next;
    };
    const { solve } = createSearch({ world, tuning, stepRun: watch });
    const start = { ...arrivalAt(replay, 746), potion: lasting('feather', 8) };
    expect(solve(start, { x: [1, 16], y: TOP }, SEARCH)).toEqual([]);
    expect(above).toEqual([]);
  });
});
