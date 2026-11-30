import { UMBO } from '../art/umbo/spec';
import { describe, expect, it } from 'vitest';
import { spawnPlayer } from '../sim/player';
import { script, simulate, type Segment } from '../sim/testkit';
import { DEFAULT_TUNING, msToSteps } from '../sim/tuning';
import { IDLE_FRAME, type Player, type Side } from '../sim/types';
import { TEST_ROOM } from '../sim/world';
import { readFacts, type RigFacts } from './facts';

function traced(...segments: readonly Segment[]): { trace: Player[]; facts: RigFacts[] } {
  const start = spawnPlayer(TEST_ROOM);
  const frames = script(...segments);
  const trace = simulate(start, frames, TEST_ROOM);
  let facing: Side = 1;
  const facts = trace.map((player, i) => {
    const step = readFacts(facing, trace[i - 1] ?? start, player, frames[i]!, DEFAULT_TUNING);
    facing = step.facing;
    return step;
  });
  return { trace, facts };
}

const factsOf = (...segments: readonly Segment[]): RigFacts[] => traced(...segments).facts;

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
    const events = facts.flatMap((f, step) => f.events.map((event) => ({ step, ...event })));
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
    expect(wallJump[0]!.events).toEqual([{ kind: 'takeoff' }]);
    expect(wallJump.every((f) => f.facing === 1 && f.forward > 0)).toBe(true);
  });

  it('reports a landing when a wall slide reaches the ground', () => {
    const { facts, trace } = traced(AGAINST_LEFT_WALL, { steps: 400, move: -1, jump: true });
    const landing = trace.findIndex((p, i) => p.mode.kind === 'grounded' && trace[i - 1]?.mode.kind === 'wallSlide');
    expect(landing).toBeGreaterThan(0);
    expect(facts[landing]!.events).toEqual([{ kind: 'land', impact: DEFAULT_TUNING.wallSlideSpeed }]);
  });

  it('reports the landing and then the takeoff when a buffered jump fires on the landing step', () => {
    const plain = traced({ steps: 10 }, { steps: 60, jump: true }, { steps: 80 }).trace;
    const lands = plain.findIndex((p, i) => i > 10 && p.mode.kind === 'grounded');
    const { facts, trace } = traced({ steps: 10 }, { steps: 60, jump: true }, { steps: lands - 75 }, { steps: 20, jump: true });

    expect(trace[lands]!.mode).toMatchObject({ kind: 'airborne', steps: 0, origin: { via: 'jump' } });
    expect(facts[lands]!.events).toEqual([{ kind: 'land', impact: DEFAULT_TUNING.maxFallSpeed }, { kind: 'takeoff' }]);
  });

  it('reports only the takeoff for a coyote jump just after walking off a ledge', () => {
    const off = traced({ steps: 60, move: 1 }).trace.findIndex((p) => p.mode.kind === 'airborne');
    const { facts, trace } = traced({ steps: off + 3, move: 1 }, { steps: 5, move: 1, jump: true });
    expect(trace[off + 3]!.mode).toMatchObject({ kind: 'airborne', steps: 0, origin: { via: 'jump' } });
    expect(facts[off + 3]!.events).toEqual([{ kind: 'takeoff' }]);
  });

  it('reads a dash as its own motion that faces the way it goes, whatever the stick says', () => {
    const at = spawnPlayer(TEST_ROOM);
    const dashing: Player = { ...at, vel: { x: -22, y: 0 }, mode: { kind: 'dash', side: -1, steps: 3, sinceGround: 0, bufferedJump: null, fallFrom: at.pos.y } };
    const facts = readFacts(1, at, dashing, { ...IDLE_FRAME, move: 1 }, DEFAULT_TUNING);
    expect(facts).toMatchObject({ facing: -1, forward: 22, rise: 0, motion: { kind: 'dash' }, events: [] });
  });

  it("dashes at the Umbo spec's speed for its time by default", () => {
    expect(DEFAULT_TUNING.dashSpeed).toBe(UMBO.motion.dash.speedTilesPerSec);
    expect(DEFAULT_TUNING.dashMs).toBe(UMBO.motion.dash.durationMs);
  });
});
