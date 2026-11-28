import { describe, expect, it } from 'vitest';
import PARITY from '../art/umbo/parity.json';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { RigEvent, RigFacts } from './facts';
import type { Pose } from './pose';
import { createRig } from './rig';
import { partTransforms, type PartId } from './transforms';

/** The sheet's 80 ms look follow has faded below the tolerance this long after a scripted look ends. */
const LOOK_FADE_STEPS = 120;
const TOLERANCE = 1e-3;
/** Near a wall the game moves the cap sideways and floors the front tassel, which the sheet does not. wall-clearance.test.ts checks them there. */
const CAP_PARTS: ReadonlySet<PartId> = new Set(['tassel_back', 'cap_under', 'cap', 'cap_spots', 'tassel_front']);

type Input = [mode: 'ground' | 'air' | 'wall', vx: number, vy: number, event: 'takeoff' | 'land' | null, impact: number, look: 0 | 1];
interface Sample {
  readonly step: number;
  readonly pose: Pose;
  readonly parts: Record<PartId, number[]>;
}
const timelines = PARITY.timelines as unknown as Record<string, { inputs: Input[]; samples: Sample[] }>;
const probes = PARITY.probes as unknown as Sample[];

function factsOf([mode, vx, vy, event, impact]: Input): RigFacts {
  const events: RigEvent[] = event === 'land' ? [{ kind: 'land', impact }] : event ? [{ kind: event }] : [];
  const motion = mode === 'air' ? { kind: mode, fallTiles: 0 } : { kind: mode };
  return { facing: 1, forward: mode === 'wall' ? 0 : vx, rise: mode === 'ground' ? 0 : vy, motion, events };
}

function expectSameParts(
  actual: Record<PartId, readonly number[]>,
  expected: Sample['parts'],
  where: string,
  skip: ReadonlySet<PartId> = new Set(),
): void {
  for (const [id, map] of Object.entries(expected) as [PartId, number[]][]) {
    if (skip.has(id)) continue;
    const worst = Math.max(...map.map((value, i) => Math.abs(value - actual[id][i]!)));
    expect(worst, `${where} ${id}`).toBeLessThan(TOLERANCE);
  }
}

describe("the rig against the design sheet's own model", () => {
  it.each(Object.keys(timelines))('places every part as the sheet does on its %s timeline', (name) => {
    const { inputs, samples } = timelines[name]!;
    const rig = createRig(1);
    let lastScriptedLook = Number.NEGATIVE_INFINITY;
    const poses = inputs.map((input, step) => {
      if (input[5]) lastScriptedLook = step;
      return { pose: rig.step(factsOf(input), DEFAULT_TUNING), scriptedLook: step - lastScriptedLook < LOOK_FADE_STEPS };
    });
    expect(samples.length).toBeGreaterThan(10);
    for (const { step, pose: sheet, parts } of samples) {
      const { pose, scriptedLook } = poses[step]!;
      // The sheet scripts its blinks and some looks. The game blinks from a seed and looks where Umbo moves.
      const eye = scriptedLook ? sheet.eye : { ...pose.eye, open: sheet.eye.open };
      expectSameParts(partTransforms({ ...pose, eye }), parts, `${name} step ${step}`, pose.x > 0 ? CAP_PARTS : undefined);
      if (pose.x > 0) {
        // Clearance leaves the cap's lift and tilt and the back tassel alone, so they still match the sheet.
        const where = `${name} step ${step}`;
        expect(pose.cap.lift, `${where} cap lift`).toBeCloseTo(sheet.cap.lift, 3);
        expect(pose.cap.tilt, `${where} cap tilt`).toBeCloseTo(sheet.cap.tilt, 3);
        expect(pose.tasselBack, `${where} back tassel`).toBeCloseTo(sheet.tasselBack, 3);
      }
    }
  });

  it('places every part as the sheet does for the poses the timelines never reach', () => {
    for (const [i, { pose, parts }] of probes.entries()) expectSameParts(partTransforms(pose), parts, `probe ${i}`);
  });
});
