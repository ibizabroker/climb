import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { RigFacts } from './facts';
import type { Pose } from './pose';
import { createRig } from './rig';

const M = UMBO.motion;
const STANDING: RigFacts = { facing: 1, forward: 0, rise: 0, motion: { kind: 'ground' }, event: null };
const HARDEST_LANDING: RigFacts = {
  ...STANDING,
  event: { kind: 'land', impact: DEFAULT_TUNING.maxFallSpeed },
};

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
});
