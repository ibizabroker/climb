import { describe, expect, it } from 'vitest';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { activeWorldCopy } from '../../src/sim/solids.ts';
import { PLAYER_BODY } from '../../src/sim/player.ts';
import { DEFAULT_TUNING } from '../../src/sim/tuning.ts';
import { STEP_HZ } from '../../src/sim/types.ts';
import { worldOf } from '../../src/sim/world.ts';
import { createFairness } from './fairness.mjs';
import { createSearch, frame } from './route-search.mjs';

const tuning = DEFAULT_TUNING;
const WIDTH = 30;
const idle = (n) => Array.from({ length: n }, () => frame(0, false, false));

/**
 * A room with a 4-wide ledge on the left at height 5 and a landing ledge `gap` tiles right of it and `rise` tiles
 * higher, over a floor of thorns, and a row of thorns at height `ceiling` if given. `extra` marks more tiles as
 * { x, y, char }.
 */
function room(gap, rise = 0, { ceiling, extra = [] } = {}) {
  const rows = [];
  for (let y = 13; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(WIDTH - 2), '#'];
    if (y === 0) row.fill('#');
    if (y === 1) row.fill('^', 1, WIDTH - 1);
    if (y === 4) row.fill('#', 1, 5);
    if (y === 5) row[2] = 'S';
    if (y === 4 + rise) row.fill('#', 5 + gap, 9 + gap);
    if (y === ceiling) row.fill('^', 1, WIDTH - 1);
    for (const t of extra) if (t.y === y) row[t.x] = t.char;
    rows.push(row.join(''));
  }
  return worldOf({ id: 'room', width: WIDTH, rows });
}

/** A run standing still on the left ledge, near its right end, with the dash when `dash`. */
function standing(world, dash = false, moves = 30) {
  let run = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash }, taken: [] });
  for (const f of [...Array.from({ length: moves }, () => frame(1, false, false)), ...idle(60)]) run = stepRun(run, f, world, tuning);
  return run;
}

const goalOf = (gap, rise = 0) => ({ x: [5 + gap, 9 + gap], y: 5 + rise });

describe('route search', { timeout: 60_000 }, () => {
  it('crosses a short gap with plain moves', () => {
    const world = room(3);
    const [hit] = createSearch({ world, tuning, stepRun }).solve(standing(world), goalOf(3), { depth: 2 });
    expect(hit?.run.player.pos.y).toBe(5);
    expect(hit?.frames.some((f) => f.dashPressed)).toBe(false);
  });

  it('needs the dash for a gap too wide for a jump', () => {
    const world = room(9);
    const { solve } = createSearch({ world, tuning, stepRun });
    expect(solve(standing(world, true), goalOf(9), { depth: 2 })).toEqual([]);
    const [hit] = solve(standing(world, true), goalOf(9), { depth: 2, dash: true });
    expect(hit?.frames.some((f) => f.dashPressed)).toBe(true);
  });

  it('with potions: false, never takes a potion, even while another is active', () => {
    // Ember waits at the start ledge's end and Lumen over the landing ledge, where every landing touches it.
    const world = room(3, 0, { extra: [{ x: 4, y: 5, char: 'e' }, { x: 8, y: 5, char: 'u' }, { x: 9, y: 5, char: 'u' }, { x: 10, y: 5, char: 'u' }, { x: 11, y: 5, char: 'u' }] });
    const run = standing(world);
    expect(run.potion?.kind).toBe('ember');
    const { solve } = createSearch({ world, tuning, stepRun });
    expect(solve(run, goalOf(3), { depth: 2, potions: false })).toEqual([]);
    expect(solve(run, goalOf(3), { depth: 2 })[0]?.run.potion?.kind).toBe('lumen');
  });
});

describe('fairness', { timeout: 60_000 }, () => {
  const bar = Math.round((50 * STEP_HZ) / 1000);
  const measured = (gap, ceiling) => {
    const world = room(gap, 0, { ceiling });
    const run = standing(world);
    const [hit] = createSearch({ world, tuning, stepRun }).solve(run, goalOf(gap), { depth: 2 });
    const { measure } = createFairness({ world, tuning, stepRun, activeWorldCopy, PLAYER_BODY, STEP_HZ, bar });
    return measure(run, [...hit.frames, ...idle(STEP_HZ)]).rows.filter((r) => !r.optional);
  };

  it('passes a jump across a short gap, which lands over a wide window of press times and holds', () => {
    const [row] = measured(2);
    expect(row.p.kind).toBe('jump');
    expect(row.joint).toBe(bar);
    expect(row.below).toBe(false);
  });

  it('fails a jump under a thorn ceiling, which lands only with a hold a few steps long', () => {
    const [row] = measured(4, 8);
    expect(row.p.kind).toBe('jump');
    expect(row.joint).toBeLessThan(bar);
    expect(row.below).toBe(true);
  });
});
