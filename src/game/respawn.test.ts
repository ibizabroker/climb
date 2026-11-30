import { describe, expect, it } from 'vitest';
import { ARRIVING_STEPS, DYING_STEPS } from '../sim/run';
import { fadeOpacity } from './respawn';

describe('fadeOpacity', () => {
  it('is clear while playing', () => {
    expect(fadeOpacity({ kind: 'playing' })).toBe(0);
  });

  it('starts to darken on the step of the death and is black on the last step of the fade out', () => {
    expect(fadeOpacity({ kind: 'dying', steps: 0 })).toBe(1 / DYING_STEPS);
    expect(fadeOpacity({ kind: 'dying', steps: DYING_STEPS - 2 })).toBeLessThan(1);
    expect(fadeOpacity({ kind: 'dying', steps: DYING_STEPS - 1 })).toBe(1);
  });

  it('is black on the step that respawns, then clears', () => {
    expect(fadeOpacity({ kind: 'arriving', steps: 0 })).toBe(1);
    expect(fadeOpacity({ kind: 'arriving', steps: ARRIVING_STEPS - 1 })).toBeCloseTo(1 / ARRIVING_STEPS);
  });
});
