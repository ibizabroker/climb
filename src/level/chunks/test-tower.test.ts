import { describe, expect, it } from 'vitest';
import { PLAYER_BODY } from '../../sim/player';
import { DEFAULT_TUNING } from '../../sim/tuning';
import type { Level } from '../chunk';
import { parseChunk } from '../chunk';
import { TEST_TOWER, TEST_TOWER_BANDS } from './test-tower';
import type { Ledge } from './test-tower';

const T = DEFAULT_TUNING;
const BODY_WIDTH = 0.7;
const MARGIN = 0.85;

const apex = (v: number) => (v * v) / (2 * T.gravity);
const fullApex = apex(T.jumpVelocity);
const cutApex = apex(T.jumpVelocity * T.jumpCutMultiplier);

function reach(v: number, rise: number): number {
  const up = v / T.gravity;
  const down = Math.sqrt((2 * (apex(v) - rise)) / (T.gravity * T.fallGravityMultiplier));
  return T.runSpeed * (up + down);
}

const level: Level = parseChunk(TEST_TOWER);

function solidAt(x: number, y: number): boolean {
  return level.solids.some((s) => s.left <= x && x < s.right && s.bottom <= y && y < s.top);
}

function standable(l: Ledge): boolean {
  for (let x = l.left; x < l.right; x++) {
    if (!solidAt(x + 0.5, l.top - 0.5)) return false;
    if (solidAt(x + 0.5, l.top + 0.5) || solidAt(x + 0.5, l.top + 1.5)) return false;
  }
  return true;
}

function horizontalGap(a: Ledge, b: Ledge): number {
  return Math.max(0, b.left - a.right, a.left - b.right);
}

describe('test tower', () => {
  it('is an 18 wide, 250 tall chunk that spawns on the floor', () => {
    expect(TEST_TOWER.width).toBe(18);
    expect(level.height).toBe(250);
    expect(level.spawn).toEqual({ x: 8.5, y: 2 });
    expect(solidAt(8.5, 1.5)).toBe(true);
  });

  it('leaves the spawn column clear for a full jump', () => {
    const { x, y } = level.spawn;
    const reachTop = y + fullApex + PLAYER_BODY.height;
    const blocking = level.solids.filter(
      (r) => r.left < x + PLAYER_BODY.halfWidth && r.right > x - PLAYER_BODY.halfWidth && r.top > y && r.bottom < reachTop,
    );
    expect(blocking).toEqual([]);
  });

  it('puts every route ledge on solid tiles with room to stand', () => {
    for (const band of TEST_TOWER_BANDS) {
      for (const ledge of band.route) expect(standable(ledge), `${band.name} ${JSON.stringify(ledge)}`).toBe(true);
    }
  });

  it('chains each band onto the one below it and ends on the top row', () => {
    TEST_TOWER_BANDS.forEach((band, i) => {
      const below = TEST_TOWER_BANDS[i - 1];
      if (below) expect(band.route[0]).toEqual(below.route.at(-1));
    });
    expect(TEST_TOWER_BANDS.at(-1)?.route.at(-1)?.top).toBe(level.height);
  });

  for (const band of TEST_TOWER_BANDS) {
    it(`keeps every ${band.name} step inside the derived apex and reach`, () => {
      const jumps = band.shaft ? band.route.slice(0, 2) : band.route;
      jumps.slice(1).forEach((next, i) => {
        const from = jumps[i]!;
        const rise = next.top - from.top;
        const gap = horizontalGap(from, next);
        const label = `${band.name} step ${i}: rise ${rise}, gap ${gap}`;
        expect(rise, label).toBeLessThanOrEqual(fullApex * MARGIN);
        expect(gap, label).toBeLessThanOrEqual(reach(T.jumpVelocity, Math.max(0, rise)) * MARGIN);
      });
    });
  }

  it('makes every gap step need more than a short hop', () => {
    const gaps = TEST_TOWER_BANDS.find((b) => b.name === 'gaps')!;
    gaps.route.slice(1).forEach((next, i) => {
      const from = gaps.route[i]!;
      const rise = next.top - from.top;
      const gap = horizontalGap(from, next);
      const hopReach = reach(T.jumpVelocity * T.jumpCutMultiplier, 0);
      expect(rise > cutApex || gap > hopReach, `gap step ${i}`).toBe(true);
    });
  });

  it('abuts every corner ledge against the one below so the head clips its corner', () => {
    const corner = TEST_TOWER_BANDS.find((b) => b.name === 'corner')!;
    corner.route.slice(1).forEach((next, i) => {
      const from = corner.route[i]!;
      expect(horizontalGap(from, next), `corner step ${i}`).toBe(0);
      expect(next.left === from.right || next.right === from.left || i === 0, `corner step ${i}`).toBe(true);
    });
  });

  it('lets a wall jump cross the shaft before it peaks', () => {
    const shaft = TEST_TOWER_BANDS.find((b) => b.name === 'shaft')!.shaft!;
    const clearance = shaft.interiorRight - shaft.interiorLeft - BODY_WIDTH;
    const toApex = T.wallJumpVelocityY / T.gravity;
    expect(clearance / T.wallJumpVelocityX).toBeLessThanOrEqual(toApex * MARGIN);
    for (const y of [shaft.wallBottom, shaft.wallTop - 1]) {
      expect(solidAt(shaft.interiorLeft - 0.5, y + 0.5)).toBe(true);
      expect(solidAt(shaft.interiorRight + 0.5, y + 0.5)).toBe(true);
      expect(solidAt(shaft.interiorLeft + 0.5, y + 0.5)).toBe(false);
    }
  });
});
