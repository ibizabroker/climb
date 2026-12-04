import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { loadWorld } from '../../src/level/worlds.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { createSearch } from './route-search.mjs';

// Above b-hollow:1 three crumbler lids roof the climb, and each opens only when its end is pushed from the notch
// under its cap. Held shut, no run, jump or wall jump from the floor below a lid stands anywhere above it.
const world = loadWorld('biome-1');
const lids = [
  { name: 'the lid at 240', row: 240, from: 238, goal: { x: [1, 17], y: 242 } },
  { name: 'the lid at 248', row: 248, from: 242, goal: { x: [1, 17], y: 250 } },
  { name: 'the lid at 262', row: 262, from: 256, goal: { x: [1, 17], y: 265 } },
];

/** Where the clear replay first stands at height `y`, before it opens the lid above. */
function arrivalAt(y) {
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-b-hollow-clear.json', 'utf8'), worldNamed);
  let run = startRun(world, replay.start);
  for (const f of replay.frames) {
    run = stepRun(run, f, world, DEFAULT_TUNING);
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y) return run;
  }
  throw new Error(`the clear replay never stands at ${y}`);
}

describe('the lids above b-hollow:1', () => {
  for (const lid of lids) {
    it(`${lid.name}, held shut, keeps the floor below from everything above it`, { timeout: 1_200_000 }, () => {
      const rock = world.entities.crumblers.filter((c) => c.rect.bottom === lid.row).map((c) => c.rect);
      expect(rock.length).toBeGreaterThan(0);
      const shut = { ...world, solids: [...world.solids, ...rock] };
      const { solve } = createSearch({ world: shut, tuning: DEFAULT_TUNING, stepRun });
      expect(solve(arrivalAt(lid.from), lid.goal, { depth: 8, beam: 60, potions: false })).toEqual([]);
    });
  }
});
