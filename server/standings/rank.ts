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

/** The edits of one call, applied to a copy of the index so that the chunks it loaded are never changed. */
class Draft {
  private readonly refs: ChunkRef[];
  private readonly current = new Map<ChunkId, Chunk>();

  constructor(
    private readonly start: RankIndex,
    private readonly loaded: Chunks,
    private readonly ids: IdSource,
  ) {
    this.refs = [...start.chunks];
  }

  insert(entry: Entry): void {
    const position = chunkPosition(this.refs, entry);
    if (position < 0) {
      const id = this.ids();
      this.refs.push({ first: entry, count: 1, id });
      this.current.set(id, [entry]);
      return;
    }
    const ref = this.refs[position]!;
    const chunk = this.read(ref.id);
    const at = lowerBound(chunk, entry);
    if (chunk[at] && compareEntries(chunk[at], entry) === 0) return;
    const grown = [...chunk.slice(0, at), entry, ...chunk.slice(at)];
    if (grown.length <= CHUNK_MAX) return this.write(position, grown);
    const half = grown.length >> 1;
    const rightId = this.ids();
    this.current.set(ref.id, grown.slice(0, half));
    this.current.set(rightId, grown.slice(half));
    this.refs.splice(position, 1, this.refOf(ref.id), this.refOf(rightId));
  }

  remove(entry: Entry): void {
    const position = chunkPosition(this.refs, entry);
    if (position < 0) return;
    const chunk = this.read(this.refs[position]!.id);
    const at = lowerBound(chunk, entry);
    if (!chunk[at] || compareEntries(chunk[at], entry) !== 0) return;
    const shrunk = [...chunk.slice(0, at), ...chunk.slice(at + 1)];
    if (shrunk.length > 0) return this.write(position, shrunk);
    this.current.delete(this.refs[position]!.id);
    this.refs.splice(position, 1);
  }

  finish(): RankChange {
    const before = new Set(chunkIds(this.start));
    const changed: ChunkWrite[] = [];
    const added: ChunkWrite[] = [];
    for (const { id } of this.refs) {
      const chunk = this.current.get(id);
      if (!chunk) continue;
      if (!before.has(id)) added.push({ id, chunk });
      else if (chunk !== this.loaded.get(id)) changed.push({ id, chunk });
    }
    const kept = new Set(this.refs.map((ref) => ref.id));
    const deleted = [...before].filter((id) => !kept.has(id));
    return { index: { total: this.refs.reduce((sum, ref) => sum + ref.count, 0), chunks: this.refs }, changed, added, deleted };
  }

  private read(id: ChunkId): Chunk {
    return this.current.get(id) ?? chunkOf(this.loaded, id);
  }

  private write(position: number, chunk: Chunk): void {
    const id = this.refs[position]!.id;
    this.current.set(id, chunk);
    this.refs[position] = this.refOf(id);
  }

  private refOf(id: ChunkId): ChunkRef {
    const chunk = this.current.get(id)!;
    return { first: chunk[0]!, count: chunk.length, id };
  }
}

/** Adds an entry. Adding one already on the board changes nothing. Needs `chunkIdFor(index, entry)`'s chunk. */
export function insert(index: RankIndex, chunks: Chunks, entry: Entry, ids: IdSource = randomChunkId): RankChange {
  const draft = new Draft(index, chunks, ids);
  draft.insert(entry);
  return draft.finish();
}

/** Removes an entry. Removing one not on the board changes nothing. Needs `chunkIdFor(index, entry)`'s chunk. */
export function remove(index: RankIndex, chunks: Chunks, entry: Entry, ids: IdSource = randomChunkId): RankChange {
  const draft = new Draft(index, chunks, ids);
  draft.remove(entry);
  return draft.finish();
}

/** True when the change writes no row: an insert already on the board, or a remove not on it. */
export const writesNothing = (change: RankChange): boolean => change.changed.length + change.added.length + change.deleted.length === 0;

/** A player's better run: removes the old entry and adds the new one. Needs both entries' chunks, as `chunkIdFor` names them before the edit. */
export function replace(index: RankIndex, chunks: Chunks, old: Entry, next: Entry, ids: IdSource = randomChunkId): RankChange {
  const draft = new Draft(index, chunks, ids);
  // Insert first: a remove that empties the chunk `chunkIdFor(index, next)` names drops it, and the insert would then walk to a chunk the store never read.
  draft.insert(next);
  if (compareEntries(old, next) !== 0) draft.remove(old);
  return draft.finish();
}

/** The loaded chunks as they stand after `change`, by id. Holds every chunk a `rankOf(change.index, ...)` of an edited entry reads, so the store ranks without reading again. */
export function chunksAfter(change: RankChange, loaded: Chunks): Chunks {
  const after = new Map(loaded);
  for (const id of change.deleted) after.delete(id);
  for (const { id, chunk } of [...change.changed, ...change.added]) after.set(id, chunk);
  return after;
}

/**
 * Makes the change copy-on-write: each changed chunk moves to a fresh id and the old one is deleted. Write the added
 * chunks first, then the index row, then delete, and a reader sees the old index with its old chunks or the new
 * index with its new ones, never a mix. A reader that reads the index and then finds one of its chunk rows gone read
 * just before the delete: it reads the index again.
 */
export function copyOnWrite(change: RankChange, ids: IdSource = randomChunkId): RankChange {
  const moved = new Map<ChunkId, ChunkId>(change.changed.map(({ id }) => [id, ids()]));
  return {
    index: { total: change.index.total, chunks: change.index.chunks.map((ref) => ({ ...ref, id: moved.get(ref.id) ?? ref.id })) },
    changed: [],
    added: [...change.added, ...change.changed.map(({ id, chunk }) => ({ id: moved.get(id)!, chunk }))],
    deleted: [...change.deleted, ...moved.keys()],
  };
}

/**
 * The index of a whole board from its entries in strictly ascending order, every chunk new. The caller deletes the
 * chunks of the index it replaces, which `chunkIds` lists.
 */
export function rebuild(sorted: readonly Entry[], ids: IdSource = randomChunkId): RankChange {
  for (let at = 1; at < sorted.length; at++) {
    if (compareEntries(sorted[at - 1]!, sorted[at]!) >= 0) throw new Error('rebuild needs strictly ascending entries');
  }
  const added: ChunkWrite[] = [];
  for (let from = 0; from < sorted.length; from += REBUILD_FILL) added.push({ id: ids(), chunk: sorted.slice(from, from + REBUILD_FILL) });
  const chunks = added.map(({ id, chunk }) => ({ first: chunk[0]!, count: chunk.length, id }));
  return { index: { total: sorted.length, chunks }, changed: [], added, deleted: [] };
}

/** The `chunks` column of `rank_index`: `[[firstKey, firstSeq, count, chunkId], ...]`. */
export const serialiseChunkRefs = (index: RankIndex): string => JSON.stringify(index.chunks.map((ref) => [ref.first.key, ref.first.seq, ref.count, ref.id]));

/** The `keys` column of `rank_chunk`: `[key, seq, key, seq, ...]`. */
export const serialiseChunk = (chunk: Chunk): string => JSON.stringify(chunk.flatMap((entry) => [entry.key, entry.seq]));

const MAX_KEY = MAX_TOTAL_STEPS * KEY_TOTAL_SCALE;
const isKey = (value: unknown): value is SortKey => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) < MAX_KEY;
const isSeq = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

function parseJsonArray(text: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** Reads the two `rank_index` columns. Null when either is not exactly what `serialiseChunkRefs` writes, or when they disagree. */
export function parseIndex(total: unknown, chunksJson: string): RankIndex | null {
  const rows = parseJsonArray(chunksJson);
  if (!rows || !Number.isSafeInteger(total)) return null;
  const chunks: ChunkRef[] = [];
  const seen = new Set<number>();
  let sum = 0;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 4) return null;
    const [key, seq, count, id] = row as unknown[];
    if (!isKey(key) || !isSeq(seq) || !Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > CHUNK_MAX) return null;
    if (!Number.isSafeInteger(id) || (id as number) < 1 || seen.has(id as number)) return null;
    const ref: ChunkRef = { first: { key, seq }, count: count as number, id: id as ChunkId };
    const last = chunks[chunks.length - 1];
    if (last && compareEntries(last.first, ref.first) >= 0) return null;
    seen.add(ref.id);
    chunks.push(ref);
    sum += ref.count;
  }
  return sum === total ? { total: sum, chunks } : null;
}

/**
 * Reads a `rank_chunk.keys` column against the index ref that points at it. Null when the column is corrupt:
 * malformed, empty or unsorted, or when the ref counts no entries. `'stale'` when it is a sound chunk whose count or
 * first entry differ from the ref. The store reads the index and the chunk in two queries, and a writer that edits the
 * chunk in place between them can leave exactly that, so the caller reads both again rather than treating it as
 * corruption. A chunk row that is missing is the same race. An edit that keeps the count and first entry passes
 * here: a reader catches it by the index nonce, and a writer by losing its guarded write.
 */
export function parseChunk(keysJson: string, ref: ChunkRef): Chunk | 'stale' | null {
  const flat = parseJsonArray(keysJson);
  if (ref.count < 1 || !flat || flat.length === 0 || flat.length % 2 !== 0 || flat.length > CHUNK_MAX * 2) return null;
  const chunk: Entry[] = [];
  for (let at = 0; at < flat.length; at += 2) {
    const key = flat[at];
    const seq = flat[at + 1];
    if (!isKey(key) || !isSeq(seq)) return null;
    const entry: Entry = { key, seq };
    const last = chunk[chunk.length - 1];
    if (last && compareEntries(last, entry) >= 0) return null;
    chunk.push(entry);
  }
  return chunk.length === ref.count && compareEntries(chunk[0]!, ref.first) === 0 ? chunk : 'stale';
}
