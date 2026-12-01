// Measures how forgiving each press of a replay is, with the measure and its rules in scripts/lib/fairness.mjs.
// usage: npm run level:fairness -- [replay name or .json path, default biome-1-clear] [--bar ms] [--from y] [--to y] [--all]
// The bar (default 50 ms): each required press lands over a 100 ms window of press times and a jump over a 100 ms window
// of hold lengths, and no flight needs two presses with windows under 150 ms. Prints the presses below the bar (--all:
// every press) and exits 1 if there are any.
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { parseArgs } from './lib/browser.mjs';
import { createFairness, width } from './lib/fairness.mjs';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${root}${path}`, { root, logLevel: 'error' })).module;
const [{ stepRun }, { startRun }, { parseReplay }, { worldNamed }, { STEP_HZ }, { sectionAt }, { activeWorldCopy }, { PLAYER_BODY }] = await Promise.all([
  load('src/sim/run.ts'),
  load('src/sim/run-types.ts'),
  load('src/debug/replay-json.ts'),
  load('src/game/worlds.ts'),
  load('src/sim/types.ts'),
  load('src/level/entities.ts'),
  load('src/sim/solids.ts'),
  load('src/sim/player.ts'),
]);

const { positional, flags } = parseArgs(process.argv.slice(2), { valueFlags: ['bar', 'from', 'to'], boolFlags: ['all'] });
const name = positional[0] ?? 'biome-1-clear';
const { replay, world } = parseReplay(readFileSync(name.endsWith('.json') ? name : `${root}scripts/replays/${name}.json`, 'utf8'), worldNamed);
const bar = Math.round((Number(flags.bar ?? 50) * STEP_HZ) / 1000);
const { measure, WIDTH, SNUG, MS } = createFairness({ world, tuning: replay.tuning, stepRun, activeWorldCopy, PLAYER_BODY, STEP_HZ, bar });

const ms = (steps) => `${Math.round(steps * MS)}`;
const span = (w, cap) => (width(w) >= cap ? `${ms(cap)}+` : ms(width(w)));
console.log(`${name}. Bar: each required press lands over a ${ms(WIDTH)} ms window of press times and a jump over a ${ms(WIDTH)} ms window of hold lengths, and no flight needs two presses with windows under ${ms(SNUG)} ms (${STEP_HZ} Hz).`);
console.log('section   height     x   t (s)  press      window  early  late   hold  window  lands');

/** Prints a press's row as soon as it is measured, so a long run shows its progress. */
function print({ p, x, y, optional, timing, hold, below, chained }) {
  if (!flags.all && !below) return;
  const cells = [
    (sectionAt(world.entities.sections, y)?.id ?? '').padEnd(9),
    y.toFixed(1).padStart(6),
    x.toFixed(1).padStart(5),
    (p.i / STEP_HZ).toFixed(2).padStart(7),
    p.kind.padEnd(9),
    (optional ? '' : span(timing, SNUG)).padStart(7),
    (optional ? '' : ms(timing.minus)).padStart(6),
    (optional ? '' : ms(timing.plus)).padStart(5),
    (p.kind === 'dash' ? '' : ms(p.hold)).padStart(6),
    (hold ? span(hold, WIDTH) : '').padStart(7),
    ` ${p.goal.y}${optional ? ' optional' : below ? ' BELOW' : ''}${chained ? ' (two snug presses in one flight)' : ''}`,
  ];
  console.log(cells.join(' '));
}

const { rows } = measure(startRun(world, replay.start), replay.frames, { from: Number(flags.from ?? -Infinity), to: Number(flags.to ?? Infinity), onRow: print });
const failing = rows.filter((r) => r.below);
console.log(`${failing.length} of ${rows.filter((r) => !r.optional).length} required presses below the bar`);
process.exit(failing.length ? 1 : 0);
