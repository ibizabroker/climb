/**
 * The rank index: an exact rank for any run at the cost of two stored rows, an index and one chunk.
 *
 * A board's runs sit in one sorted list of `(key, seq)` entries, cut into chunks of at most `CHUNK_MAX`. The index
 * lists the chunks in order, each with its first entry and its count. A rank adds the counts before a chunk to the
 * place inside it. Nothing here reads a database: the store reads the rows `chunkIdFor` and `chunkIdAtRank` name,
 * passes them in as a `Chunks` map, and writes back the rows a `RankChange` lists.
 */
import { scoreSteps, type Score } from '../../src/standings/contract.js';

declare const sortKeyBrand: unique symbol;
declare const chunkIdBrand: unique symbol;

/**
 * `total * 2^21 + min(deaths, 65535) * 32 + (31 - collectibles)`. A smaller key ranks higher, as `compareScores` does,
 * except that deaths above 65535 all count as 65535: two such runs with the same total and collectibles tie, and the
 * earlier submission ranks first. A climb holds at most 31 collectibles, which the test of this module checks.
 */
export type SortKey = number & { readonly [sortKeyBrand]: true };
/** The `rank_chunk` row id. A positive integer below 2^53. */
export type ChunkId = number & { readonly [chunkIdBrand]: true };

/** A run's place in a board. `seq` is the submission id, so the earlier of two equal keys ranks first. */
export interface Entry {
  readonly key: SortKey;
  readonly seq: number;
}
/** Sorted by `compareEntries`, never empty, at most `CHUNK_MAX` long. */
export type Chunk = readonly Entry[];
export interface ChunkRef {
  readonly first: Entry;
  readonly count: number;
  readonly id: ChunkId;
}
/** `chunks` is in board order and `total` is the sum of their counts. */
export interface RankIndex {
  readonly total: number;
  readonly chunks: readonly ChunkRef[];
}
/** The chunks a call needs, by id. A chunk the walk reaches and the map lacks throws: ask `chunkIdFor` first. */
export type Chunks = ReadonlyMap<ChunkId, Chunk>;
export type IdSource = () => ChunkId;

export interface ChunkWrite {
  readonly id: ChunkId;
  readonly chunk: Chunk;
}
/** What to write after an edit: the new index, and the chunk rows to update, insert and delete. A new best is 1 to 3 rows. */
export interface RankChange {
  readonly index: RankIndex;
  readonly changed: readonly ChunkWrite[];
  readonly added: readonly ChunkWrite[];
  readonly deleted: readonly ChunkId[];
}

export const CHUNK_MAX = 512;
/** `rebuild` fills chunks to this, so the first inserts after it split nothing. */
export const REBUILD_FILL = 384;
export const EMPTY_INDEX: RankIndex = { total: 0, chunks: [] };

const KEY_TOTAL_SCALE = 2 ** 21;
const KEY_DEATHS_SCALE = 32;
const MAX_DEATHS = 65535;
const MAX_COLLECTIBLES = 31;
/** 310 hours at 120 steps a second. A key holds the total in 27 bits, so the largest key is below 2^48. */
export const MAX_TOTAL_STEPS = 2 ** 27;

/** Null when the score cannot be ranked: a total of 2^27 steps or more, or collectibles outside 0 to 31. Deaths above 65535 count as 65535. */
export function sortKeyOf(score: Score): SortKey | null {
  const total = scoreSteps(score);
  if (!Number.isInteger(total) || total < 0 || total >= MAX_TOTAL_STEPS) return null;
  if (!Number.isInteger(score.deaths) || score.deaths < 0) return null;
  if (!Number.isInteger(score.collectibles) || score.collectibles < 0 || score.collectibles > MAX_COLLECTIBLES) return null;
  return (total * KEY_TOTAL_SCALE + Math.min(score.deaths, MAX_DEATHS) * KEY_DEATHS_SCALE + (MAX_COLLECTIBLES - score.collectibles)) as SortKey;
}

/** The entry's total steps, back out of its key. */
export const totalOfKey = (key: SortKey): number => Math.floor(key / KEY_TOTAL_SCALE);

export const compareEntries = (a: Entry, b: Entry): number => a.key - b.key || a.seq - b.seq;

/** A random id. Random so that a copy-on-write rebuild never reuses an id a reader may still be following. */
export const randomChunkId: IdSource = () => {
  const [high = 0, low = 0] = crypto.getRandomValues(new Uint32Array(2));
  return ((high & 0xfffff) * 2 ** 32 + low + 1) as ChunkId;
};

export const chunkIds = (index: RankIndex): ChunkId[] => index.chunks.map((ref) => ref.id);

/** Index of the first element of `items` that is not before `target`. */
function lowerBound(items: readonly Entry[], target: Entry): number {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (compareEntries(items[mid]!, target) < 0) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The chunk an entry belongs in: the last one that starts at or before it, or the first. -1 on an empty board. */
function chunkPosition(refs: readonly ChunkRef[], entry: Entry): number {
  let low = 0;
  let high = refs.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (compareEntries(refs[mid]!.first, entry) <= 0) low = mid + 1;
    else high = mid;
  }
  return Math.max(low - 1, refs.length === 0 ? -1 : 0);
}

function chunkOf(chunks: Chunks, id: ChunkId): Chunk {
  const chunk = chunks.get(id);
  if (!chunk) throw new Error(`rank chunk ${id} was not loaded`);
  return chunk;
}

/** The chunk a rank walk for `entry` reads, or null on an empty board. */
export function chunkIdFor(index: RankIndex, entry: Entry): ChunkId | null {
  return index.chunks[chunkPosition(index.chunks, entry)]?.id ?? null;
}

/** The chunk that holds the entry at `rank` (1 is the best), or null when the rank is outside the board. */
export function chunkIdAtRank(index: RankIndex, rank: number): ChunkId | null {
  return atRank(index, rank)?.ref.id ?? null;
}

function atRank(index: RankIndex, rank: number): { ref: ChunkRef; offset: number } | null {
  if (!Number.isInteger(rank) || rank < 1 || rank > index.total) return null;
  let before = 0;
  for (const ref of index.chunks) {
    if (rank <= before + ref.count) return { ref, offset: rank - before - 1 };
    before += ref.count;
  }
  return null;
}

/** 1 plus the number of entries before `entry`, whether or not it is on the board. Needs only `chunkIdFor`'s chunk. */
export function rankOf(index: RankIndex, chunks: Chunks, entry: Entry): number {
  const position = chunkPosition(index.chunks, entry);
  if (position < 0) return 1;
  let before = 0;
  for (let at = 0; at < position; at++) before += index.chunks[at]!.count;
  return before + lowerBound(chunkOf(chunks, index.chunks[position]!.id), entry) + 1;
}

/** The entry at `rank`, or null outside the board. Needs only `chunkIdAtRank`'s chunk. */
export function entryAt(index: RankIndex, chunks: Chunks, rank: number): Entry | null {
  const found = atRank(index, rank);
  return found ? (chunkOf(chunks, found.ref.id)[found.offset] ?? null) : null;
}
