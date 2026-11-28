import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { STEP_HZ } from '../sim/types';
import { createBlink } from './blink';

const B = UMBO.motion.eyes.blink;
const MINUTE = 60 * STEP_HZ;

function blinkStarts(seed: number, steps = MINUTE): number[] {
  const blink = createBlink(seed);
  const open = Array.from({ length: steps }, () => blink.step(false));
  return open.flatMap((value, i) => (value < 1 && open[i - 1] === 1 ? [i] : []));
}

describe('createBlink', () => {
  it('blinks at gaps inside the designed range', () => {
    const starts = blinkStarts(7);
    const gapsMs = starts.slice(1).map((at, i) => ((at - starts[i]!) * 1000) / STEP_HZ);
    expect(starts.length).toBeGreaterThan(10);
    expect(Math.min(...gapsMs)).toBeGreaterThanOrEqual(B.everyMs[0] - 10);
    expect(Math.max(...gapsMs)).toBeLessThanOrEqual(B.everyMs[1] + 10);
  });

  it('blinks on the same steps for the same seed and on other steps for another', () => {
    expect(blinkStarts(7)).toEqual(blinkStarts(7));
    expect(blinkStarts(8)).not.toEqual(blinkStarts(7));
  });

  it('closes to the designed minimum and is open again within the blink time', () => {
    const blink = createBlink(1);
    const open = Array.from({ length: 30 }, (_, i) => blink.step(i === 0));
    const blinkSteps = Math.ceil(((B.closeMs + B.holdMs + B.openMs) * STEP_HZ) / 1000);
    expect(open[0]).toBe(1);
    expect(Math.min(...open)).toBeCloseTo(B.minOpen, 6);
    expect(open.slice(blinkSteps).every((value) => value === 1)).toBe(true);
  });
});
