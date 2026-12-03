import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, matchesGlob, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedSince, jobOfTest, jobsFor, jobsToRun } from './ci-jobs.mjs';

const jobs = (...files) => [...jobsFor(files)].sort();
const tracked = (...globs) => execFileSync('git', ['ls-files', ...globs], { encoding: 'utf8' }).split('\n').filter(Boolean);
const slowTests = tracked('*.slow.test.ts', '*.slow.test.mjs', ':(glob)**/biome-2/**/*.test.*');
const dataFiles = tracked('scripts/replays', 'scripts/routes');

/** Every repo file `file` reaches through relative imports, side-effect imports included, itself included. */
function imports(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.[^'"]+)['"]/g)) {
    const path = normalize(join(dirname(file), spec));
    const found = [path, `${path}.ts`, `${path}/index.ts`].find((p) => statSync(p, { throwIfNoEntry: false })?.isFile());
    if (!found) throw new Error(`${file} imports ${spec}, which is no file`);
    imports(found, seen);
  }
  return seen;
}

const literalsIn = (source) => [...source.matchAll(/(['"`])((?:(?!\1)[^\n])*)\1/g)].map(([, , s]) => s);

/** The replays and routes `test` reads through `files`: a literal path, or a template path whose every `${…}` a
 * literal in its own file or in `test` fills, as `scripts/replays/${name}.json` with `name: 'biome-1-clear'`. */
function dataRead(test, files) {
  const named = new Set();
  const testLiterals = literalsIn(readFileSync(test, 'utf8'));
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const literals = new Set([...literalsIn(source), ...testLiterals]);
    for (const [, path] of source.matchAll(/['"`](scripts\/(?:replays|routes)\/[^'"`\n]*)['"`]/g)) {
      const parts = path.split(/\$\{[^}]*\}/).map((part) => part.replace(/[.*+?^()[\]{}|\\$]/g, '\\$&'));
      const pattern = new RegExp(`^${parts.join('(.+)')}$`);
      for (const data of dataFiles) if (data.match(pattern)?.slice(1).every((value) => literals.has(value))) named.add(data);
    }
  }
  return named;
}

// The world registry loads every biome, so a test may reach another biome's level files without running its tests.
const viaWorlds = imports('src/level/worlds.ts');
const otherBiome = (file) => matchesGlob(file, 'src/level/biome-*/**') && viaWorlds.has(file);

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

  it('run only biome-2 for a change to the terrain, whose level limit the Biome 2 world test reads', () => {
    expect(jobs('src/render/terrain.ts')).toEqual(['biome-2']);
  });

  it('run nothing for a change no skippable test reads', () => {
    expect(jobs('src/render/scene.ts', 'scripts/lib/menus.mjs', 'index.html')).toEqual([]);
  });

  it('run slow when a Biome 1 replay is moved out of its folder', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ci-jobs-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: repo });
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

  it('have slow tests to follow', () => {
    expect(slowTests.length).toBeGreaterThan(0);
  });

  // A file a skippable test imports or reads must start that test's job when it changes, or a PR could skip the test
  // it breaks.
  it.each(slowTests)('start the job of %s for a change to any file it imports or reads', (test) => {
    const job = jobOfTest(test);
    const reached = imports(test);
    const files = [...reached].filter((file) => !otherBiome(file));
    expect([...files, ...dataRead(test, reached)].filter((file) => !jobsFor([file]).has(job)), `files that do not start ${job}`).toEqual([]);
  });
});
