// The search behind Biome 2's slow gate tests: from a ledge a section's replay stands on, with no pickups, toward a goal.
// Each section's gates go in `<section>-gates.slow.test.mjs`, split further by room when one file runs long, so vitest
// runs the searches side by side. CI searches at depth 8 and beam 60. Rerun at depth 12 and beam 80 before changing a
// room: BIOME_2_GATES_DEEP=1 npm run test:biome-2:slow -- scripts/lib/biome-2/<section>
import { readFileSync } from 'node:fs';
import { parseReplay } from '../../../src/debug/replay-json.ts';
import { worldNamed } from '../../../src/game/worlds.ts';
import { loadWorld } from '../../../src/level/worlds.ts';
import { startRun } from '../../../src/sim/run-types.ts';
import { stepRun } from '../../../src/sim/run.ts';
import { DEFAULT_TUNING, msToSteps } from '../../../src/sim/tuning.ts';
import { createSearch } from '../route-search.mjs';

export const world = loadWorld('biome-2');
export const tuning = DEFAULT_TUNING;
export const IDLE = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
const { solve } = createSearch({ world, tuning, stepRun });
const DEEP = process.env.BIOME_2_GATES_DEEP === '1';
const SEARCH = { dash: true, depth: DEEP ? 12 : 8, beam: DEEP ? 80 : 60, potions: false };
// A hang guard, not a speed budget: a search that takes about 110 s alone runs 250 to 330 s beside the other files of a
// loaded CI shard, so 300 s failed searches that were only slow.
export const GATE_TIMEOUT = DEEP ? 7_200_000 : 600_000;

/** Where the replay `scripts/replays/<replay>.json` first stands at height `y`, stopped, with what it holds there. */
export function arrivalAt(replay, y) {
  const { replay: played } = parseReplay(readFileSync(`scripts/replays/${replay}.json`, 'utf8'), worldNamed);
  let run = startRun(world, played.start);
  for (const f of played.frames) {
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y) {
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, IDLE, world, tuning);
      return run;
    }
    run = stepRun(run, f, world, tuning);
  }
  throw new Error(`${replay} never stands at ${y}`);
}

export const lasting = (kind, seconds) => ({ kind, stepsLeft: msToSteps(seconds * 1000) });

/** The routes from `run` to `goal` that take no pod. A gate holds when there is none. */
export const routesFrom = (run, goal) => solve(run, goal, SEARCH);

/** The routes that take no pod from where `replay` stands at height `from`, holding `potion` or nothing. */
export const routesAround = ({ replay, from, goal, potion = null }) => routesFrom({ ...arrivalAt(replay, from), potion }, goal);
