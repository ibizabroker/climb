import { describe, expect, it } from 'vitest';
import { POTION_ENDING_STEPS } from '../sim/run-types';
import { endingPulse } from './hidden';

describe('endingPulse', () => {
  it('is steady until the potion is ending and starts its pulse at full', () => {
    expect(endingPulse({ kind: 'lumen', stepsLeft: POTION_ENDING_STEPS + 1 })).toBe(1);
    expect(endingPulse({ kind: 'lumen', stepsLeft: POTION_ENDING_STEPS })).toBe(1);
  });

  it('dims and never goes dark while the potion is ending', () => {
    const levels = Array.from({ length: POTION_ENDING_STEPS }, (_, k) => endingPulse({ kind: 'lumen', stepsLeft: k + 1 }));
    expect(Math.min(...levels)).toBeGreaterThan(0.15);
    expect(Math.min(...levels)).toBeLessThan(0.3);
  });
});
