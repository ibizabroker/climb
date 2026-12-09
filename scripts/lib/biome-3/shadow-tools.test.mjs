import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { NEW_CLIMB, startRun } from '../../../src/sim/run-types.ts';
import { stepRun } from '../../../src/sim/run.ts';
import { shadowStirs } from '../../../src/sim/shadow.ts';
import { activeWorldCopy } from '../../../src/sim/solids.ts';
import { PLAYER_BODY } from '../../../src/sim/player.ts';
import { DEFAULT_TUNING as tuning } from '../../../src/sim/tuning.ts';
import { STEP_HZ } from '../../../src/sim/types.ts';
import { worldOf } from '../../../src/sim/world.ts';
import { createFairness } from '../fairness.mjs';
import { createSearch, frame, nearWorlds } from '../route-search.mjs';

const OPEN = '#................#';
/** A room where Umbo starts sick with both powers. Rows go top first. */
const room = (...rows) => worldOf({ id: 'room', width: 18, entry: { dash: true, glide: true }, sick: true, rows });
const standing = (world) => {
  let run = startRun(world, NEW_CLIMB);
  for (let i = 0; i < 30; i++) run = stepRun(run, frame(0, false, false), world, tuning);
  return run;
};

describe('the tools with the shadow following', { timeout: 60_000 }, () => {
  it('solve a ledge that only a first flight through it wakes, and call the presses that fly through it required', () => {
    const world = room(OPEN, OPEN, OPEN, OPEN, '#......hhhh......#', OPEN, '#.S..............#', '##################');
    const start = standing(world);
    const goal = { x: [7, 11], y: 4 };
    const [hit] = createSearch({ world, tuning, stepRun }).solve(start, goal, { depth: 4, dash: true });
    expect(hit?.run.sick.woken[0]).toBe(true);
    const frames = [...hit.frames, ...Array(STEP_HZ).fill(frame(0, false, false))];
    const bar = Math.round(STEP_HZ / 20);
    const rows = (touches) => createFairness({ world, tuning, stepRun, activeWorldCopy, shadowStirs: touches, PLAYER_BODY, STEP_HZ, bar }).measure(start, frames).rows;
    expect([shadowStirs, () => true].map((touches) => rows(touches).map((row) => row.optional === true))).toEqual([[false, false, false], [true, true, false]]);
  });

  it('solve a way up through a cracked lid, and call the bump that breaks it required', () => {
    const world = room(OPEN, OPEN, OPEN, OPEN, OPEN, '#######xxxx#######', OPEN, OPEN, '#.......S........#', '##################');
    const start = standing(world);
    const search = createSearch({ world, tuning, stepRun, shadowStirs });
    const [broken] = search.solve(start, { x: [1, 17], y: 1, gone: [8, 4] }, { depth: 2 });
    const [up] = search.solve(broken.run, { x: [1, 17], y: 5 }, { depth: 6, prev: broken.frames.at(-1) });
    expect(up?.run.sick.woken[0]).toBe(true);
    const frames = [...broken.frames, ...up.frames, ...Array(STEP_HZ).fill(frame(0, false, false))];
    const { rows } = createFairness({ world, tuning, stepRun, activeWorldCopy, shadowStirs, PLAYER_BODY, STEP_HZ, bar: Math.round(STEP_HZ / 20) }).measure(start, frames);
    expect(rows[0].optional).toBeUndefined();
  });

  it('keep a ledge the shadow wakes far above Umbo in the near world', () => {
    const world = room(OPEN, OPEN, '#.S..hhhh........#', '####.............#', ...Array(20).fill(OPEN), '##################');
    const near = nearWorlds(world, tuning);
    let run = standing(world);
    for (let i = 0; i < 180; i++) {
      const f = frame(1, false, false, i === 0);
      const next = stepRun(run, f, world, tuning);
      if (!isDeepStrictEqual(stepRun(run, f, near(run), tuning), next)) expect.fail(`step ${i} differs`);
      run = next;
    }
    expect([run.sick.woken[0], run.player.pos.y < 8]).toEqual([true, true]);
  });
});
