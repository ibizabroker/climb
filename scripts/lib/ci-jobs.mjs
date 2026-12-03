// The CI jobs that run tests a change can skip, and the paths that start each. CI's `jobs` step asks `jobsFor` which
// to run; ci-jobs.test.mjs keeps every file a job's tests import inside that job's paths.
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

// `slow` runs the slow vitest project: Biome 1's searches and any slow test outside a biome-2 folder.
// `biome-2` runs the biome-2 and biome-2-slow projects. Its level-route test hops a Biome 1 replay to prove a route
// refuses another world's, so that replay starts both jobs.
export const JOBS = {
  slow: ['src/level/biome-1/**', 'scripts/{replays,routes}/biome-1-*', 'scripts/lib/{e-crown-gates,dash-gaps}.mjs', '**/*.slow.test.{ts,mjs}'],
  'biome-2': [...BIOME_2, 'scripts/replays/biome-1-a-floor-clear.json'],
};

const matches = (file, globs) => globs.some((glob) => matchesGlob(file, glob));

/** The job whose tests include the test at `file`. */
export const jobOfTest = (file) => (matches(file, BIOME_2) ? 'biome-2' : 'slow');

/** The jobs a change to `files` (repo-relative paths) needs to run. */
export function jobsFor(files) {
  const jobs = new Set();
  for (const file of files) {
    const biome2 = matches(file, JOBS['biome-2']);
    // A slow test in a biome-2 folder matches slow's paths too, and runs only in biome-2.
    const slow = matches(file, JOBS.slow) && !matches(file, BIOME_2);
    if (!biome2 && !slow && matches(file, SHARED)) return new Set(Object.keys(JOBS));
    if (biome2) jobs.add('biome-2');
    if (slow) jobs.add('slow');
  }
  return jobs;
}

/** The files changed between `base` and HEAD. `--no-renames` lists both paths of a move, so moving a file a job
 * reads away still starts that job. `-z` lists each path as it is, where a plain list quotes and escapes a path with
 * an unusual character. */
export const changedSince = (base, cwd = '.') =>
  execFileSync('git', ['diff', '--name-only', '-z', '--no-renames', `${base}...HEAD`], { cwd, encoding: 'utf8' }).split('\0').filter(Boolean);
