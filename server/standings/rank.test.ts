import { describe, expect, it } from 'vitest';
import { compareScores, type Score } from '../../src/standings/contract.js';
import { seedsInClimb } from '../../src/standings/verify';
import {
  EMPTY_INDEX,
  MAX_TOTAL_STEPS,
  chunkIdAtRank,
  chunkIdFor,
  entryAt,
  rankOf,
  sortKeyOf,
  totalOfKey,
  type Chunk,
  type ChunkId,
  type Entry,
  type RankIndex,
  type SortKey,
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

const entry = (key: number, seq: number): Entry => ({ key: key as SortKey, seq });

/** An index and its chunk rows, built by hand from the chunks in board order. */
function boardOf(...lists: Entry[][]): { index: RankIndex; chunks: Map<ChunkId, Chunk> } {
  const chunks = new Map<ChunkId, Chunk>();
  const refs = lists.map((list, at) => {
    const id = (at + 1) as ChunkId;
    chunks.set(id, list);
    return { first: list[0]!, count: list.length, id };
  });
  return { index: { total: refs.reduce((sum, ref) => sum + ref.count, 0), chunks: refs }, chunks };
}

describe('lookups', () => {
  const { index, chunks } = boardOf([entry(10, 1), entry(20, 2)], [entry(30, 3), entry(40, 4)], [entry(50, 5)]);
  const only = (id: ChunkId | null) => (id === null ? new Map<ChunkId, Chunk>() : new Map([[id, chunks.get(id)!]]));

  it('answers on an empty board', () => {
    expect(rankOf(EMPTY_INDEX, new Map(), entry(5, 1))).toBe(1);
    expect(chunkIdFor(EMPTY_INDEX, entry(5, 1))).toBeNull();
    expect(chunkIdAtRank(EMPTY_INDEX, 1)).toBeNull();
    expect(entryAt(EMPTY_INDEX, new Map(), 1)).toBeNull();
  });

  it('ranks any entry by the entries before it, reading only the chunk chunkIdFor names', () => {
    const cases: [Entry, number][] = [
      [entry(5, 9), 1],
      [entry(20, 1), 2],
      [entry(20, 2), 2],
      [entry(20, 3), 3],
      [entry(30, 3), 3],
      [entry(35, 1), 4],
      [entry(50, 5), 5],
      [entry(99, 1), 6],
    ];
    for (const [item, rank] of cases) expect(rankOf(index, only(chunkIdFor(index, item)), item)).toBe(rank);
  });

  it('finds the entry at a rank, reading only the chunk chunkIdAtRank names', () => {
    const all = [...chunks.values()].flat();
    for (let rank = 1; rank <= all.length; rank++) expect(entryAt(index, only(chunkIdAtRank(index, rank)), rank)).toEqual(all[rank - 1]);
    for (const rank of [0, -1, 1.5, all.length + 1]) {
      expect(chunkIdAtRank(index, rank)).toBeNull();
      expect(entryAt(index, new Map(), rank)).toBeNull();
    }
  });

  it('throws when the chunk the walk reaches was not loaded', () => {
    expect(() => rankOf(index, only(1 as ChunkId), entry(45, 1))).toThrow('rank chunk 2 was not loaded');
  });
});
