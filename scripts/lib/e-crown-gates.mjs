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
// The scratch searches behind this layout ran at depth 12 and beam 80, and every way around a gate they found took six
// moves or fewer. CI searches at depth 8 and beam 60 to save time. Rerun the deeper search before changing these rooms:
// E_CROWN_GATES_DEEP=1 npx vitest run --project slow scripts/lib/e-crown
const DEEP = process.env.E_CROWN_GATES_DEEP === '1';
const SEARCH = { dash: true, depth: DEEP ? 12 : 8, beam: DEEP ? 80 : 60, potions: false };
export const GATE_TIMEOUT = DEEP ? 7_200_000 : 1_200_000;

/** Where the upper replay first stands at height `y`, where `when` holds too, stopped, with what it holds there. A height names one ledge. */
export function arrivalAt(y, when = () => true) {
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-e-crown-upper.json', 'utf8'), worldNamed);
  let run = startRun(world, replay.start);
  for (const f of replay.frames) {
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === y && when(run)) {
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, IDLE, world, tuning);
      return run;
    }
    run = stepRun(run, f, world, tuning);
  }
  throw new Error(`the upper replay never stands at ${y}`);
}

/** The upper replay's stop at height `y`, holding `potion` or nothing in place of what it held. */
export const standingAt = (y, potion = null) => ({ ...arrivalAt(y), potion });

export const lasting = (kind, seconds) => ({ kind, stepsLeft: msToSteps(seconds * 1000) });

/** The routes from the ledge at `from` to `goal` that take no pod, holding `potion` or nothing. A gate holds when there is none. */
export const routesAround = ({ from, goal, potion = null }) => solve(standingAt(from, potion), goal, SEARCH);
