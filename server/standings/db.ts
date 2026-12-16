import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { Board } from '../../src/standings/contract.js';
import { parseChunk, parseIndex, type ChunkId, type Chunks, type Chunk, type RankIndex } from './rank.js';

/**
 * The part of the D1 binding the standings use. Every read and write is a `batch`, which D1 runs in order in one
 * transaction: the reads of one batch see one state of the database, and its writes all happen or none do.
 */
export type Db = Pick<D1Database, 'prepare' | 'batch'>;
export type Statement = D1PreparedStatement;
export type Row = Record<string, unknown>;

/** The rows each statement returned, in order. */
export async function rowsOf(db: Db, statements: readonly Statement[]): Promise<Row[][]> {
  const results = await db.batch<Row>([...statements]);
  return results.map((result) => result.results);
}

/** Whether a write failed because `column` already holds the value, as in `players.name_key`. */
export const isTaken = (error: unknown, column: string): boolean => error instanceof Error && error.message.includes(`UNIQUE constraint failed: ${column}`);

/** A board's `rank_index` row. A write swaps `nonce` for a new one, and takes effect only if it still holds the one read here. */
export interface StoredIndex {
  readonly index: RankIndex;
  readonly nonce: string;
  /** The last submission id given out on this board. */
  readonly seq: number;
}

export const indexQuery = (db: Db, board: Board): Statement => db.prepare('SELECT nonce, seq, total, chunks FROM rank_index WHERE board = ?').bind(board);

/** Throws when the row is missing or not what the store writes. The admin script's `rebuild` repairs that. */
export function storedIndex(rows: readonly Row[]): StoredIndex {
  const row = rows[0];
  const index = row ? parseIndex(row.total, String(row.chunks)) : null;
  if (!row || !index) throw new Error('standings: the rank index row is missing or malformed');
  return { index, nonce: String(row.nonce), seq: Number(row.seq) };
}

/** The board's nonce alone. A later batch of a read checks it against the first, as no write leaves it as it was. */
export const nonceQuery = (db: Db, board: Board): Statement => db.prepare('SELECT nonce FROM rank_index WHERE board = ?').bind(board);

/** Whether `rows`, from `nonceQuery`, still hold the nonce the read started from. */
export const sameNonce = (rows: readonly Row[], stored: StoredIndex): boolean => rows[0]?.nonce === stored.nonce;

export const chunkQuery = (db: Db, id: ChunkId): Statement => db.prepare('SELECT id, keys FROM rank_chunk WHERE id = ?').bind(id);

/**
 * The chunks `chunkQuery` rows hold, checked against the index that named them. `'stale'` when a row is missing or
 * disagrees with the index: a writer changed the board between the two reads, so the caller reads both again.
 * Throws on a chunk that is corrupt.
 */
export function chunksOf(index: RankIndex, wanted: readonly ChunkId[], rowSets: readonly (readonly Row[])[]): Chunks | 'stale' {
  const rows = new Map(rowSets.flat().map((row) => [Number(row.id), String(row.keys)]));
  const chunks = new Map<ChunkId, Chunk>();
  for (const id of wanted) {
    const ref = index.chunks.find((candidate) => candidate.id === id);
    const keys = rows.get(id);
    if (!ref || keys === undefined) return 'stale';
    const chunk = parseChunk(keys, ref);
    if (chunk === 'stale') return 'stale';
    if (!chunk) throw new Error(`standings: rank chunk ${id} is malformed`);
    chunks.set(id, chunk);
  }
  return chunks;
}

/** How often a read or a write starts over after another writer changed the board under it. */
export const TRIES = 3;
