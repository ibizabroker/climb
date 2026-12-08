import { execFileSync } from 'node:child_process';
import { matchesGlob } from 'node:path';
import { expect, it } from 'vitest';
import config from '../../vitest.config';

const matches = (file, globs = []) => globs.some((glob) => matchesGlob(file, glob));
const projectsOf = (file) => config.test.projects.filter(({ test }) => matches(file, test.include) && !matches(file, test.exclude)).map(({ test }) => test.name);

it('runs every committed test file in exactly one vitest project', () => {
  const files = execFileSync('git', ['ls-files', '*.test.*'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  expect(files.length).toBeGreaterThan(0);
  expect(files.map((file) => [file, projectsOf(file)]).filter(([, names]) => names.length !== 1)).toEqual([]);
});

it('runs a Biome 2 test in the biome-2 project wherever it sits', () => {
  expect(['src/render/biome-2/sky.test.ts', 'src/level/biome-2/x.slow.test.ts', 'src/game/replays.test.ts', 'src/game/biome-3/x.test.ts', 'scripts/lib/biome-3/y.slow.test.mjs'].map(projectsOf)).toEqual([['biome-2'], ['biome-2-slow'], ['fast'], ['biome-3'], ['biome-3']]);
});
