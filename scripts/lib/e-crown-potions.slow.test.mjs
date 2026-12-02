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

/** Where the upper replay first stands at height `y`, stopped, with its potion gone. */
function standingWithout(y) {
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-e-crown-upper.json', 'utf8'), worldNamed);
  let run = startRun(world, replay.start);
  for (const f of replay.frames) {
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y) {
      const idle = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, idle, world, tuning);
      return { ...run, potion: null };
    }
    run = stepRun(run, f, world, tuning);
  }
  throw new Error(`the upper replay never stands at ${y}`);
}

// Above e-crown's middle lantern the potions are the way up: thorns line the walls, so no wall climb, jump or dash
// goes around one.
const gates = [
  { name: 'the lantern room to the ledge Lumen lights the way to', from: 618, goal: { x: [1, 6.6], y: 631 } },
  { name: 'that ledge to the high ledge Feather rises to', from: 631, goal: { x: [1, 3.6], y: 637 } },
  { name: 'the high ledge over the thorn bed to the far ledge Feather floats to', from: 637, goal: { x: [12.4, 16.6], y: 641 } },
  { name: 'the far ledge to the nub at the top of the second Lumen ladder', from: 641, goal: { x: [12, 14.6], y: 664 } },
  { name: 'the nub to the crown ledge Feather reaches', from: 664, goal: { x: [1, 8.6], y: 669 } },
];

describe('the potion climb above e-crown:1', () => {
  for (const { name, from, goal } of gates) {
    it(`${name} needs its potion`, { timeout: 1_200_000 }, () => {
      expect(solve(standingWithout(from), goal, { dash: true, depth: 12, beam: 80, potions: false })).toEqual([]);
    });
  }
});
