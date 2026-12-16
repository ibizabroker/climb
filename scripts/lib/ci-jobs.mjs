// The CI jobs that run tests a change can skip, and the paths that start each. CI's `jobs` step asks `jobsFor` which
// to run, and `checksFor` how much of the always-on `check` job: every fast test or only those a change reaches, and
// the build. A push to main runs everything, so a path missing here shows up there.
import { execFileSync } from 'node:child_process';
import { matchesGlob } from 'node:path';

// Files every job's tests may load, so a change to one runs every job.
const SHARED = [
  'src/sim/**',
  'src/level/**',
  'src/debug/**',
  'src/game/{worlds,replay-golden}.ts',
  'scripts/lib/{route-search,fairness,ci-jobs}.mjs',
  'scripts/{level-route,ci-jobs}.mjs',
  'package.json',
  'package-lock.json',
  '.nvmrc',
  'tsconfig*.json',
  'vitest.config.ts',
  '.github/workflows/**',
];

const BIOME_2 = ['**/biome-2/**', 'scripts/{replays,routes}/biome-2-*'];
const BIOME_3 = ['**/biome-3/**', 'scripts/{replays,routes}/biome-3-*'];

// `slow` runs the slow vitest project: Biome 1's searches and any slow test outside a biome-2 folder.
// `standings` runs the server project in the Workers runtime: the Pages Function, its database, and the files of the game
// the server tests import (the contract, the verifier, the identity, the client, the save and the ladder).
// `biome-3` runs the one biome-3 project, fast and slow tests together.
// `determinism` replays the Global Standings chains in Node, Chromium and WebKit: the files its script loads, the verifier and
// the fixtures, and what they import beyond the sim and the level.
// `biome-2` runs the biome-2 and biome-2-slow projects. Its level-route test hops a Biome 1 replay to prove a route
// refuses another world's, so that replay starts both jobs.
export const JOBS = {
  slow: ['src/level/biome-1/**', 'scripts/{replays,routes}/biome-1-*', 'scripts/lib/{e-crown-gates,dash-gaps}.mjs', '**/*.slow.test.{ts,mjs}'],
  standings: ['functions/**', 'server/**', 'migrations/**', 'wrangler.jsonc', 'src/standings/{contract,verify,identity,fixtures,client}.ts', 'src/store/{save,climbs}.ts', 'scripts/standings-admin/**', 'vitest.config.ts'],
  'biome-2': [...BIOME_2, 'scripts/replays/biome-1-a-floor-clear.json'],
  'biome-3': BIOME_3,
  determinism: [
    'src/sim/**',
    'src/level/**',
    'src/standings/{contract,verify,fixtures}.ts',
    'src/store/{save,climbs}.ts',
    'scripts/standings-determinism.mjs',
    'scripts/lib/browser.mjs',
    'vite.config.ts',
    'scripts/replays/biome-{1,2,3}-clear.json',
    'scripts/replays/biome-1-e-crown-secrets.json',
  ],
};

const matches = (file, globs) => globs.some((glob) => matchesGlob(file, glob));

// A file in a biome's own folder or a slow test matches SHARED's wide paths too, and starts only its own job.
const isShared = (file) => matches(file, SHARED) && !matches(file, [...JOBS['biome-2'], ...BIOME_3, ...JOBS.slow]);

/** The jobs a change to `files` (repo-relative paths) needs to run. */
export function jobsFor(files) {
  const jobs = new Set();
  for (const file of files) {
    if (isShared(file)) return new Set(Object.keys(JOBS));
    if (matches(file, JOBS.determinism)) jobs.add('determinism');
    if (matches(file, JOBS.standings)) jobs.add('standings');
    if (matches(file, JOBS['biome-2'])) jobs.add('biome-2');
    else if (matches(file, BIOME_3)) jobs.add('biome-3');
    else if (matches(file, JOBS.slow)) jobs.add('slow');
  }
  return jobs;
}

// What `npm run build` bundles or loads, beyond SHARED: the build config imports the dev plugin.
const BUILT = ['src/**', 'public/**', 'index.html', 'vite.config.ts', 'server/standings/dev-plugin.ts'];

// Files fast tests read from disk rather than import, so `--changed` cannot see them, and test files themselves, which a
// whole-repo test checks belong to a project. A change to any of them runs every fast test.
const READ_BY_TESTS = ['scripts/replays/**', 'src/art/**', '**/*.test.{ts,mjs}'];

/** What the `check` job runs for a change to `files`: every fast test or only those that import a changed file, and
 * whether to build. Lint and typecheck always run whole. */
export function checksFor(files) {
  const shared = files.some(isShared);
  const all = shared || files.some((file) => matches(file, READ_BY_TESTS));
  return { tests: all ? 'all' : 'changed', build: shared || files.some((file) => matches(file, BUILT)) };
}

/** The files changed between `base` and HEAD. `--no-renames` lists both paths of a move, so moving a file a job
 * reads away still starts that job. `-z` lists each path as it is, where a plain list quotes and escapes a path with
 * an unusual character. */
export const changedSince = (base, cwd = '.') =>
  execFileSync('git', ['diff', '--name-only', '-z', '--no-renames', `${base}...HEAD`], { cwd, encoding: 'utf8' }).split('\0').filter(Boolean);
