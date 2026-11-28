import { describe, expect, it } from 'vitest';
import { spawnPlayer } from '../sim/player';
import { script, simulate, type Segment } from '../sim/testkit';
import { DEFAULT_TUNING, msToSteps } from '../sim/tuning';
import type { Side } from '../sim/types';
import { TEST_ROOM } from '../sim/world';
import { readFacts, type RigFacts } from './facts';

function factsOf(...segments: readonly Segment[]): RigFacts[] {
  const start = spawnPlayer(TEST_ROOM);
  const frames = script(...segments);
  const trace = simulate(start, frames, TEST_ROOM);
  let facing: Side = 1;
  return trace.map((player, i) => {
    const facts = readFacts(facing, trace[i - 1] ?? start, player, frames[i]!, DEFAULT_TUNING);
    facing = facts.facing;
    return facts;
  });
}

const AGAINST_LEFT_WALL: Segment = { steps: 40, move: -1 };

describe('readFacts', () => {
  it('turns on the step the input reverses, while the body still skids the old way', () => {
    const facts = factsOf({ steps: 20, move: 1 }, { steps: 1, move: -1 });
    const turn = facts.at(-1)!;
    expect(facts.at(-2)!.facing).toBe(1);
    expect(turn.facing).toBe(-1);
    expect(turn.forward).toBeLessThan(0);
  });

  it('keeps the last facing while the input is neutral', () => {
    const facts = factsOf({ steps: 5, move: -1 }, { steps: 30 });
    expect(facts.at(-1)).toMatchObject({ facing: -1, motion: { kind: 'ground' } });
    expect(facts.at(-1)!.forward).toBeCloseTo(0);
  });

  it('reports a takeoff on the step a jump launches and a landing with its impact speed', () => {
    const facts = factsOf({ steps: 10 }, { steps: 60, jump: true }, { steps: 80 });
    const events = facts.flatMap((f, step) => (f.event ? [{ step, ...f.event }] : []));
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ step: 10, kind: 'takeoff' });
    expect(events[1]).toMatchObject({ kind: 'land' });
    expect(events[1]).toHaveProperty('impact', DEFAULT_TUNING.maxFallSpeed);
    expect(facts[10]).toMatchObject({ rise: DEFAULT_TUNING.jumpVelocity, motion: { kind: 'air' } });
  });

  it('measures the fall from the highest point of the jump', () => {
    const facts = factsOf({ steps: 10 }, { steps: 60, jump: true }, { steps: 80 });
    const falls = facts.flatMap((f) => (f.motion.kind === 'air' ? [f.motion.fallTiles] : []));
    expect(falls[0]).toBe(0);
    expect(Math.max(...falls)).toBeCloseTo(4.08, 1);
  });

  it('faces the wall while sliding and away from it on the wall jump, whatever is held', () => {
    const lock = msToSteps(DEFAULT_TUNING.wallJumpLockMs);
    const facts = factsOf(
      AGAINST_LEFT_WALL,
      { steps: 80, move: -1, jump: true },
      { steps: 1, move: -1 },
      { steps: lock - 1, move: -1, jump: true },
    );
    const sliding = facts.filter((f) => f.motion.kind === 'wall');
    expect(sliding.length).toBeGreaterThan(10);
    expect(sliding.every((f) => f.facing === -1 && f.forward === 0)).toBe(true);

    const wallJump = facts.slice(-(lock - 1));
    expect(wallJump[0]!.event).toEqual({ kind: 'takeoff' });
    expect(wallJump.every((f) => f.facing === 1 && f.forward > 0)).toBe(true);
  });
});
