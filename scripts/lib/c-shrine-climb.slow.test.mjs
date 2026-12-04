import { describe, expect, it } from 'vitest';
import { loadWorld } from '../../src/level/worlds.ts';
import { startAtLantern } from '../../src/sim/lanterns.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { createSearch } from './route-search.mjs';

const world = loadWorld('biome-1');
const { solve } = createSearch({ world, tuning: DEFAULT_TUNING, stepRun });
const pocket = world.entities.seeds.find((seed) => seed.id.startsWith('c-shrine:') && seed.pos.y < 338);

/** A run from section c's entry lantern, without the dash, standing at `x`, `y`. */
function standing(x, y) {
  const run = startRun(world, startAtLantern(world, 'c-shrine:0'));
  return { ...run, player: { pos: { x, y }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } } };
}

// The climb from 311 to the lantern at 329 stands on four ledges below the lantern's. None may reach the pocket
// seed, which only a dash from the lantern's ledge reaches.
describe('the climb to c-shrine:1', () => {
  for (const [name, x, y] of [
    ['the right wall ledge at 321', 14.5, 321],
    ['the shelf at 324', 8.5, 324],
    ['the step at 326', 6, 326],
    ['the catch at 323', 2, 323],
  ]) {
    it(`reaches no pocket seed from ${name} without the dash`, { timeout: 600_000 }, () => {
      expect(solve(standing(x, y), { seeds: 1, at: [pocket.pos.x, pocket.pos.y] }, { dash: false, depth: 10, beam: 80, potions: false })).toEqual([]);
    });
  }
});
