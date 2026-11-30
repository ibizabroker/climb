import { describe, expect, it } from 'vitest';
import { SPOT_RETURN_STEPS } from '../sim/potions';
import { podPresence } from './potions';

describe('podPresence', () => {
  it('shows a ready pod whole and a taken one not at all', () => {
    expect(podPresence({ kind: 'ready' })).toBe(1);
    expect(podPresence({ kind: 'taken' })).toBe(0);
  });

  it('keeps a returning spot empty, then grows the pod back by the step it is ready', () => {
    expect(podPresence({ kind: 'returning', steps: 0 })).toBe(0);
    expect(podPresence({ kind: 'returning', steps: SPOT_RETURN_STEPS / 2 })).toBe(0);
    const late = podPresence({ kind: 'returning', steps: SPOT_RETURN_STEPS - 10 });
    expect(late).toBeGreaterThan(0.8);
    expect(late).toBeLessThan(1);
  });
});
