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

/**
 * A 3-wide shaft from the floor between a pillar at x 1-5 and a wall at x 9, climbed to the pillar's top at `top`. The
 * wall stops `short` rows below the top.
 */
function shaft(top, short = 0) {
  const rows = [];
  for (let y = top + 6; y >= 0; y--) {
    const row = ['#', ...'.'.repeat(12), '#'];
    if (y <= 1) row.fill('#');
    if (y === 2) row[7] = 'S';
    if (y >= 2 && y < top) {
      row.fill('#', 1, 6);
      if (y < top - short) row[9] = '#';
    }
    rows.push(row.join(''));
  }
  const world = worldOf({ id: 'shaft', width: 14, rows });
  const start = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: false }, taken: [] });
  let run = start;
  for (const f of idle(30)) run = stepRun(run, f, world, tuning);
  const [hit] = createSearch({ world, tuning, stepRun }).solve(run, { x: [1, 6], y: top }, { depth: 12 });
  return { world, start, frames: [...idle(30), ...hit.frames, ...idle(STEP_HZ)] };
}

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

  const rows = (world, run, frames) => createFairness({ world, tuning, stepRun, activeWorldCopy, PLAYER_BODY, STEP_HZ, bar }).measure(run, frames).rows;

  it('measures a dash pressed on the first step, which cannot move to before the run starts', () => {
    const world = room(3);
    const frames = [frame(1, false, false, true), ...Array.from({ length: 60 }, () => frame(1, false, false)), ...idle(STEP_HZ)];
    const [row] = rows(world, standing(world, true), frames);
    expect(row.p.kind).toBe('dash');
    expect(row.early).toBe(0);
  });

  it('moves a dash early only to the step after its jump, since a dash before the jump is a ground dash', () => {
    // A two-step hop falls short of the 3-tile gap, a dash 4 steps into it crosses, and so would a dash off the ground.
    const world = room(3);
    const frames = [...idle(30), ...Array.from({ length: 40 }, (_, i) => frame(i < 16 ? 1 : 0, i < 2, i === 0, i === 4)), ...idle(160)];
    const dash = rows(world, standing(world, true), frames).find((r) => r.p.kind === 'dash');
    expect(dash.early).toBe(3);
  });

  it('fires a jump pressed before the feet land on landing, with what is left of its hold, so it moves early only so far', () => {
    // The run drops from high over the left ledge, and 3 steps after it lands jumps the 3-tile gap, holding 16 steps.
    // Pressed more than 10 steps early, it fires on landing with too little of its hold left to cross.
    const world = room(3, 0, { extra: [{ x: 2, y: 5, char: '.' }, { x: 3, y: 12, char: 'S' }] });
    const start = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: false }, taken: [] });
    let land = 0;
    for (let run = start; run.player.mode.kind !== 'grounded'; land++) run = stepRun(run, frame(0, false, false), world, tuning);
    const jump = Array.from({ length: 76 }, (_, i) => frame(1, i < 16, i === 0));
    const [row] = rows(world, start, [...idle(land + 2), ...jump, ...idle(STEP_HZ)]);
    expect(row.p.kind).toBe('jump');
    expect(row.early).toBe(10);
  });

  it('moves a jump early only as far as its buffer reaches, though the run drifts onto the ledge without it', () => {
    // Umbo drops, drifting right then braking left, onto the left ledge's lip. The jump over the 1-tile gap is pressed
    // 9 steps before the feet land. Pressed earlier than the 15-step buffer it never fires, and the run then drifts onto
    // the goal ledge with no jump at all, which is no window for the jump.
    const world = room(1, 0, { extra: [{ x: 2, y: 5, char: '.' }, { x: 2, y: 12, char: 'S' }] });
    const start = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: false }, taken: [] });
    const fall = [];
    for (let run = start, i = 0; i < 400 && !(i > 2 && run.player.mode.kind === 'grounded'); i++) {
      const f = frame(i < 40 ? 1 : -1, false, false);
      run = stepRun(run, f, world, tuning);
      fall.push(f);
    }
    const land = fall.length - 1;
    const at = land - 9;
    const frames = [...fall, ...idle(76 + STEP_HZ)].map((f, i) => ({ ...f, move: i > land && i < land + 21 ? 1 : f.move, jumpHeld: i >= at && i < at + 25, jumpPressed: i === at }));
    const [row] = rows(world, start, frames);
    expect(row.p.kind).toBe('jump');
    expect(row.optional).toBeUndefined();
    expect(row.early).toBe(6);
  });

  it('moves a dash early only to the step after a buffered jump fires, not to the step after it is pressed', () => {
    // The jump is pressed 9 steps before the feet land and fires on landing. A dash moved to before it fires is a
    // ground dash, so the dash 15 steps after the press moves early only 6 steps.
    const world = room(3, 0, { extra: [{ x: 2, y: 5, char: '.' }, { x: 3, y: 12, char: 'S' }] });
    const start = startRun(world, { mode: 'normal', checkpoint: null, powers: { dash: true }, taken: [] });
    let land = 0;
    for (let run = start; run.player.mode.kind !== 'grounded'; land++) run = stepRun(run, frame(0, false, false), world, tuning);
    const hop = Array.from({ length: 76 }, (_, i) => frame(i < 30 ? 1 : 0, i < 2, i === 0, i === 15));
    const dash = rows(world, start, [...idle(land - 9), ...hop, ...idle(STEP_HZ)]).find((r) => r.p.kind === 'dash');
    expect(dash.early).toBe(6);
  });

  const flights = (top, short = 0, late = bar) => {
    const { world, start, frames } = shaft(top, short);
    return createFairness({ world, tuning, stepRun, activeWorldCopy, PLAYER_BODY, STEP_HZ, bar }).rhythm(start, frames, { late, trials: 20, seed: 7 });
  };

  it('passes a wall-jump climb that lands in every trial with each wall jump up to 50 ms late', () => {
    const [flight] = flights(12);
    expect(flight).toMatchObject({ walls: 3, landed: 20, below: false });
  });

  it('fails a wall-jump climb that lands in fewer than 95% of its trials', () => {
    const [flight] = flights(10);
    expect(flight).toMatchObject({ walls: 2, landed: 15, below: true });
  });

  it('pushes the stick away from the wall after each improvised wall jump, which a stick left to the search does not', () => {
    // The far wall stops 2 rows under the pillar's top. The 150 ms lock ignores the stick for 18 steps, and after it the
    // push away is what carries the feet back to the pillar. With the search free to choose, the same climb lands 5.
    const [flight] = flights(11, 2);
    expect(flight).toMatchObject({ walls: 2, landed: 18, below: true });
  });

  it('pushes the stick away too when an improvised wall jump is buffered and fires later', () => {
    // With each wall jump up to 100 ms late, a few improvised presses fire a step or more after they are made.
    const [flight] = flights(16, 2, 2 * bar);
    expect(flight).toMatchObject({ walls: 4, landed: 12, below: true });
  });
});
