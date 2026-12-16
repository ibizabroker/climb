// The CI jobs that run tests a change can skip, and the paths that start each. CI's `jobs` step asks `jobsFor` which
// to run. A push to main runs every job, so a path missing here shows up there.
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
// `standings` runs the server project in the Workers runtime: the Pages Function, its database, and the contract they share
// with the game.
// `biome-3` runs the one biome-3 project, fast and slow tests together.
// `determinism` replays the Global Standings chains in Node, Chromium and WebKit: anything the verifier's verdict reads.
// `biome-2` runs the biome-2 and biome-2-slow projects. Its level-route test hops a Biome 1 replay to prove a route
// refuses another world's, so that replay starts both jobs.
export const JOBS = {
  slow: ['src/level/biome-1/**', 'scripts/{replays,routes}/biome-1-*', 'scripts/lib/{e-crown-gates,dash-gaps}.mjs', '**/*.slow.test.{ts,mjs}'],
  standings: ['functions/**', 'server/**', 'migrations/**', 'wrangler.jsonc', 'src/standings/**', 'scripts/standings-admin/**', 'vitest.config.ts'],
  'biome-2': [...BIOME_2, 'scripts/replays/biome-1-a-floor-clear.json'],
  'biome-3': BIOME_3,
  determinism: [
    'src/sim/**',
    'src/level/**',
    'src/standings/**',
    'src/store/{save,climbs}.ts',
    'scripts/standings-determinism.mjs',
    'scripts/replays/biome-{1,2,3}-clear.json',
    'scripts/replays/biome-1-e-crown-secrets.json',
  ],
};

const matches = (file, globs) => globs.some((glob) => matchesGlob(file, glob));

/** The jobs a change to `files` (repo-relative paths) needs to run. */
export function jobsFor(files) {
  const jobs = new Set();
  for (const file of files) {
    const biome2 = matches(file, JOBS['biome-2']);
    const biome3 = matches(file, BIOME_3);
    // A slow test in a biome folder matches slow's paths too, and runs only in that biome's job.
    const slow = matches(file, JOBS.slow) && !biome2 && !biome3;
    if (!biome2 && !biome3 && !slow && matches(file, SHARED)) return new Set(Object.keys(JOBS));
    if (matches(file, JOBS.determinism)) jobs.add('determinism');
    if (biome2) jobs.add('biome-2');
    if (biome3) jobs.add('biome-3');
    if (slow) jobs.add('slow');
  }
  return jobs;
}

/** The files changed between `base` and HEAD. `--no-renames` lists both paths of a move, so moving a file a job
 * reads away still starts that job. `-z` lists each path as it is, where a plain list quotes and escapes a path with
 * an unusual character. */
export const changedSince = (base, cwd = '.') =>
  execFileSync('git', ['diff', '--name-only', '-z', '--no-renames', `${base}...HEAD`], { cwd, encoding: 'utf8' }).split('\0').filter(Boolean);
