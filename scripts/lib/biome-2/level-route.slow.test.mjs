import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'biome-2-route-'));
afterAll(() => rmSync(dir, { recursive: true }));

// The hop climbs seam rows of 2a-shore, which src/game/biome-2/world.test.ts holds fixed.
it('writes a replay in the world a route names', () => {
  const route = join(dir, 'route.json');
  const out = join(dir, 'replay.json');
  writeFileSync(route, JSON.stringify({ world: 'biome-2', start: null, hops: [{ x: [10, 17], y: 2 }], end: 60 }));
  execFileSync('node', ['scripts/level-route.mjs', route, '--out', out], { stdio: 'pipe' });
  expect(JSON.parse(readFileSync(out, 'utf8')).world).toBe('biome-2');
});

it('refuses a route in a world the registry does not have', () => {
  const route = join(dir, 'nowhere.json');
  writeFileSync(route, JSON.stringify({ world: 'biome-9', start: null, hops: [], end: 60 }));
  expect(() => execFileSync('node', ['scripts/level-route.mjs', route], { stdio: 'pipe' })).toThrow(/no world biome-9/);
});

it("refuses a replay hop from another world than the route's", () => {
  const route = join(dir, 'other-world.json');
  writeFileSync(route, JSON.stringify({ world: 'biome-2', start: null, hops: [{ replay: 'biome-1-a-floor-clear' }], end: 60 }));
  expect(() => execFileSync('node', ['scripts/level-route.mjs', route], { stdio: 'pipe' })).toThrow(/biome-1-a-floor-clear plays in biome-1, and this route plays in biome-2/);
});
