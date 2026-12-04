import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { loadWorld } from '../../src/level/worlds.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { createSearch } from './route-search.mjs';

// From c-shrine:0 to 310 every ledge carries thorns, and the climb must land on each one's bare span. Thorned over
// that span, no run, jump or wall jump from the ledge below stands on the ledges above it, so no route goes around
// the thorns; the same search with the span bare does go on.
const world = loadWorld('biome-1');
const spans = [
  { name: 'the ledge at 277', bare: { row: 277, cols: [5, 6] }, from: 274, goals: [{ x: [1, 17], y: 280 }, { x: [1, 17], y: 283 }] },
  { name: 'the ledge at 280', bare: { row: 280, cols: [9, 13] }, from: 277, goals: [{ x: [1, 17], y: 283 }, { x: [1, 17], y: 286 }] },
  { name: 'the ledge at 283', bare: { row: 283, cols: [4, 7] }, from: 280, goals: [{ x: [1, 17], y: 286 }, { x: [1, 17], y: 299 }] },
  { name: 'the chimney floor at 286', bare: { row: 286, cols: [12, 14] }, from: 283, goals: [{ x: [1, 17], y: 299 }], depth: 10 },
  { name: 'the near side of the bed at 305', bare: { row: 305, cols: [6, 8] }, from: 299, goals: [{ x: [9.6, 17], y: 305 }, { x: [1, 17], y: 308 }] },
  { name: 'the far side of the bed at 305', bare: { row: 305, cols: [10, 12] }, from: 302, goals: [{ x: [1, 17], y: 308 }, { x: [1, 17], y: 311 }] },
];

/** Where the clear replay first stands at height `y`. */
function arrivalAt(y) {
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-c-shrine-clear.json', 'utf8'), worldNamed);
  let run = startRun(world, replay.start);
  for (const f of replay.frames) {
    run = stepRun(run, f, world, DEFAULT_TUNING);
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y) return run;
  }
  throw new Error(`the clear replay never stands at ${y}`);
}

describe('the thorned ledges from c-shrine:0 to 310', () => {
  for (const { name, bare, from, goals, depth = 6 } of spans) {
    it(`${name}, thorned over its bare span, lets nothing above it be reached`, { timeout: 1_200_000 }, () => {
      const rect = { left: bare.cols[0], right: bare.cols[1] + 1, bottom: bare.row, top: bare.row + 1 };
      const thorned = { ...world, entities: { ...world.entities, hazards: [...world.entities.hazards, { kind: 'thorns', rect }] } };
      const run = arrivalAt(from);
      const opts = { depth, beam: 60, potions: false };
      expect(createSearch({ world, tuning: DEFAULT_TUNING, stepRun }).solve(run, goals[0], opts).length).toBeGreaterThan(0);
      const { solve } = createSearch({ world: thorned, tuning: DEFAULT_TUNING, stepRun });
      for (const goal of goals) expect(solve(run, goal, opts)).toEqual([]);
    });
  }
});
