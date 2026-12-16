import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { checksFor, jobsFor } from './ci-jobs.mjs';

const jobs = (...files) => [...jobsFor(files)].sort();

it('runs every slow job for a change to the sim, the shared level code, the search, or CI', () => {
  for (const file of ['src/sim/tuning.ts', 'src/level/worlds.ts', 'scripts/lib/route-search.mjs', 'package.json', '.github/workflows/ci.yml']) {
    expect(jobs(file), file).toEqual(['biome-2', 'biome-3', 'determinism', 'slow', 'standings']);
  }
});

it("runs only a biome's own job for a change to it, the determinism check for one the verifier reads, and none for a change no slow test reads", () => {
  expect(jobs('src/level/biome-1/e-crown.ts', 'scripts/replays/biome-1-clear.json', 'scripts/lib/e-crown-carried.slow.test.mjs')).toEqual(['determinism', 'slow']);
  expect(jobs('src/level/biome-2/a-shore.ts', 'scripts/lib/biome-2/a-shore-gates.slow.test.mjs')).toEqual(['biome-2', 'determinism']);
  expect(jobs('src/level/biome-3/a.ts', 'src/game/biome-3/b.slow.test.ts', 'scripts/replays/biome-3-clear.json')).toEqual(['biome-3', 'determinism']);
  expect(jobs('src/standings/verify.ts', 'src/store/save.ts')).toEqual(['determinism', 'standings']);
  expect(jobs('scripts/standings-determinism.mjs')).toEqual(['determinism']);
  expect(jobs('src/render/terrain.ts', 'scripts/lib/menus.mjs', 'index.html')).toEqual([]);
});

it('runs no biome, slow or determinism job for a change to the standings server or client', () => {
  expect(jobs('server/standings/board.ts', 'functions/api/standings.ts', 'migrations/0001_init.sql', 'wrangler.jsonc', 'src/standings/identity.ts')).toEqual(['standings']);
  expect(jobs('scripts/standings-admin/rank.mjs')).toEqual(['standings']);
  expect(jobs('src/standings/client.ts')).toEqual(['standings']);
  expect(jobs('src/ui/standings/board.ts', 'src/store/standings.ts')).toEqual([]);
});

it('has the check job run only the fast tests a change reaches, and build only when built files change', () => {
  const checks = (...files) => checksFor(files);
  expect(checks('server/standings/board.ts', 'src/ui/standings/board.ts')).toEqual({ tests: 'changed', build: true });
  expect(checks('server/standings/board.ts', 'functions/api/standings.ts', 'scripts/standings-admin/rank.mjs')).toEqual({ tests: 'changed', build: false });
  expect(checks('src/level/biome-2/a-shore.ts')).toEqual({ tests: 'changed', build: true });
  expect(checks('src/sim/tuning.ts')).toEqual({ tests: 'all', build: true });
  expect(checks('package.json')).toEqual({ tests: 'all', build: true });
  expect(checks('.github/workflows/ci.yml')).toEqual({ tests: 'all', build: true });
  expect(checks('docs/global-standings.md')).toEqual({ tests: 'changed', build: false });
  expect(checks('scripts/replays/proving-dash.json')).toEqual({ tests: 'all', build: false });
  expect(checks('src/foo/new.test.ts')).toEqual({ tests: 'all', build: true });
  expect(checks('server/standings/dev-plugin.ts')).toEqual({ tests: 'changed', build: true });
});

it('has the ci job wait for every other job and fail when one failed or was cancelled', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const ids = [...workflow.slice(workflow.indexOf('\njobs:')).matchAll(/^ {2}([\w-]+):$/gm)].map(([, id]) => id);
  const ci = workflow.slice(workflow.indexOf('\n  ci:\n'));
  expect(ci.match(/^ {4}needs: \[([^\]]*)\]/m)?.[1].split(', ')).toEqual(ids.filter((id) => id !== 'ci'));
  expect(ci).toMatch(/^ {4}if: always\(\)$/m);
  expect(ci).toContain("- if: contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')\n        run: exit 1");
});
