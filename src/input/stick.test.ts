import { describe, expect, it } from 'vitest';
import { baseCentreX, clampKnobOffset, STICK_DEADZONE_RATIO, stickDirection } from './stick';

describe('stickDirection', () => {
  const radius = 50;
  const edge = STICK_DEADZONE_RATIO * radius;

  it('holds nothing inside the deadzone, edges included', () => {
    for (const dx of [0, 1, -1, edge, -edge]) expect(stickDirection(dx, radius)).toBeNull();
  });

  it('holds a direction just past the deadzone, at full speed from there on', () => {
    expect(stickDirection(edge + 0.01, radius)).toBe('right');
    expect(stickDirection(-edge - 0.01, radius)).toBe('left');
    expect(stickDirection(radius, radius)).toBe('right');
    expect(stickDirection(-3 * radius, radius)).toBe('left');
  });

  it('switches direction across the centre', () => {
    expect([30, 0, -30].map((dx) => stickDirection(dx, radius))).toEqual(['right', null, 'left']);
  });

  it('keeps the deadzone between a quarter and a third of the radius', () => {
    expect(STICK_DEADZONE_RATIO).toBeGreaterThanOrEqual(0.25);
    expect(STICK_DEADZONE_RATIO).toBeLessThanOrEqual(0.3);
  });
});

describe('clampKnobOffset', () => {
  it('limits the knob to the radius on both sides', () => {
    expect(clampKnobOffset(80, 50)).toBe(50);
    expect(clampKnobOffset(-80, 50)).toBe(-50);
    expect(clampKnobOffset(12, 50)).toBe(12);
  });
});

describe('baseCentreX', () => {
  it('puts the base under the thumb when it fits', () => {
    expect(baseCentreX(100, 16, 216, 40)).toBe(100);
  });

  it('shifts the base inward near either edge so it stays inside the region', () => {
    expect(baseCentreX(18, 16, 216, 40)).toBe(56);
    expect(baseCentreX(214, 16, 216, 40)).toBe(176);
  });

  it('centres the base when the region is narrower than the base', () => {
    expect(baseCentreX(20, 0, 50, 40)).toBe(25);
  });
});
