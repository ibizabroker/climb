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
// `biome-2` runs the biome-2 and biome-2-slow projects. Its world test checks the level against MAX_LEVEL_TILES, which
// src/render/terrain.ts owns, so terrain and the files it imports start it too.
export const JOBS = {
  slow: ['src/level/biome-1/**', 'scripts/{replays,routes}/biome-1-*', 'scripts/lib/{e-crown-gates,dash-gaps}.mjs', '**/*.slow.test.{ts,mjs}'],
  'biome-2': [...BIOME_2, 'src/render/{terrain,glsl,bands,layout,wake,marks,rock,quality}.ts', 'src/game/camera.ts'],
};

const matches = (file, globs) => globs.some((glob) => matchesGlob(file, glob));

/** The job whose tests include the test at `file`. */
export const jobOfTest = (file) => (matches(file, BIOME_2) ? 'biome-2' : 'slow');

/** The jobs a change to `files` (repo-relative paths) needs to run. */
export function jobsFor(files) {
  const jobs = new Set();
  for (const file of files) {
    if (matches(file, JOBS['biome-2'])) jobs.add('biome-2');
    else if (matches(file, JOBS.slow)) jobs.add('slow');
    else if (matches(file, SHARED)) return new Set(Object.keys(JOBS));
  }
  return jobs;
}

/** The jobs CI runs for `changed`, or all of them when it is null, given package.json's `scripts`. Until `test:biome-2`
 * exists, the slow project still holds any slow test in a biome-2 folder, so slow runs in biome-2's place. */
export function jobsToRun(changed, scripts) {
  const jobs = changed ? jobsFor(changed) : new Set(Object.keys(JOBS));
  if (!scripts['test:biome-2'] && jobs.delete('biome-2')) jobs.add('slow');
  return jobs;
}

/** The files changed between `base` and HEAD. `--no-renames` lists both paths of a move, so moving a file a job
 * reads away still starts that job. */
export const changedSince = (base, cwd = '.') =>
  execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...HEAD`], { cwd, encoding: 'utf8' }).split('\n').filter(Boolean);
