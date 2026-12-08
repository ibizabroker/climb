import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { unpressableStep } from '../../src/debug/replay-frames.ts';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { entitiesOf } from '../../src/level/entities.ts';
import { loadWorld } from '../../src/level/worlds.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { worldOf } from '../../src/sim/world.ts';
import { createSearch, frame, nearWorlds } from './route-search.mjs';

const tuning = DEFAULT_TUNING;

/** Three ledges over thorns, each two tiles above and two tiles right of the one before. */
function stairs() {
  const rows = [];
  for (let y = 13; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(18), '#'];
    if (y === 0) row.fill('#');
    if (y === 1) row.fill('^', 1, 19);
    if (y === 4) row.fill('#', 1, 5);
    if (y === 6) row.fill('#', 7, 11);
    if (y === 8) row.fill('#', 13, 17);
    if (y === 5) row[2] = 'S';
    rows.push(row.join(''));
  }
  return worldOf({ id: 'stairs', width: 20, rows });
}

/** A ledge six tiles above the start, out of a jump's reach, with Wisp at the start. */
function tall() {
  const rows = [];
  for (let y = 13; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(18), '#'];
    if (y === 0) row.fill('#');
    if (y === 1) row.fill('^', 1, 19);
    if (y === 4) row.fill('#', 1, 5);
    if (y === 10) row.fill('#', 6, 10);
    if (y === 5) row.splice(2, 2, 'S', 'w');
    rows.push(row.join(''));
  }
  return worldOf({ id: 'tall', width: 20, rows });
}

/** A shaft three tiles wide, walled to the right, opening at its top onto a ledge over the wall. */
function shaft() {
  const rows = [];
  for (let y = 19; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(10), '#'];
    if (y === 0) row.fill('#');
    if (y >= 1 && y <= 14) row[4] = '#';
    if (y === 14) row.fill('#', 4, 11);
    if (y === 1) row[2] = 'S';
    rows.push(row.join(''));
  }
  return worldOf({ id: 'shaft', width: 12, rows });
}

/** A ledge beside a sheer wall whose top is at 20, with no wall across from it. */
function cliff() {
  const rows = [];
  for (let y = 26; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(18), '#'];
    if (y === 0) row.fill('#');
    if (y === 1) row.fill('^', 1, 12);
    if (y === 2) row.fill('#', 8, 12);
    if (y <= 20) row.fill('#', 12, 20);
    if (y === 3) row[10] = 'S';
    rows.push(row.join(''));
  }
  return worldOf({ id: 'cliff', width: 20, rows });
}

describe('route search', { timeout: 60_000 }, () => {
  it('lets go of a jump still held from the step before, so every press is one keys can make', () => {
    const world = stairs();
    let run = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: false }, taken: [] });
    for (let i = 0; i < 60; i++) run = stepRun(run, frame(0, false, false), world, tuning);
    const held = [frame(0, true, true), frame(0, true, false)];
    const routes = createSearch({ world, tuning, stepRun }).solve(run, { x: [13, 17], y: 9 }, { depth: 3, keep: 12, prev: held[1] }).map((h) => [...held, ...h.frames]);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.map(unpressableStep).filter((s) => s !== null)).toEqual([]);
  });

  it("lets go of the jump before Wisp's second press", () => {
    const world = tall();
    let run = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: false }, taken: [] });
    for (let i = 0; i < 60; i++) run = stepRun(run, frame(i < 10 ? 1 : 0, false, false), world, tuning);
    expect(run.potion?.kind).toBe('wisp');
    const routes = createSearch({ world, tuning, stepRun }).solve(run, { x: [6, 10], y: 11 }, { depth: 2, keep: 12 }).map((h) => h.frames);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.map(unpressableStep).filter((s) => s !== null)).toEqual([]);
  });

  it('lets go between macros of a jump held past the flight, as when a dash ends it on a wall', () => {
    const world = shaft();
    let run = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: true }, taken: [] });
    for (let i = 0; i < 30; i++) run = stepRun(run, frame(0, false, false), world, tuning);
    const routes = createSearch({ world, tuning, stepRun }).solve(run, { x: [5, 10], y: 15 }, { depth: 8, keep: 12, dash: true }).map((h) => h.frames);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.map(unpressableStep).filter((s) => s !== null)).toEqual([]);
  });

  it('climbs a sheer wall by dashing back to it after each wall jump', () => {
    const world = cliff();
    let run = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: true }, taken: [] });
    for (let i = 0; i < 30; i++) run = stepRun(run, frame(0, false, false), world, tuning);
    const routes = createSearch({ world, tuning, stepRun }).solve(run, { x: [12, 18], y: 21 }, { depth: 10, beam: 20, dash: true, keep: 12 }).map((h) => h.frames);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.map(unpressableStep).filter((s) => s !== null)).toEqual([]);
  });
});

describe('near worlds', { timeout: 60_000 }, () => {
  it("keeps a floor at the end of Wisp's look ahead from the bottom of a band at the top fall speed, the farthest a step reads", () => {
    const powers = { dash: false, glide: false, sling: false };
    const pressed = (top) => {
      const world = { solids: [{ left: 0, bottom: top - 1, right: 20, top }], spawn: { x: 10, y: 8 }, fallLimit: 32, height: 20, entities: entitiesOf({}), entry: powers };
      const start = startRun(world, { mode: 'normal', checkpoint: null, powers, taken: [] });
      const mode = { kind: 'airborne', origin: { via: 'drop' }, steps: 50, bufferedJump: null, fallFrom: 12 };
      const run = { ...start, potion: { kind: 'wisp', stepsLeft: 100 }, player: { pos: world.spawn, vel: { x: 0, y: -tuning.maxFallSpeed }, mode } };
      const whole = stepRun(run, frame(0, true, true), world, tuning);
      expect(stepRun(run, frame(0, true, true), nearWorlds(world, tuning)(run), tuning)).toEqual(whole);
      return whole;
    };
    // The press step falls a sixth of a tile and the look ahead 2.5 more, to 5.33.
    expect(pressed(5.4).potion).not.toBeNull();
    expect(pressed(5.3).potion).toBeNull();
  });

  const replays = ['b-hollow-clear', 'e-crown-upper'].map((name) => ['biome-1', `biome-1-${name}`]).concat(['b-sea-clear', 'd-gills-clear', 'e-ember-clear'].map((name) => ['biome-2', `biome-2-${name}`]));
  it.each(replays)('steps every state of %s, %s as the whole world does', (id, name) => {
    const world = loadWorld(id);
    const near = nearWorlds(world, tuning);
    const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
    // Every half second it also strays from the replay, stick turned and jumping, to cover falls, deaths and stray jumps.
    const turned = (f) => ({ ...f, move: f.move === 0 ? 1 : -f.move, jumpPressed: true, jumpHeld: true });
    let run = startRun(world, replay.start);
    for (const [i, f] of replay.frames.entries()) {
      const next = stepRun(run, f, world, tuning);
      if (!isDeepStrictEqual(stepRun(run, f, near(run), tuning), next)) expect.fail(`step ${i} differs`);
      if (i % 60 === 0) {
        let stray = run;
        for (let n = 0; n < 90; n++) {
          const g = n % 30 === 0 ? turned(f) : { ...turned(f), jumpPressed: false };
          const whole = stepRun(stray, g, world, tuning);
          if (!isDeepStrictEqual(stepRun(stray, g, near(stray), tuning), whole)) expect.fail(`step ${n} of the stray at ${i} differs`);
          stray = whole;
        }
      }
      run = next;
    }
  });
});
