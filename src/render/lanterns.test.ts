import { describe, expect, it } from 'vitest';
import { LANTERN_REACH } from '../sim/lanterns';
import { drawnLantern } from './lanterns';

describe('drawnLantern', () => {
  it('is the reach the sim lights a lantern within, to a twentieth of a tile on each side', () => {
    const drawn = drawnLantern();
    for (const side of ['left', 'bottom', 'right', 'top'] as const) expect(LANTERN_REACH[side], side).toBeCloseTo(drawn[side], 1);
  });
});
