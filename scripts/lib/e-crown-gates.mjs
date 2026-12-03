// The search behind the e-crown gate tests: from a ledge of the upper replay, with the dash and no pickups, toward a goal.
// The tests are split by potion into files so that vitest runs their searches side by side.
import { readFileSync } from 'node:fs';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { loadWorld } from '../../src/level/worlds.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING, msToSteps } from '../../src/sim/tuning.ts';
import { createSearch } from './route-search.mjs';

export const world = loadWorld('biome-1');
export const tuning = DEFAULT_TUNING;
export const IDLE = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
const { solve } = createSearch({ world, tuning, stepRun });
// The scratch searches behind this layout ran at depth 12 and beam 80. Every way around a gate they found took six moves or fewer.
const SEARCH = { dash: true, depth: 8, beam: 60, potions: false };
export const GATE_TIMEOUT = 1_200_000;

/** Where the upper replay first stands at height `y`, stopped, holding `potion` or nothing. A height names one ledge. */
export function standingAt(y, potion = null) {
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-e-crown-upper.json', 'utf8'), worldNamed);
  let run = startRun(world, replay.start);
  for (const f of replay.frames) {
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y) {
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, IDLE, world, tuning);
      return { ...run, potion };
    }
    run = stepRun(run, f, world, tuning);
  }
  throw new Error(`the upper replay never stands at ${y}`);
}

export const lasting = (kind, seconds) => ({ kind, stepsLeft: msToSteps(seconds * 1000) });

/** The routes from the ledge at `from` to `goal` that take no pod, holding `potion` or nothing. A gate holds when there is none. */
export const routesAround = ({ from, goal, potion = null }) => solve(standingAt(from, potion), goal, SEARCH);
