import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { loadWorld } from '../../src/level/worlds.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { createSearch } from './route-search.mjs';

const world = loadWorld('biome-1');
const tuning = DEFAULT_TUNING;
const { solve } = createSearch({ world, tuning, stepRun });

/** The run where `replay` first lands at height `y`, left to come to a stop there. */
function standing(replay, y) {
  const { replay: parsed } = parseReplay(readFileSync(`scripts/replays/${replay}.json`, 'utf8'), worldNamed);
  let run = startRun(world, parsed.start);
  for (const f of parsed.frames) {
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y) {
      const idle = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, idle, world, tuning);
      return run;
    }
    run = stepRun(run, f, world, tuning);
  }
  throw new Error(`${replay} never lands at ${y}`);
}

// The dash's teach in section c crosses gaps over a catch ledge; section e's thorn bed tests it. Each needs the dash:
// no plain route crosses it.
const gaps = [
  { name: 'c-shrine: the shrine to 340', replay: 'biome-1-c-shrine-clear', from: 338, goal: { x: [1, 5.6], y: 340 } },
  { name: 'c-shrine: 340 to 343', replay: 'biome-1-c-shrine-clear', from: 340, goal: { x: [13, 16.6], y: 343 } },
  { name: 'c-shrine: 343 to 345', replay: 'biome-1-c-shrine-clear', from: 343, goal: { x: [1, 5.6], y: 345 } },
  { name: 'e-crown: the thorn bed from 603 to 606', replay: 'biome-1-e-crown-clear', from: 603, goal: { x: [13, 16.6], y: 606 } },
];

describe('the dash gaps of Biome 1', () => {
  for (const { name, replay, from, goal } of gaps) {
    it(`${name} needs the dash`, { timeout: 600_000 }, () => {
      const run = standing(replay, from);
      // Both the deep, wide search and level-route's own, which once found a plain jump the first missed.
      expect(solve(run, goal, { dash: false, depth: 6, beam: 200, potions: false })).toEqual([]);
      expect(solve(run, goal, { dash: false, depth: 10, beam: 80, potions: false })).toEqual([]);
      expect(solve(run, goal, { dash: true, depth: 3, potions: false }).length).toBeGreaterThan(0);
    });
  }
});
