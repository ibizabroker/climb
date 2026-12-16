import type { Board } from '../../src/standings/contract.js';
import { TRIES, chunksOf, storedIndex, type StoredIndex } from '../../server/standings/db.js';
import { chunkIdFor, chunkIds, copyOnWrite, parseIndex, rebuild, remove, randomChunkId, serialiseChunk, serialiseChunkRefs, writesNothing, type ChunkId, type Entry, type RankChange, type SortKey } from '../../server/standings/rank.js';
import { numberOf, type AdminDb, type Row } from './db.js';

/** What a board's best row is named by: the primary key of `best` without the board. */
export interface RunRef {
  readonly board: Board;
  readonly playerId: number;
  readonly key: number;
  readonly seq: number;
}

const BATCH = 50;

export async function readIndex(db: AdminDb, board: Board): Promise<StoredIndex> {
  const { rows } = await db.run('SELECT nonce, seq, total, chunks FROM rank_index WHERE board = ?', [board]);
  return storedIndex(rows);
}

async function deleteChunks(db: AdminDb, ids: readonly ChunkId[]): Promise<void> {
  for (let from = 0; from < ids.length; from += BATCH) {
    const some = ids.slice(from, from + BATCH);
    await db.run(`DELETE FROM rank_chunk WHERE id IN (${some.map(() => '?').join(', ')})`, some);
  }
}

/**
 * Swaps a board's index for the one `change` describes, copy-on-write, so no statement needs a transaction. The new
 * chunk rows go in under fresh ids, then one guarded UPDATE swaps the index row if its nonce is still the one read,
 * then the old chunk rows go. A reader sees the old index with its old chunks or the new one with its new chunks.
 * False when another writer changed the board first: the new chunks are taken back and the caller reads again.
 */
async function swap(db: AdminDb, board: Board, stored: StoredIndex, change: RankChange, seq: number): Promise<boolean> {
  for (const { id, chunk } of change.added) await db.run('INSERT OR REPLACE INTO rank_chunk (id, board, keys) VALUES (?, ?, ?)', [id, board, serialiseChunk(chunk)]);
  const nonce = crypto.randomUUID();
  const { changes } = await db.run('UPDATE rank_index SET chunks = ?, total = ?, seq = ?, nonce = ? WHERE board = ? AND nonce = ?', [serialiseChunkRefs(change.index), change.index.total, seq, nonce, board, stored.nonce]);
  if (changes === 1) {
    await deleteChunks(db, change.deleted);
    return true;
  }
  // A reply lost on the way back looks like a lost race, and a submission may have written over our index since. The
  // live index settles whose write it was, and every chunk it names stays: a chunk it does not name is ours or orphaned.
  const live = await readIndex(db, board);
  const named = new Set(chunkIds(live.index));
  const added = change.added.map(({ id }) => id);
  await deleteChunks(db, [...added, ...change.deleted].filter((id) => !named.has(id)));
  return live.nonce === nonce || added.some((id) => named.has(id));
}

/** The rank index without one entry. 'absent' when it was not on the board, 'busy' after `TRIES` lost races. */
export async function removeEntry(db: AdminDb, board: Board, entry: Entry): Promise<'removed' | 'absent' | 'busy'> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const stored = await readIndex(db, board);
    const id = chunkIdFor(stored.index, entry);
    if (id === null) return 'absent';
    const { rows } = await db.run('SELECT id, keys FROM rank_chunk WHERE id = ?', [id]);
    const chunks = chunksOf(stored.index, [id], [rows]);
    if (chunks === 'stale') continue;
    const change = remove(stored.index, chunks, entry);
    if (writesNothing(change)) return 'absent';
    if (await swap(db, board, stored, copyOnWrite(change), stored.seq)) return 'removed';
  }
  return 'busy';
}

/**
 * Takes the run off its board: out of the rank index, then its best row and recording, each only while it is still the
 * run named. 'changed' when the player's best is no longer that run (a newer submission replaced it, or it is gone),
 * and then nothing is touched.
 */
export async function removeRun(db: AdminDb, run: RunRef): Promise<'removed' | 'changed' | 'busy'> {
  const current = await db.run('SELECT 1 AS ok FROM best WHERE board = ? AND score_key = ? AND seq = ? AND player_id = ?', [run.board, run.key, run.seq, run.playerId]);
  if (current.rows.length === 0) return 'changed';
  if ((await removeEntry(db, run.board, { key: run.key as SortKey, seq: run.seq })) === 'busy') return 'busy';
  await db.run('DELETE FROM best WHERE board = ? AND score_key = ? AND seq = ? AND player_id = ?', [run.board, run.key, run.seq, run.playerId]);
  await db.run('DELETE FROM recordings WHERE player_id = ? AND board = ? AND seq = ?', [run.playerId, run.board, run.seq]);
  return 'removed';
}

export interface Rebuilt {
  readonly before: number;
  readonly entries: number;
  readonly chunks: number;
}

/**
 * A board's index again from its best rows, which are the truth. The submission counter keeps counting from
 * whichever is higher, the index's or the best rows', so a new submission never reuses an id. Chunk rows no index
 * names are taken away. 'busy' when a writer kept winning.
 */
export async function rebuildBoard(db: AdminDb, board: Board): Promise<Rebuilt | 'busy'> {
  await db.run("INSERT OR IGNORE INTO rank_index (board, nonce, seq, total, chunks) VALUES (?, '', 0, 0, '[]')", [board]);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const row: Row = (await db.run('SELECT nonce, seq, total, chunks FROM rank_index WHERE board = ?', [board])).rows[0] ?? {};
    const old = (await db.run('SELECT id FROM rank_chunk WHERE board = ?', [board])).rows.map((each) => Number(each.id) as ChunkId);
    const best = (await db.run('SELECT score_key, seq FROM best WHERE board = ? ORDER BY score_key, seq', [board])).rows;
    const entries: Entry[] = best.map((each) => ({ key: Number(each.score_key) as SortKey, seq: Number(each.seq) }));
    const made = rebuild(entries, randomChunkId);
    if (parseIndex(made.index.total, serialiseChunkRefs(made.index)) === null) throw new Error(`a best row on the ${board} board has a key or a submission id outside what the index holds`);
    const seq = Math.max(numberOf(row, 'seq'), ...entries.map((entry) => entry.seq));
    const stored: StoredIndex = { index: { total: 0, chunks: [] }, nonce: String(row.nonce), seq };
    if (await swap(db, board, stored, { ...made, deleted: old }, seq)) return { before: numberOf(row, 'total'), entries: entries.length, chunks: made.index.chunks.length };
  }
  return 'busy';
}
