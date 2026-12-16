import { describe, expect, it } from 'vitest';
import { compareScores, type Score } from '../../src/standings/contract.js';
import { seedsInClimb } from '../../src/standings/verify';
import {
  MAX_TOTAL_STEPS,
  sortKeyOf,
  totalOfKey,
} from './rank';

/** A seeded generator, so a failure repeats. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

describe('sortKeyOf', () => {
  const score = (total: number, deaths: number, collectibles: number): Score => ({ splits: [total, 0, 0], deaths, collectibles });

  it('orders like compareScores', () => {
    const next = random(7);
    for (let round = 0; round < 2000; round++) {
      const a = score(Math.floor(next() * 4), Math.floor(next() * 4), Math.floor(next() * 22));
      const b = score(Math.floor(next() * 4), Math.floor(next() * 4), Math.floor(next() * 22));
      expect(Math.sign(sortKeyOf(a)! - sortKeyOf(b)!)).toBe(Math.sign(compareScores(a, b)));
    }
  });

  it('packs the three parts into one safe integer', () => {
    const key = sortKeyOf(score(103_097, 3, 18))!;
    expect(key).toBe(103_097 * 2 ** 21 + 3 * 32 + 13);
    expect(totalOfKey(key)).toBe(103_097);
    expect(Number.isSafeInteger(sortKeyOf(score(MAX_TOTAL_STEPS - 1, 65535, 0)))).toBe(true);
  });

  it('refuses a total of 2^27 steps or more and collectibles outside 0 to 31', () => {
    expect(sortKeyOf(score(MAX_TOTAL_STEPS, 0, 0))).toBeNull();
    expect(sortKeyOf(score(MAX_TOTAL_STEPS - 1, 0, 0))).not.toBeNull();
    expect(sortKeyOf(score(100, 0, 32))).toBeNull();
    expect(sortKeyOf(score(100, 0, -1))).toBeNull();
    expect(sortKeyOf(score(100, -1, 0))).toBeNull();
    expect(sortKeyOf(score(100, 1.5, 0))).toBeNull();
  });

  it('ranks a run that took every collectible the climb holds', () => {
    expect(seedsInClimb()).toBeLessThanOrEqual(31);
    expect(sortKeyOf(score(100, 0, seedsInClimb()))).not.toBeNull();
  });

  it('counts deaths above 65535 as 65535, though compareScores orders them', () => {
    expect(sortKeyOf(score(100, 70_000, 5))).toBe(sortKeyOf(score(100, 65_535, 5)));
    expect(compareScores(score(100, 70_000, 5), score(100, 65_535, 5))).toBeGreaterThan(0);
  });
});
