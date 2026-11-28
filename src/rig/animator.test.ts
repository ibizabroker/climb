import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { animate } from './testkit';

const M = UMBO.motion;
const FULL_JUMP = [{ steps: 30 }, { steps: 60, jump: true }, { steps: 200 }];

describe('Umbo animated from a run', () => {
  it('seats the cap on the head about 16 steps after a full jump lands', () => {
    const run = animate(FULL_JUMP);
    const landed = run.findIndex((s, i) => i > 30 && s.player.mode.kind === 'grounded');
    const seated = run.findIndex((s, i) => i >= landed && s.pose.cap.lift <= 0);

    expect(run[landed]!.pose.cap.lift).toBeGreaterThan(M.cap.lift.float);
    expect(seated - landed).toBeGreaterThanOrEqual(14);
    expect(seated - landed).toBeLessThanOrEqual(18);
  });

  it('never sinks the cap deeper into the head than its limit', () => {
    const run = animate(FULL_JUMP);
    expect(Math.min(...run.map((s) => s.pose.cap.lift))).toBeGreaterThanOrEqual(-M.cap.maxSink);
  });

  it('gives the same pose sequence for the same replay and leaves the run untouched', () => {
    const first = animate(FULL_JUMP);
    const second = animate(FULL_JUMP);
    expect(second.map((s) => s.pose)).toEqual(first.map((s) => s.pose));
    expect(second.map((s) => s.player)).toEqual(first.map((s) => s.player));
  });
});
