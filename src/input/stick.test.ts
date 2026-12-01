import { describe, expect, it } from 'vitest';
import {
  baseCentreX,
  clampKnobOffset,
  STICK_ENGAGE_MAX_PX,
  STICK_ENGAGE_MIN_PX,
  STICK_ENGAGE_RATIO,
  STICK_RELEASE_MIN_PX,
  STICK_RELEASE_RATIO,
  stickDirection,
  stickEngageDistance,
  stickOriginX,
  stickReleaseDistance,
  type StickDirection,
} from './stick';

describe('stickDirection', () => {
  const radius = 43;
  const engage = stickEngageDistance(radius);
  const release = stickReleaseDistance(radius);

  it('holds nothing while resting inside the engage distance, edge included', () => {
    for (const dx of [0, 1, -1, 8, -8, release + 1, -release - 1, engage, -engage]) expect(stickDirection(dx, radius)).toBeNull();
  });

  it('starts a direction past the engage distance, at full speed from there on', () => {
    expect(stickDirection(engage + 0.01, radius)).toBe('right');
    expect(stickDirection(-engage - 0.01, radius)).toBe('left');
    expect(stickDirection(radius, radius)).toBe('right');
    expect(stickDirection(-3 * radius, radius)).toBe('left');
  });

  it('keeps a held direction until the knob is back inside the release distance', () => {
    expect(stickDirection(release + 0.01, radius, 'right')).toBe('right');
    expect(stickDirection(release, radius, 'right')).toBeNull();
    expect(stickDirection(-release - 0.01, radius, 'left')).toBe('left');
    expect(stickDirection(-release, radius, 'left')).toBeNull();
  });

  it('never flips on drift around the centre, only on a full push to the other side', () => {
    expect(stickDirection(-release - 5, radius, 'right')).toBeNull();
    expect(stickDirection(-engage, radius, 'right')).toBeNull();
    expect(stickDirection(-engage - 0.01, radius, 'right')).toBe('left');
    expect(stickDirection(engage + 0.01, radius, 'left')).toBe('right');
  });

  it('walks a wobbling thumb with no flips', () => {
    let held: StickDirection = null;
    const seen: StickDirection[] = [];
    for (const dx of [0, 6, -6, 10, -10, 12, -12, 3]) {
      held = stickDirection(dx, radius, held);
      seen.push(held);
    }
    expect(new Set(seen)).toEqual(new Set([null]));
  });

  it('scales with the radius and keeps CSS px floors on a small stick', () => {
    expect(stickEngageDistance(40)).toBe(STICK_ENGAGE_RATIO * 40);
    expect(stickEngageDistance(20)).toBe(STICK_ENGAGE_MIN_PX);
    expect(stickReleaseDistance(20)).toBe(STICK_RELEASE_MIN_PX);
    expect(stickReleaseDistance(70)).toBe(STICK_RELEASE_RATIO * 70);
  });

  it('asks for about half the radius to start and keeps a gap under it to release', () => {
    expect(STICK_ENGAGE_RATIO).toBeGreaterThanOrEqual(0.45);
    expect(STICK_ENGAGE_RATIO).toBeLessThanOrEqual(0.55);
    expect(release).toBeLessThan(engage);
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

describe('engage cap and edge origin', () => {
  it('stops the engage distance growing with the touch size', () => {
    expect(stickEngageDistance(43)).toBe(21.5);
    expect(stickEngageDistance(68)).toBe(STICK_ENGAGE_MAX_PX);
    expect(stickEngageDistance(500)).toBe(STICK_ENGAGE_MAX_PX);
    expect(stickReleaseDistance(68)).toBeLessThan(STICK_ENGAGE_MAX_PX);
  });

  it('moves the origin off the left edge so a full engage push still fits on screen', () => {
    for (const radius of [30, 43, 45.5, 68]) {
      const origin = stickOriginX(0, radius);
      expect(stickDirection(0 - origin, radius)).toBe('left');
      expect(stickOriginX(18, radius)).toBeGreaterThan(stickEngageDistance(radius));
    }
  });

  it('leaves a landing away from the edge where it fell', () => {
    expect(stickOriginX(100, 43)).toBe(100);
  });
});
