// Measures how forgiving a replay is, with the measure and its rules in scripts/lib/fairness.mjs.
// usage: npm run level:fairness -- [replay name or .json path, default biome-1-clear] [--bar ms] [--late ms] [--trials n]
//        [--from y] [--to y] [--all] [--no-window] [--no-rhythm]
// Two gates. The window (bar 50 ms): every required press lands for every press time and hold within 50 ms of some aim
// near its own. The rhythm (late 50 ms):
// in each flight with a wall jump, at least 95% of trials land when each wall jump fires a random 0 to 50 ms after it
// becomes possible. Prints the presses and flights below (--all: every one) and exits 1 if there are any.
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { parseArgs } from './lib/browser.mjs';
import { createFairness, SURVIVE } from './lib/fairness.mjs';
import { nearWorlds } from './lib/route-search.mjs';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${root}${path}`, { root, logLevel: 'error' })).module;
const [{ stepRun }, { startRun }, { parseReplay }, { worldNamed }, { STEP_HZ }, { sectionAt }, { activeWorldCopy }, { shadowTouches }, { PLAYER_BODY }] = await Promise.all([
  load('src/sim/run.ts'),
  load('src/sim/run-types.ts'),
  load('src/debug/replay-json.ts'),
  load('src/game/worlds.ts'),
  load('src/sim/types.ts'),
  load('src/level/entities.ts'),
  load('src/sim/solids.ts'),
  load('src/sim/shadow.ts'),
  load('src/sim/player.ts'),
]);

const { positional, flags } = parseArgs(process.argv.slice(2), { valueFlags: ['bar', 'late', 'trials', 'from', 'to'], boolFlags: ['all', 'no-window', 'no-rhythm'] });
const name = positional[0] ?? 'biome-1-clear';
const { replay, world } = parseReplay(readFileSync(name.endsWith('.json') ? name : `${root}scripts/replays/${name}.json`, 'utf8'), worldNamed);
const steps = (ms) => Math.round((Number(ms) * STEP_HZ) / 1000);
const worldNear = nearWorlds(world, replay.tuning);
const { measure, rhythm, BAR, CAP, MS } = createFairness({ world, tuning: replay.tuning, stepRun: (run, input) => stepRun(run, input, worldNear(run), replay.tuning), activeWorldCopy: (run) => activeWorldCopy(run, worldNear(run)), shadowTouches, PLAYER_BODY, STEP_HZ, bar: steps(flags.bar ?? 50) });
const late = steps(flags.late ?? 50);
const span = { from: Number(flags.from ?? -Infinity), to: Number(flags.to ?? Infinity) };
const start = startRun(world, replay.start);

const ms = (n) => `${Math.round(n * MS)}`;
const capped = (n) => (n >= CAP ? `${ms(CAP)}+` : ms(n));
const section = (y) => (sectionAt(world.entities.sections, y)?.id ?? '').padEnd(9);
console.log(`${name}. Window: every press time and hold within ${ms(BAR)} ms of some aim lands. Rhythm: ${SURVIVE * 100}% of trials land with each wall jump 0-${ms(late)} ms late (${STEP_HZ} Hz).`);

/** Prints a press's row as soon as it is measured, so a long run shows its progress. */
function printRow({ p, x, y, optional, early, late: lateSide, holdShort, holdLong, full, joint, below }) {
  if (!flags.all && !below) return;
  const cells = [
    section(y),
    y.toFixed(1).padStart(6),
    x.toFixed(1).padStart(5),
    (p.i / STEP_HZ).toFixed(2).padStart(7),
    p.kind.padEnd(9),
    (optional ? '' : capped(early)).padStart(6),
    (optional ? '' : capped(lateSide)).padStart(5),
    (p.kind === 'dash' ? '' : ms(p.hold)).padStart(5),
    (optional || holdShort === null ? '' : capped(holdShort)).padStart(6),
    (optional || holdLong === null ? '' : full ? 'any' : capped(holdLong)).padStart(5),
    (optional ? '' : joint < 0 ? 'none' : `±${ms(joint)}`).padStart(6),
    ` ${p.goal.y}${optional ? ' optional' : below ? ' BELOW' : ''}`,
  ];
  console.log(cells.join(' '));
}

let failing = [];
if (!flags['no-window']) {
  console.log('section   height     x   t (s)  press      early  late  hold  short  long  joint  lands');
  const { rows } = measure(start, replay.frames, { ...span, onRow: printRow });
  failing = rows.filter((r) => r.below);
  console.log(`${failing.length} of ${rows.filter((r) => !r.optional).length} required presses below the bar`);
}

let short = [];
if (!flags['no-rhythm']) {
  console.log('section   height     x   t (s)  wall jumps  landed');
  const printFlight = ({ p, x, y, walls, landed, trials, below }) => {
    if (!flags.all && !below) return;
    console.log([section(y), y.toFixed(1).padStart(6), x.toFixed(1).padStart(5), (p.i / STEP_HZ).toFixed(2).padStart(7), String(walls).padStart(11), `${landed}/${trials}`.padStart(7), ` ${p.goal.y}${below ? ' BELOW' : ''}`].join(' '));
  };
  const flights = rhythm(start, replay.frames, { ...span, late, trials: Number(flags.trials ?? 100), onFlight: printFlight });
  short = flights.filter((f) => f.below);
  console.log(`${short.length} of ${flights.length} wall-jump flights below the rhythm bar`);
}
process.exit(failing.length || short.length ? 1 : 0);
