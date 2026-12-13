import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { jobsFor } from './ci-jobs.mjs';

const jobs = (...files) => [...jobsFor(files)].sort();

it('runs every slow job for a change to the sim, the shared level code, the search, or CI', () => {
  for (const file of ['src/sim/tuning.ts', 'src/level/worlds.ts', 'scripts/lib/route-search.mjs', 'package.json', '.github/workflows/ci.yml']) {
    expect(jobs(file), file).toEqual(['biome-2', 'biome-3', 'determinism', 'slow']);
  }
});

it("runs only a biome's own job for a change to it, the determinism check for one the verifier reads, and none for a change no slow test reads", () => {
  expect(jobs('src/level/biome-1/e-crown.ts', 'scripts/replays/biome-1-clear.json', 'scripts/lib/e-crown-carried.slow.test.mjs')).toEqual(['determinism', 'slow']);
  expect(jobs('src/level/biome-2/a-shore.ts', 'scripts/lib/biome-2/a-shore-gates.slow.test.mjs')).toEqual(['biome-2', 'determinism']);
  expect(jobs('src/level/biome-3/a.ts', 'src/game/biome-3/b.slow.test.ts', 'scripts/replays/biome-3-clear.json')).toEqual(['biome-3', 'determinism']);
  expect(jobs('src/standings/verify.ts', 'src/store/save.ts', 'scripts/standings-determinism.mjs')).toEqual(['determinism']);
  expect(jobs('src/render/terrain.ts', 'scripts/lib/menus.mjs', 'index.html')).toEqual([]);
});

it('has the ci job wait for every other job and fail when one failed or was cancelled', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const ids = [...workflow.slice(workflow.indexOf('\njobs:')).matchAll(/^ {2}([\w-]+):$/gm)].map(([, id]) => id);
  const ci = workflow.slice(workflow.indexOf('\n  ci:\n'));
  expect(ci.match(/^ {4}needs: \[([^\]]*)\]/m)?.[1].split(', ')).toEqual(ids.filter((id) => id !== 'ci'));
  expect(ci).toMatch(/^ {4}if: always\(\)$/m);
  expect(ci).toContain("- if: contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')\n        run: exit 1");
});
