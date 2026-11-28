import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { spawnPlayer, stepPlayer } from '../sim/player';
import { script, simulate } from '../sim/testkit';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { Player } from '../sim/types';
import { TEST_ROOM } from '../sim/world';
import { createAnimator } from './animator';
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

  it('gives the same pose sequence for the same replay', () => {
    expect(animate(FULL_JUMP).map((s) => s.pose)).toEqual(animate(FULL_JUMP).map((s) => s.pose));
  });

  it('leaves the simulation exactly as it runs with no rig at all', () => {
    const frames = script({ steps: 40, move: -1 }, { steps: 30, move: -1, jump: true }, { steps: 20, move: 1 }, ...FULL_JUMP);
    const start = spawnPlayer(TEST_ROOM);
    const alone = simulate(start, frames, TEST_ROOM);

    const animator = createAnimator(1, start, DEFAULT_TUNING);
    const watched: Player[] = [];
    let player = start;
    for (const frame of frames) {
      const next = stepPlayer(player, frame, TEST_ROOM, DEFAULT_TUNING);
      animator.step(player, next, frame, DEFAULT_TUNING);
      watched.push(next);
      player = next;
    }
    expect(watched).toEqual(alone);
  });

  it('starts facing right', () => {
    const start = spawnPlayer(TEST_ROOM);
    expect(createAnimator(1, start, DEFAULT_TUNING).pose().facing).toBe(1);
  });

  it('falls with the cap lifted and the eyes wide once dead', () => {
    const start = spawnPlayer(TEST_ROOM);
    const dead: Player = { ...start, mode: { kind: 'dead' } };
    const animator = createAnimator(1, start, DEFAULT_TUNING);
    for (let i = 0; i < 90; i++) animator.step(i === 0 ? start : dead, dead, { move: 0, jumpHeld: false, jumpPressed: false }, DEFAULT_TUNING);
    const { cap, eye } = animator.pose();
    expect(cap.lift).toBeGreaterThan(M.cap.lift.float + 1);
    expect(eye.wide).toBeGreaterThan(0.9);
  });
});
