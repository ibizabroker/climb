import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, matchesGlob, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedSince, jobOfTest, jobsFor } from './ci-jobs.mjs';

const jobs = (...files) => [...jobsFor(files)].sort();
const tracked = (...globs) => execFileSync('git', ['ls-files', ...globs], { encoding: 'utf8' }).split('\n').filter(Boolean);
const slowTests = tracked('*.slow.test.ts', '*.slow.test.mjs', ':(glob)**/biome-2/**/*.test.*');
const dataFiles = tracked('scripts/replays', 'scripts/routes');

const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** Every repo file `file` reaches, itself included: through relative imports, side-effect imports included, and
 * through the repo scripts and modules it names by path, as `execFileSync('node', ['scripts/level-route.mjs'])` runs
 * one and `load('src/level/worlds.ts')` imports one. */
function imports(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  for (const [, spec] of source.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.[^'"]+)['"]/g)) {
    const path = normalize(join(dirname(file), spec));
    const found = [path, `${path}.ts`, `${path}/index.ts`].find(isFile);
    if (!found) throw new Error(`${file} imports ${spec}, which is no file`);
    imports(found, seen);
  }
  for (const [, path] of source.matchAll(/['"`]((?:src|scripts)\/[\w./-]+\.(?:ts|mjs))['"`]/g)) if (isFile(path)) imports(path, seen);
  return seen;
}

const literalsIn = (source) => [...source.matchAll(/(['"`])((?:(?!\1)[^\n])*)\1/g)].map(([, , s]) => s);
const DATA_DIRS = ['scripts/replays', 'scripts/routes'];
// Reached files that name replays or routes without a read dataRead can name, and why each is safe to skip.
const UNNAMED_READS = {
  'src/level/chunks/stress-tall.ts': 'says replays in prose',
  'src/game/replay-golden.ts': 'takes replays as an argument',
  'scripts/lib/biome-2/gates.mjs': "reads the replay its caller names, and a caller's literal name resolves",
};

/**
 * The replays and routes `file` reads, and each read it makes whose files it cannot name. `literals` are the test's,
 * which may fill the file's template paths. A path names data from the repo root, after a leading `${root}`, or from
 * `file` when it starts with `.`, as `new URL(…, import.meta.url)` does. A template path reads the data files whose
 * every `${…}` a literal in `file` or `literals` fills, as `scripts/replays/${name}.json` with `name: 'biome-1-clear'`.
 * A data folder named whole, as `readdirSync(DIR)` or `join(DIR, file)` with `DIR = 'scripts/replays'` read it, reads
 * the files in it that start with a `startsWith('…')` literal in `file`, or every file when it has none. A template
 * path no literal fills is unresolved, and so is a file that names replays or routes and reads none, unless
 * UNNAMED_READS lists it.
 */
function readsIn(file, source, literals = []) {
  const read = [];
  const unresolved = [];
  const own = literalsIn(source);
  const known = new Set([...own, ...literals]);
  const prefixes = [...source.matchAll(/startsWith\(\s*['"`]([^'"`]+)['"`]/g)].map(([, prefix]) => prefix);
  let reads = false;
  for (const literal of own) {
    const path = (literal.startsWith('.') ? join(dirname(file), literal) : literal.replace(/^\$\{[^}]*\}/, '')).replace(/\/$/, '');
    const dir = DATA_DIRS.find((d) => path === d || path.startsWith(`${d}/`));
    if (!dir) continue;
    reads = true;
    if (path === dir) {
      const inDir = dataFiles.filter((data) => data.startsWith(`${dir}/`));
      read.push(...(prefixes.length ? inDir.filter((data) => prefixes.some((p) => data.startsWith(`${dir}/${p}`))) : inDir));
      continue;
    }
    const parts = path.split(/\$\{[^}]*\}/).map((part) => part.replace(/[.*+?^()[\]{}|\\$]/g, '\\$&'));
    const pattern = new RegExp(`^${parts.join('(.+)')}$`);
    const fits = dataFiles.map((data) => data.match(pattern)).filter(Boolean);
    const named = fits.filter((fit) => fit.slice(1).every((value) => known.has(value))).map(([data]) => data);
    if (fits.length && !named.length) unresolved.push(`${file}: ${literal}`);
    read.push(...named);
  }
  if (!reads && /\b(?:replays|routes)\b/.test(source)) unresolved.push(file);
  return { read, unresolved: file in UNNAMED_READS ? [] : unresolved };
}

/** The replays and routes `test` reads through `files`, and the reads among them whose files it cannot name. */
function dataRead(test, files) {
  const literals = literalsIn(readFileSync(test, 'utf8'));
  const reads = [...files].map((file) => readsIn(file, readFileSync(file, 'utf8'), literals));
  return { read: new Set(reads.flatMap((r) => r.read)), unresolved: reads.flatMap((r) => r.unresolved) };
}

// The world registry loads every biome, so a test may reach another biome's level files without running its tests.
const viaWorlds = imports('src/level/worlds.ts');
const otherBiome = (file) => matchesGlob(file, 'src/level/biome-*/**') && viaWorlds.has(file);

describe('the CI workflow', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const ids = [...workflow.slice(workflow.indexOf('\njobs:')).matchAll(/^ {2}([\w-]+):$/gm)].map(([, id]) => id).filter((id) => id !== 'ci');

  it('has the ci job wait for every other job', () => {
    const needs = workflow.match(/^ {2}ci:\n {4}needs: \[([^\]]*)\]/m)?.[1].split(',').map((id) => id.trim());
    expect(needs?.sort()).toEqual([...ids].sort());
  });

  it('runs each skippable job only when its paths change, the biome-2 slow gates in two shards', () => {
    for (const id of ['slow', 'biome-2', 'biome-2-slow']) {
      const output = id === 'biome-2-slow' ? 'biome-2' : id;
      expect(workflow, id).toMatch(new RegExp(`^ {2}${id}:\\n {4}needs: changes\\n {4}if: needs\\.changes\\.outputs\\.${output} == 'true'`, 'm'));
    }
    expect(workflow).toContain('npm run test:biome-2:slow -- --shard=${{ matrix.shard }}/2');
  });
});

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

  it('run both for a change to the Biome 1 replay the Biome 2 level-route test hops', () => {
    expect(jobs('scripts/replays/biome-1-a-floor-clear.json')).toEqual(['biome-2', 'slow']);
  });

  it('run nothing for a change no skippable test reads', () => {
    expect(jobs('src/render/terrain.ts', 'src/game/camera.ts', 'scripts/lib/menus.mjs', 'index.html')).toEqual([]);
  });

  /** The files changed by `change`, run in a new repo whose one commit holds `file`. */
  function changedIn(file, change) {
    const repo = mkdtempSync(join(tmpdir(), 'ci-jobs-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: repo });
    try {
      mkdirSync(join(repo, dirname(file)), { recursive: true });
      writeFileSync(join(repo, file), '{"frames":[]}\n');
      git('init', '-q');
      git('add', '.');
      git('commit', '-qm', 'base');
      change(git, repo);
      git('commit', '-qam', 'change');
      return changedSince('HEAD~1', repo);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  }

  it('run slow when a Biome 1 replay is moved out of its folder', () => {
    const changed = changedIn('scripts/replays/biome-1-clear.json', (git) => git('mv', 'scripts/replays/biome-1-clear.json', 'notes.json'));
    expect(changed).toContain('scripts/replays/biome-1-clear.json');
    expect([...jobsFor(changed)]).toEqual(['slow']);
  });

  it('run slow for a change to a Biome 1 replay with a non-ASCII name', () => {
    const file = 'scripts/replays/biome-1-café.json';
    const changed = changedIn(file, (git, repo) => writeFileSync(join(repo, file), '{"frames":[1]}\n'));
    expect(changed).toEqual([file]);
    expect([...jobsFor(changed)]).toEqual(['slow']);
  });

  describe('read the replays and routes a file names', () => {
    const reads = (file, source, literals) => readsIn(file, source, literals).read.sort();
    const crown = ['scripts/replays/biome-1-e-crown-clear.json', 'scripts/replays/biome-1-e-crown-secrets.json', 'scripts/replays/biome-1-e-crown-upper.json'];

    it('from the repo root, after a leading root', () => {
      const source = "const name = 'biome-1-clear'; readFileSync(`${root}scripts/replays/${name}.json`)";
      expect(reads('scripts/x.mjs', source)).toEqual(['scripts/replays/biome-1-clear.json']);
    });

    it('from the file, as new URL does', () => {
      expect(reads('scripts/lib/x.mjs', "new URL('../replays/biome-1-gamer.json', import.meta.url)")).toEqual(['scripts/replays/biome-1-gamer.json']);
      expect(reads('scripts/x.mjs', 'new URL(`./replays/${name}.json`, import.meta.url)', ['biome-1-gamer'])).toEqual(['scripts/replays/biome-1-gamer.json']);
    });

    it('in a folder listed or joined whole, kept to its startsWith prefix', () => {
      const source = "const DIR = 'scripts/replays'; readdirSync(DIR).filter((f) => f.startsWith('biome-1-e-crown-')).map((f) => join(DIR, f))";
      expect(reads('src/x.ts', source)).toEqual(crown);
      expect(reads('src/x.ts', "readdirSync('scripts/routes')")).toEqual(dataFiles.filter((f) => f.startsWith('scripts/routes/')));
    });

    it('and fail closed on a read they cannot name', () => {
      expect(readsIn('src/x.ts', "readFileSync(join(base, 'replays', name))").unresolved).toEqual(['src/x.ts']);
      expect(readsIn('src/x.ts', 'readFileSync(`scripts/replays/${name}.json`)').unresolved).toEqual(['src/x.ts: scripts/replays/${name}.json']);
      expect(readsIn('scripts/lib/biome-2/gates.mjs', 'readFileSync(`scripts/replays/${replay}.json`)').unresolved).toEqual([]);
    });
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
    const { read, unresolved } = dataRead(test, reached);
    expect(unresolved, 'replay and route reads to name, or files to list in UNNAMED_READS').toEqual([]);
    expect([...files, ...read].filter((file) => !jobsFor([file]).has(job)), `files that do not start ${job}`).toEqual([]);
  });
});
