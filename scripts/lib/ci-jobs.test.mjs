import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedSince, jobOfTest, jobsFor, jobsToRun } from './ci-jobs.mjs';

const jobs = (...files) => [...jobsFor(files)].sort();
const slowTests = execFileSync('git', ['ls-files', '*.slow.test.ts', '*.slow.test.mjs', '**/biome-2/**/*.test.*'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

/** Every repo file `file` reaches through relative imports, itself included. */
function imports(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
    const path = normalize(join(dirname(file), spec));
    const found = [path, `${path}.ts`, `${path}/index.ts`].find((p) => statSync(p, { throwIfNoEntry: false })?.isFile());
    if (found) imports(found, seen);
  }
  return seen;
}

describe('the skippable CI jobs', () => {
  it('all run for a change to the sim, the shared level code, the search, or CI', () => {
    for (const file of ['src/sim/tuning.ts', 'src/level/worlds.ts', 'scripts/lib/route-search.mjs', 'package.json', '.github/workflows/ci.yml']) {
      expect(jobs(file), file).toEqual(['biome-2', 'slow']);
    }
  });

  it('run only slow for a change to Biome 1 alone', () => {
    expect(jobs('src/level/biome-1/e-crown.ts', 'scripts/replays/biome-1-clear.json', 'scripts/lib/e-crown-carried.slow.test.mjs')).toEqual(['slow']);
  });

  it('run only biome-2 for a change to Biome 2 alone', () => {
    expect(jobs('src/level/biome-2/a-shore.ts', 'scripts/lib/biome-2/a-shore-gates.slow.test.mjs', 'scripts/routes/biome-2-a-shore-clear.json')).toEqual(['biome-2']);
  });

  it('run slow in place of biome-2 until package.json has test:biome-2', () => {
    const shore = ['src/level/biome-2/a-shore.ts'];
    expect([...jobsToRun(shore, {})]).toEqual(['slow']);
    expect([...jobsToRun(shore, { 'test:biome-2': 'vitest' })]).toEqual(['biome-2']);
    expect([...jobsToRun(null, {})]).toEqual(['slow']);
  });

  it('run nothing for a change no skippable test reads', () => {
    expect(jobs('src/render/scene.ts', 'scripts/lib/menus.mjs', 'index.html')).toEqual([]);
  });

  it('run slow when a Biome 1 replay is moved out of its folder', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ci-jobs-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo });
    try {
      mkdirSync(join(repo, 'scripts/replays'), { recursive: true });
      writeFileSync(join(repo, 'scripts/replays/biome-1-clear.json'), '{"frames":[]}\n');
      git('init', '-q');
      git('add', '.');
      git('commit', '-qm', 'base');
      git('mv', 'scripts/replays/biome-1-clear.json', 'notes.json');
      git('commit', '-qm', 'move');
      const changed = changedSince('HEAD~1', repo);
      expect(changed).toContain('scripts/replays/biome-1-clear.json');
      expect([...jobsFor(changed)]).toEqual(['slow']);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  // A file a skippable test imports must start that test's job when it changes, or a PR could skip the test it breaks.
  // Another biome's files may be imported (the world registry loads every world) without running its tests.
  it.each(slowTests)('start the job of %s for a change to any file it imports', (test) => {
    const job = jobOfTest(test);
    for (const file of imports(test)) {
      const started = jobsFor([file]);
      if (started.size === 1 && !started.has(job) && file.includes('/biome-')) continue;
      expect(started.has(job), `${file} does not start ${job}`).toBe(true);
    }
  });
});
