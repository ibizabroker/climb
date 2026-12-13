import { describe, expect, it } from 'vitest';
import { clockOutlivesDeath, isBestClimb, isWhole, LADDER, parseClimbs, parseSplits, totalSteps, type FinishedClimb } from './climbs';

const splits = { 'biome-1': 100, 'biome-2': 250, 'biome-3': 400 };
const climb: FinishedClimb = { mode: 'gamer', splits, steps: 750, at: '2026-12-10T12:00:00.000Z' };

describe('a climb in splits', () => {
  it('meets the biomes bottom to top, and is whole only with every one timed', () => {
    expect(LADDER).toEqual(['biome-1', 'biome-2', 'biome-3']);
    expect(totalSteps(splits)).toBe(750);
    expect(isWhole(splits)).toBe(true);
    expect(isWhole({ 'biome-2': 250, 'biome-3': 400 })).toBe(false);
  });

  it('keeps a Gamer clock running through a death above Biome 1 only', () => {
    expect((['biome-1', 'biome-2', 'biome-3', 'test-tower'] as const).map(clockOutlivesDeath)).toEqual([false, true, true, false]);
  });

  it('drops a bad count and a world that is no biome', () => {
    expect(parseSplits({ 'biome-1': 100, 'biome-2': -1, 'biome-3': '9', 'test-tower': 5 })).toEqual({ 'biome-1': 100 });
    for (const bad of [null, undefined, 7, 'x', []]) expect(parseSplits(bad)).toEqual({});
  });
});

describe('the finished climbs', () => {
  it('reads back what was stored, and drops what is broken', () => {
    const raw = JSON.stringify({ version: 1, climbs: [climb, null, { ...climb, mode: 'easy' }, { ...climb, splits: {} }] });
    expect(parseClimbs(raw)).toEqual([climb]);
    for (const bad of [null, '{', '3', '{"climbs":4}']) expect(parseClimbs(bad)).toEqual([]);
  });

  it('reads the deaths and seeds a climb stored, and leaves them out of one stored before them', () => {
    const counted = { ...climb, deaths: 4, collectibles: 9 };
    const raw = JSON.stringify({ version: 1, climbs: [counted, climb, { ...climb, deaths: -1, collectibles: 9 }] });
    expect(parseClimbs(raw)).toEqual([counted, climb, climb]);
  });

  it('marks a best against the same mode only', () => {
    expect(isBestClimb([climb], 'gamer', 751)).toBe(false);
    expect(isBestClimb([climb], 'gamer', 749)).toBe(true);
    expect(isBestClimb([climb], 'normal', 9000)).toBe(true);
  });
});
