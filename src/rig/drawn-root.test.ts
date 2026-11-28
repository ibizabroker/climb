import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import type { Segment } from '../sim/testkit';
import { animate, type AnimatedStep } from './testkit';

/** The most the rig's 25 ms blend moves the root in one step, in tiles, with a margin. */
const BLEND_TILES = 0.05;

const drawnX = ({ player, pose }: AnimatedStep): number =>
  player.pos.x + (pose.facing * pose.x) / UMBO.unitsPerTile;

function wander(seed: number, count: number): Segment[] {
  let state = seed;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  return Array.from({ length: count }, () => ({
    steps: 4 + Math.floor(next() * 40),
    move: ([-1, -1, 0, 1, 1] as const)[Math.floor(next() * 5)],
    jump: next() < 0.5,
  }));
}

const CLIMB_LEFT_WALL: Segment[] = [
  { steps: 40, move: -1 },
  ...Array.from({ length: 6 }, (): Segment[] => [
    { steps: 30, move: -1, jump: true },
    { steps: 12, move: -1 },
  ]).flat(),
  { steps: 200, move: 1 },
];

describe('the drawn root', () => {
  it('moves with the simulation through every wall jump and wall release, give or take the blend', () => {
    const runs = [CLIMB_LEFT_WALL, ...[1, 2, 3, 4].map((seed) => wander(seed, 200))].map((s) => animate(s));
    const leaves = { wallJump: 0, release: 0 };
    let worst = { drift: 0, at: 'nowhere' };
    for (const [i, step, before] of runs.flatMap((run) => run.slice(1).map((s, i) => [i + 1, s, run[i]!] as const))) {
      const drift = Math.abs(drawnX(step) - drawnX(before) - (step.player.pos.x - before.player.pos.x));
      if (drift > worst.drift) worst = { drift, at: `step ${i}, ${before.player.mode.kind} to ${step.player.mode.kind}` };
      if (before.player.mode.kind !== 'wallSlide' || step.player.mode.kind === 'wallSlide') continue;
      const { mode } = step.player;
      leaves[mode.kind === 'airborne' && mode.origin.via === 'wallJump' ? 'wallJump' : 'release']++;
    }
    expect(worst.drift, worst.at).toBeLessThanOrEqual(BLEND_TILES);
    expect(leaves.wallJump).toBeGreaterThanOrEqual(10);
    expect(leaves.release).toBeGreaterThanOrEqual(10);
  });
});
