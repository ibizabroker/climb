import { describe, expect, it } from 'vitest';
import { deriveFeel } from './feel';
import { DEFAULT_TUNING } from './tuning';

describe('deriveFeel', () => {
  it('matches the closed-form values for the default tuning', () => {
    // Rise: apex 20^2/(2*48) = 25/6 tiles in 20/48 = 5/12 s.
    // Fall gravity is 72, so the 20 tiles/s cap is hit after 20/72 s and 20^2/(2*72) = 25/9 tiles,
    // and the remaining 25/6 - 25/9 tiles fall at the cap.
    const feel = deriveFeel(DEFAULT_TUNING);
    const fall = 20 / 72 + (25 / 6 - 25 / 9) / 20;
    expect(feel.apexTiles).toBeCloseTo(25 / 6, 12);
    expect(feel.timeToApexSeconds).toBeCloseTo(5 / 12, 12);
    expect(feel.runningJumpReachTiles).toBeCloseTo(8 * (5 / 12 + fall), 12);
  });

  it('uses the uncapped fall time when the fall never reaches max fall speed', () => {
    const feel = deriveFeel({ ...DEFAULT_TUNING, maxFallSpeed: 100 });
    const fall = Math.sqrt((2 * (25 / 6)) / 72);
    expect(feel.runningJumpReachTiles).toBeCloseTo(8 * (5 / 12 + fall), 12);
  });

  it('halves the apex when gravity doubles', () => {
    const doubled = deriveFeel({ ...DEFAULT_TUNING, gravity: 96 });
    expect(doubled.apexTiles).toBeCloseTo(deriveFeel(DEFAULT_TUNING).apexTiles / 2, 12);
  });
});
