import { describe, expect, it } from 'vitest';
import { runEvents } from './events';
import { LANTERN_REACH } from './lanterns';
import { stepRun } from './run';
import { GAMER_START, NEW_CLIMB, startRun, type NormalRun, type RunState } from './run-types';
import { SPARK_SLOTS, sparkCount } from './sparks';
import { script, simulateRun } from './testkit';
import { touchesReach } from './triggers';
import { DEFAULT_TUNING } from './tuning';
import type { Vec2 } from './types';
import { worldOf, type World } from './world';

const STILL = script({ steps: 1 })[0]!;

const normal = (run: RunState): NormalRun => {
  if (run.mode !== 'normal') throw new Error('expected a normal run');
  return run;
};

function at<R extends RunState>(run: R, pos: Vec2): R {
  return { ...run, player: { ...run.player, pos } };
}

/** Every event of each step of `trace`, which ran from `start`. */
const eventsOf = (start: RunState, trace: readonly RunState[], world: World) =>
  trace.flatMap((run, i) => runEvents(trace[i - 1] ?? start, run, world));

/** A floor with two sparks, a socket right of them, and a fixed lantern on a ledge above. */
const FLOOR = worldOf({
  id: 'floor',
  width: 14,
  rows: ['#............#', '#.........L..#', '#........####.', '#............#', '#............#', '#S.kk..l.....#', '##############'],
});
const [firstSpark, secondSpark] = FLOOR.entities.sparks;
const socket = FLOOR.entities.lanterns.find((lantern) => lantern.dormant)!;
const fixed = FLOOR.entities.lanterns.find((lantern) => !lantern.dormant)!;

describe('stepSparks', () => {
  it('takes the first spark walked into and leaves the next while the slot is full', () => {
    const start = startRun(FLOOR, NEW_CLIMB);
    const trace = simulateRun(start, script({ steps: 58, move: 1 }), FLOOR);
    const run = normal(trace.at(-1)!);
    expect(run.player.pos.x).toBeGreaterThan(secondSpark!.pos.x + 0.5);
    expect(run.lit).toEqual([false, false]);
    expect(run.sparks).toBe(SPARK_SLOTS);
    expect(run.sparkTaken).toEqual([true, false]);
    expect(eventsOf(start, trace, FLOOR).filter((event) => event.kind === 'sparkTaken')).toEqual([{ kind: 'sparkTaken', spark: firstSpark!.index }]);
  });

  it('takes nothing in a gamer run, and the run keeps no spark state', () => {
    const run = stepRun(at(startRun(FLOOR, GAMER_START), firstSpark!.pos), STILL, FLOOR, DEFAULT_TUNING);
    expect(run).not.toHaveProperty('sparks');
    expect(run).not.toHaveProperty('sparkTaken');
  });
});

describe('dormant lanterns', () => {
  it('stay dark to a body that carries no spark', () => {
    const run = normal(stepRun(at(startRun(FLOOR, NEW_CLIMB), socket.base), STILL, FLOOR, DEFAULT_TUNING));
    expect(run.lit).toEqual([false, false]);
    expect(run.checkpoint).toBeNull();
  });

  it('light with a carried spark, spend it, become the checkpoint, and say they were kindled', () => {
    const start = at(startRun(FLOOR, { ...NEW_CLIMB, sparks: sparkCount(1) }), socket.base);
    const run = normal(stepRun(start, STILL, FLOOR, DEFAULT_TUNING));
    expect(run).toMatchObject({ sparks: 0, checkpoint: socket.index });
    expect(runEvents(start, run, FLOOR)).toEqual([
      { kind: 'lanternLit', lantern: socket.index },
      { kind: 'lanternKindled', lantern: socket.index },
    ]);
  });

  it('light on the step after a spark is taken under them, since sparks come after lanterns', () => {
    const touching = { x: firstSpark!.pos.x, y: 1 };
    const world = worldOf({ id: 'both', width: 6, rows: ['#....#', '#Slk.#', '######'] });
    expect(touchesReach(at(startRun(world, NEW_CLIMB), touching).player, world.entities.lanterns[0]!.base, LANTERN_REACH)).toBe(true);
    const trace = simulateRun(at(startRun(world, NEW_CLIMB), { x: 3, y: 1 }), script({ steps: 2 }), world).map(normal);
    expect(trace.map(({ sparks, lit }) => [sparks, lit[0]])).toEqual([[1, false], [0, true]]);
  });

  it('spend the spark under a higher lit lantern and leave the checkpoint there', () => {
    const start = at(startRun(FLOOR, { ...NEW_CLIMB, checkpoint: fixed.index, sparks: sparkCount(1) }), socket.base);
    const run = normal(stepRun(start, STILL, FLOOR, DEFAULT_TUNING));
    expect(run).toMatchObject({ sparks: 0, checkpoint: fixed.index });
    expect(run.lit).toEqual([true, true]);
  });

  it('never light in a gamer run', () => {
    const run = stepRun(at(startRun(FLOOR, GAMER_START), socket.base), STILL, FLOOR, DEFAULT_TUNING);
    expect(run).not.toHaveProperty('lit');
  });
});
