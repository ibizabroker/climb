import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { RigFacts } from './facts';
import type { Pose } from './pose';
import { createRig } from './rig';

const M = UMBO.motion;
const STANDING: RigFacts = { facing: 1, forward: 0, rise: 0, motion: { kind: 'ground' }, events: [] };
const HARDEST_LANDING: RigFacts = {
  ...STANDING,
  events: [{ kind: 'land', impact: DEFAULT_TUNING.maxFallSpeed }],
};

const LAUNCH: RigFacts = { facing: 1, forward: 0, rise: 20, motion: { kind: 'air', fallTiles: 0 }, events: [] };
const TAKEOFF: RigFacts = { ...LAUNCH, events: [{ kind: 'takeoff' }] };

function poses(facts: (step: number) => RigFacts, steps: number): Pose[] {
  const rig = createRig(1);
  return Array.from({ length: steps }, (_, step) => rig.step(facts(step), DEFAULT_TUNING));
}

describe('createRig', () => {
  it('keeps the squash in bounds under the hardest landing, repeated, and settles after', () => {
    const run = poses((step) => (step < 300 && step % 20 === 0 ? HARDEST_LANDING : STANDING), 600);
    const heights = run.map((pose) => pose.sy);
    const widths = run.map((pose) => pose.sx);

    expect(Math.min(...heights)).toBeGreaterThan(0.6);
    expect(Math.min(...heights)).toBeLessThan(0.85);
    expect(Math.max(...heights)).toBeLessThan(1.25);
    expect(Math.max(...widths)).toBeLessThan(1.35);
    expect(Math.min(...widths)).toBeGreaterThan(0.8);
    expect(Math.abs(run.at(-1)!.sy - 1)).toBeLessThanOrEqual(M.squash.idleBreath + 0.005);
  });

  it('clamps the tassels at their largest angle however hard the landings kick them', () => {
    const run = poses(() => HARDEST_LANDING, 400);
    const widest = Math.max(...run.flatMap((p) => [Math.abs(p.tasselBack), Math.abs(p.tasselFront)]));
    expect(widest).toBe(M.tassel.maxAngle);
  });

  it('pops the body down on the takeoff step before it stretches into the rise', () => {
    const run = poses((step) => (step === 0 ? TAKEOFF : LAUNCH), 20);
    expect(run[0]!.sy).toBeLessThan(1 + M.squash.takeoffPop / 2);
    expect(Math.max(...run.map((pose) => pose.sy))).toBeGreaterThan(1 + M.squash.rise / 2);
  });

  it('pops for the takeoff and still kicks the tassels and squeezes the eyes for a landing on the same step', () => {
    const both = poses((step) => (step === 0 ? { ...TAKEOFF, events: [...HARDEST_LANDING.events, ...TAKEOFF.events] } : LAUNCH), 12);
    const takeoff = poses((step) => (step === 0 ? TAKEOFF : LAUNCH), 12);

    expect(both[0]!.sy).toBeCloseTo(takeoff[0]!.sy, 9);
    expect(Math.min(...both.map((pose) => pose.eye.open))).toBeCloseTo(M.eyes.blink.minOpen, 6);
    expect(Math.min(...takeoff.map((pose) => pose.eye.open))).toBe(1);
    expect(both[6]!.tasselBack - takeoff[6]!.tasselBack).toBeGreaterThan(10);
  });

  it("leans into a dash on the spec's lean, with the cap pinned back, the tassels straight behind, and the lids set", () => {
    const DASH: RigFacts = { facing: 1, forward: M.dash.speedTilesPerSec, rise: 0, motion: { kind: 'dash' }, events: [] };
    const held = poses(() => DASH, 22).at(-1)!;
    expect(held.lean).toBeCloseTo(M.dash.lean, 1);
    expect(held.armBack).toBeCloseTo(M.dash.armBack, 1);
    expect(held.footFront.turn).toBeCloseTo(M.dash.footFront[2], 1);
    expect(held.eye.lid).toBeCloseTo(M.eyes.determined.lid, 2);
    expect(held.cap.tilt).toBeLessThan(M.cap.restTilt);
    expect(held.tasselBack).toBeGreaterThan(M.tassel.dashTrail / 2);
    expect(held.tasselFront).toBeGreaterThan(M.tassel.dashTrail / 2);
  });
});
