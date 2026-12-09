import { expect, it } from 'vitest';
import { runEvents } from '../../sim/events';
import { stepRun } from '../../sim/run';
import { NEW_CLIMB, startRun, type RunState } from '../../sim/run-types';
import { SHADOW_DELAY } from '../../sim/shadow';
import { DEFAULT_TUNING } from '../../sim/tuning';
import { IDLE_FRAME } from '../../sim/types';
import { worldOf } from '../../sim/world';

const OPEN = '#................#';

it('holds Umbo on cracked rock for as long as he stands, and drops it when the shadow walks over it', () => {
  const world = worldOf({ id: 'room', width: 18, sick: true, rows: [OPEN, OPEN, '#..S.............#', '######xxxxx#######', OPEN, OPEN, '##################'] });
  let run: RunState = startRun(world, NEW_CLIMB);
  const broke: string[] = [];
  const walk = (steps: number, move: 0 | 1 | -1) => {
    for (let i = 0; i < steps; i++) {
      const next = stepRun(run, { ...IDLE_FRAME, move }, world, DEFAULT_TUNING);
      broke.push(...runEvents(run, next, world).map(({ kind }) => kind).filter((kind) => kind === 'rockBroke'));
      run = next;
    }
  };
  walk(60, 1);
  walk(3 * SHADOW_DELAY, 0);
  expect([run.player.mode.kind, run.sick?.woken]).toEqual(['grounded', [false]]);
  const { y } = run.player.pos;
  walk(50, 1);
  expect(run.player.pos.y).toBe(y);
  walk(30, -1);
  walk(30, 1);
  walk(60, -1);
  expect([run.sick?.woken, broke]).toEqual([[true], ['rockBroke']]);
});
