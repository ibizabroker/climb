import { describe, expect, it } from 'vitest';
import { compareScores, type Score } from '../../src/standings/contract.js';
import { seedsInClimb } from '../../src/standings/verify';
import {
  CHUNK_MAX,
  EMPTY_INDEX,
  MAX_TOTAL_STEPS,
  chunkIdAtRank,
  chunkIdFor,
  chunkIds,
  chunksAfter,
  compareEntries,
  copyOnWrite,
  entryAt,
  insert,
  parseChunk,
  parseIndex,
  rankOf,
  rebuild,
  remove,
  replace,
  serialiseChunk,
  serialiseChunkRefs,
  sortKeyOf,
  totalOfKey,
  writesNothing,
  type Chunk,
  type ChunkId,
  type Chunks,
  type Entry,
  type IdSource,
  type RankChange,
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

/** The store's side: chunk rows by id, and the rows a call is allowed to read. */
class Rows {
  index: RankIndex = EMPTY_INDEX;
  readonly chunks = new Map<ChunkId, Chunk>();
  /** The chunks the last edit was given. */
  lastRead: Chunks = new Map();
  private next = 0;
  readonly ids: IdSource = () => ++this.next as ChunkId;

  /** What a store would read for these entries: their chunks and no others. */
  read(...entries: Entry[]): Map<ChunkId, Chunk> {
    const wanted = new Map<ChunkId, Chunk>();
    for (const wantedEntry of entries) {
      const id = chunkIdFor(this.index, wantedEntry);
      if (id !== null) wanted.set(id, this.chunks.get(id)!);
    }
    this.lastRead = wanted;
    return wanted;
  }

  apply(change: RankChange): void {
    for (const { id, chunk } of [...change.changed, ...change.added]) this.chunks.set(id, chunk);
    for (const id of change.deleted) this.chunks.delete(id);
    this.index = change.index;
    expect(new Set(this.chunks.keys())).toEqual(new Set(chunkIds(this.index)));
  }

  insert(item: Entry): RankChange {
    const change = insert(this.index, this.read(item), item, this.ids);
    this.apply(change);
    return change;
  }

  remove(item: Entry): RankChange {
    const change = remove(this.index, this.read(item), item, this.ids);
    this.apply(change);
    return change;
  }

  replace(old: Entry, next: Entry): RankChange {
    const change = replace(this.index, this.read(old, next), old, next, this.ids);
    this.apply(change);
    return change;
  }

  rank(item: Entry): number {
    return rankOf(this.index, this.read(item), item);
  }

  at(rank: number): Entry | null {
    const id = chunkIdAtRank(this.index, rank);
    return entryAt(this.index, id === null ? new Map() : new Map([[id, this.chunks.get(id)!]]), rank);
  }

  all(): Entry[] {
    return this.index.chunks.flatMap((ref) => [...this.chunks.get(ref.id)!]);
  }
}

/** The structure every edit must keep. */
function expectSound(rows: Rows, oracle: readonly Entry[]): void {
  expect(rows.all()).toEqual(oracle);
  expect(rows.index.total).toBe(oracle.length);
  for (const ref of rows.index.chunks) {
    const chunk = rows.chunks.get(ref.id)!;
    expect(chunk.length).toBeGreaterThan(0);
    expect(chunk.length).toBeLessThanOrEqual(CHUNK_MAX);
    expect(ref.count).toBe(chunk.length);
    expect(ref.first).toEqual(chunk[0]);
  }
}

describe('insert and remove', () => {
  it('puts the earlier submission first on equal keys', () => {
    const rows = new Rows();
    rows.insert(entry(7, 9));
    rows.insert(entry(7, 2));
    rows.insert(entry(7, 5));
    expect(rows.all().map((item) => item.seq)).toEqual([2, 5, 9]);
  });

  it('splits a full chunk in two at 513 and writes 2 rows for the insert', () => {
    const rows = new Rows();
    for (let seq = 1; seq <= CHUNK_MAX; seq++) rows.insert(entry(seq * 2, seq));
    expect(rows.index.chunks).toHaveLength(1);
    const change = rows.insert(entry(1001, 600));
    expect(rows.index.chunks.map((ref) => ref.count)).toEqual([256, 257]);
    expect(change.changed).toHaveLength(1);
    expect(change.added).toHaveLength(1);
    expect(change.deleted).toEqual([]);
  });

  it('writes one chunk row for an insert that does not split', () => {
    const rows = new Rows();
    for (let seq = 1; seq <= 10; seq++) rows.insert(entry(seq, seq));
    const change = rows.insert(entry(5, 99));
    expect([change.changed.length, change.added.length, change.deleted.length]).toEqual([1, 0, 0]);
  });

  it('drops a chunk that empties and moves the first key when its first entry goes', () => {
    const rows = new Rows();
    for (const item of [entry(1, 1), entry(2, 2), entry(3, 3)]) rows.insert(item);
    expect(rows.remove(entry(1, 1)).changed).toHaveLength(1);
    expect(rows.index.chunks[0]!.first).toEqual(entry(2, 2));
    rows.remove(entry(2, 2));
    const last = rows.remove(entry(3, 3));
    expect(last.deleted).toHaveLength(1);
    expect(rows.index).toEqual(EMPTY_INDEX);
    expectSound(rows, []);
  });

  it('writes nothing for a repeated insert or a remove of an entry not on the board', () => {
    const rows = new Rows();
    expect(writesNothing(rows.remove(entry(5, 1)))).toBe(true);
    expect(writesNothing(rows.insert(entry(4, 1)))).toBe(false);
    expect(writesNothing(rows.insert(entry(4, 1)))).toBe(true);
    expect(writesNothing(rows.remove(entry(4, 2)))).toBe(true);
    expect(rows.all()).toEqual([entry(4, 1)]);
  });
});

function oracleRank(oracle: readonly Entry[], item: Entry): number {
  return 1 + oracle.filter((other) => compareEntries(other, item) < 0).length;
}

describe('replace', () => {
  /** A board of `count` entries in ascending order, keys from 10. */
  function ascending(count: number): Rows {
    const rows = new Rows();
    for (let at = 0; at < count; at++) rows.insert(entry(at + 10, at + 1));
    return rows;
  }

  it('replaces within one chunk and across chunks in one change', () => {
    const rows = ascending(1000);
    expect(rows.index.chunks.length).toBeGreaterThan(2);
    const sameChunk = rows.replace(entry(11, 2), entry(12, 1077));
    expect(sameChunk.changed).toHaveLength(1);
    const acrossChunks = rows.replace(entry(1000, 991), entry(3, 5000));
    expect(acrossChunks.changed.length + acrossChunks.added.length).toBeGreaterThanOrEqual(2);
    expect(rows.rank(entry(3, 5000))).toBe(1);
    expect(rows.index.total).toBe(1000);
  });

  it('ranks the new entry from the change and the loaded chunks, with no second read', () => {
    const rows = ascending(1000);
    const change = rows.replace(entry(900, 891), entry(5, 2000));
    expect(rankOf(change.index, chunksAfter(change, rows.lastRead), entry(5, 2000))).toBe(1);
    expect(writesNothing(rows.replace(entry(5, 2000), entry(5, 2000)))).toBe(true);
    expect(rows.rank(entry(5, 2000))).toBe(1);
  });

  it('matches a sorted array through seeded random inserts, removes and replaces', () => {
    for (const seed of [1, 2, 3]) {
      const next = random(seed);
      const rows = new Rows();
      let oracle: Entry[] = [];
      let seq = 0;
      const sorted = (list: Entry[]) => list.sort(compareEntries);
      // Few distinct keys, so ties are common and seq decides.
      const fresh = () => entry(Math.floor(next() * 400), ++seq);
      for (let step = 0; step < 4000; step++) {
        const roll = next();
        if (roll < 0.55 || oracle.length === 0) {
          const item = fresh();
          rows.insert(item);
          oracle = sorted([...oracle, item]);
        } else if (roll < 0.8) {
          const gone = oracle[Math.floor(next() * oracle.length)]!;
          rows.remove(gone);
          oracle = oracle.filter((item) => item !== gone);
        } else {
          const old = oracle[Math.floor(next() * oracle.length)]!;
          const better = entry(Math.floor(next() * old.key), ++seq);
          rows.replace(old, better);
          oracle = sorted([...oracle.filter((item) => item !== old), better]);
        }
        if (step % 250 === 0) expectSound(rows, oracle);
      }
      expectSound(rows, oracle);
      expect(rows.index.chunks.length).toBeGreaterThan(1);
      for (let probe = 0; probe < 300; probe++) {
        const onBoard = oracle[Math.floor(next() * oracle.length)]!;
        const absent = entry(Math.floor(next() * 420) - 10, Math.floor(next() * seq) + 1);
        expect(rows.rank(onBoard)).toBe(oracleRank(oracle, onBoard));
        expect(rows.rank(absent)).toBe(oracleRank(oracle, absent));
        const rank = 1 + Math.floor(next() * oracle.length);
        expect(rows.at(rank)).toEqual(oracle[rank - 1]);
      }
      expect(rows.at(0)).toBeNull();
      expect(rows.at(oracle.length + 1)).toBeNull();
    }
  });

  it('stays sound when removes shrink a chunk to one entry before replaces', () => {
    for (const seed of [4, 5, 6]) {
      const next = random(seed);
      const rows = new Rows();
      let oracle: Entry[] = [];
      let seq = 0;
      for (let round = 0; round < 40; round++) {
        while (oracle.length < 1200) {
          const item = entry(1000 + Math.floor(next() * 400), ++seq);
          rows.insert(item);
          oracle.push(item);
        }
        oracle.sort(compareEntries);
        const refs = rows.index.chunks;
        const target = next() < 0.4 ? refs[0]! : refs[Math.floor(next() * refs.length)]!;
        const chunk = rows.chunks.get(target.id)!;
        const keep = chunk[Math.floor(next() * chunk.length)]!;
        const gone = new Set(chunk.filter((item) => item !== keep));
        for (const item of gone) rows.remove(item);
        oracle = oracle.filter((item) => !gone.has(item));
        for (let swap = 0; swap < 3; swap++) {
          const old = swap === 0 ? keep : oracle[Math.floor(next() * oracle.length)]!;
          const better = entry(Math.floor(next() * old.key), ++seq);
          const change = rows.replace(old, better);
          oracle = [...oracle.filter((item) => item !== old), better].sort(compareEntries);
          expect(rankOf(change.index, chunksAfter(change, rows.lastRead), better)).toBe(oracleRank(oracle, better));
        }
        expectSound(rows, oracle);
      }
    }
  });
});

describe('rebuild and copy-on-write', () => {
  it('rebuilds a board from a sorted list and refuses an unsorted one', () => {
    const sorted = Array.from({ length: 2000 }, (_, at) => entry(at * 3, at + 1));
    const rows = new Rows();
    const change = rebuild(sorted, rows.ids);
    rows.apply(change);
    expectSound(rows, sorted);
    expect(change.added).toHaveLength(rows.index.chunks.length);
    expect(rows.rank(entry(3001, 1))).toBe(1002);
    expect(rebuild([], rows.ids).index).toEqual(EMPTY_INDEX);
    expect(() => rebuild([entry(2, 1), entry(1, 2)])).toThrow();
    expect(() => rebuild([entry(1, 1), entry(1, 1)])).toThrow();
  });

  it('replaces the rank-1 entry after removes leave it alone in a rebuilt first chunk', () => {
    const sorted = Array.from({ length: 800 }, (_, at) => entry(at + 10, at + 1));
    const rows = new Rows();
    rows.apply(rebuild(sorted, rows.ids));
    for (const gone of sorted.slice(0, 383)) rows.remove(gone);
    rows.replace(sorted[383]!, entry(1, 9999));
    expectSound(rows, [entry(1, 9999), ...sorted.slice(384)]);
  });

  it('writes copy-on-write under new ids and deletes the old ones', () => {
    const rows = new Rows();
    rows.apply(rebuild(Array.from({ length: 1000 }, (_, at) => entry(at + 10, at + 1)), rows.ids));
    const before = new Set(chunkIds(rows.index));
    const item = entry(500, 4000);
    const change = copyOnWrite(insert(rows.index, rows.read(item), item, rows.ids), rows.ids);
    expect(change.changed).toEqual([]);
    expect(change.added).toHaveLength(1);
    expect(change.deleted).toHaveLength(1);
    expect(before.has(change.added[0]!.id)).toBe(false);
    expect(before.has(change.deleted[0]!)).toBe(true);
    const oracle = rows.all();
    rows.apply(change);
    expect(rows.rank(item)).toBe(oracleRank(oracle, item));
    expect(rows.index.total).toBe(1001);
  });

  it('ranks on a board of 100,000 in about 2 chunks', () => {
    const rows = new Rows();
    rows.apply(rebuild(Array.from({ length: 100_000 }, (_, at) => entry(at * 2, at + 1)), rows.ids));
    for (let probe = 0; probe < 200; probe++) expect(rows.rank(entry(probe * 997, 1))).toBeGreaterThan(0);
  });
});

describe('serialisation', () => {
  const rows = new Rows();
  rows.apply(rebuild(Array.from({ length: 900 }, (_, at) => entry(at * 5 + 1, at + 1)), rows.ids));

  it('round-trips the index and each chunk', () => {
    const json = serialiseChunkRefs(rows.index);
    expect(parseIndex(rows.index.total, json)).toEqual(rows.index);
    for (const ref of rows.index.chunks) {
      expect(parseChunk(serialiseChunk(rows.chunks.get(ref.id)!), ref)).toEqual(rows.chunks.get(ref.id));
    }
    expect(parseIndex(0, '[]')).toEqual(EMPTY_INDEX);
  });

  it('writes the documented column shapes', () => {
    expect(serialiseChunkRefs({ total: 2, chunks: [{ first: entry(7, 3), count: 2, id: 9 as ChunkId }] })).toBe('[[7,3,2,9]]');
    expect(serialiseChunk([entry(7, 3), entry(8, 4)])).toBe('[7,3,8,4]');
  });

  it('rejects an index that is malformed, unsorted, mismatched or out of range', () => {
    const bad = (total: unknown, json: string) => expect(parseIndex(total, json)).toBeNull();
    bad(1, 'not json');
    bad(1, '{}');
    bad(1, '[[1,1,1]]');
    bad(1, '[[1,1,1,"7"]]');
    bad(1, '[[1.5,1,1,7]]');
    bad(1, '[[-1,1,1,7]]');
    bad(1, `[[${2 ** 48},1,1,7]]`);
    bad(1, '[[1,0,1,7]]');
    bad(0, '[[1,1,0,7]]');
    bad(1, `[[1,1,${CHUNK_MAX + 1},7]]`);
    bad(2, '[[1,1,1,7]]');
    bad(2, '[[1,1,1,7],[1,1,1,8]]');
    bad(2, '[[2,1,1,7],[1,1,1,8]]');
    bad(2, '[[1,1,1,7],[2,1,1,7]]');
    bad(1.5, '[[1,1,1,7]]');
    bad('1', '[[1,1,1,7]]');
  });

  const ref = { first: entry(1, 1), count: 2, id: 1 as ChunkId };

  it('rejects a chunk that is malformed, empty or unsorted', () => {
    expect(parseChunk('[1,1,2,2]', ref)).toEqual([entry(1, 1), entry(2, 2)]);
    for (const json of ['nope', '{}', '[]', '[1,1,2]', '[2,2,1,1]', '[1,1,1,1]', '[1,1,"2",2]', '[1,1,2,0]', `[${2 ** 48},1]`]) {
      expect(parseChunk(json, ref)).toBeNull();
    }
    expect(parseChunk('[]', { ...ref, count: 0 })).toBeNull();
    expect(parseChunk('[1,1]', { ...ref, count: 0 })).toBeNull();
  });

  it('calls a sound chunk that disagrees with its ref stale, as a writer between the two reads leaves it', () => {
    for (const json of ['[1,1]', '[1,1,2,2,3,3]', '[2,1,3,1]', '[0,5,1,1]']) expect(parseChunk(json, ref)).toBe('stale');
  });
});
