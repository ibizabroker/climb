import { createHash } from 'node:crypto';
import { BOARDS, type Board, type Device, type PlayerKey, type PlayerName, type Score } from '../../src/standings/contract.js';
import { bestQuery, entryOf } from './board.js';
import { TRIES, chunkQuery, chunksOf, indexQuery, isTaken, rowsOf, storedIndex, type Db, type Statement, type StoredIndex } from './db.js';
import { chunkIdFor, insert, remove, replace, serialiseChunk, serialiseChunkRefs, sortKeyOf, writesNothing, type ChunkId, type Chunks, type Entry, type RankChange, type RankIndex } from './rank.js';

export interface Player {
  readonly id: number;
  readonly name: PlayerName;
  /** When the player was banned, in ms. A banned player's submits and renames are refused. */
  readonly bannedAt: number | null;
}

/** What the database holds of a key: SHA-256 of the pepper and the key, so a leaked table gives no key. */
export const hashKey = (pepper: string, key: PlayerKey): string => createHash('sha256').update(`${pepper}:${key}`).digest('hex');

export async function playerByKeyHash(db: Db, hash: string): Promise<Player | null> {
  const [rows = []] = await rowsOf(db, [db.prepare('SELECT id, name, banned_at FROM players WHERE key_hash = ?').bind(hash)]);
  const row = rows[0];
  return row ? { id: Number(row.id), name: String(row.name) as PlayerName, bannedAt: row.banned_at === null ? null : Number(row.banned_at) } : null;
}

/** A run to put on a board. `sortKeyOf(score)` must not be null: the caller refuses a score that cannot be ranked. */
export interface NewRun {
  readonly board: Board;
  readonly score: Score;
  readonly device: Device;
  readonly sim: number;
  /** The gzipped chain as the browser sent it. Stored unread. */
  readonly recording: ArrayBuffer | Uint8Array;
  readonly now: number;
}

/** A name and key the server has not seen, to claim with a first run. */
export interface Claimant {
  readonly keyHash: string;
  readonly name: PlayerName;
  readonly nameKey: string;
}

const isClaimant = (who: Player | Claimant): who is Claimant => 'keyHash' in who;

async function loadChunks(db: Db, index: RankIndex, entries: readonly (Entry | null)[]): Promise<Chunks | 'stale'> {
  const ids = [...new Set(entries.flatMap((entry) => (entry ? [chunkIdFor(index, entry)] : [])).filter((id): id is ChunkId => id !== null))];
  return chunksOf(index, ids, ids.length > 0 ? await rowsOf(db, ids.map((id) => chunkQuery(db, id))) : []);
}

/**
 * One guarded write to a board. The first statement swaps the index row's nonce, which only the writer that read the
 * current one can do. Every statement after it runs only `ifWon`, in the same transaction, so a writer that lost the
 * race changes nothing and reads again. A random nonce, not a counter: two racing writers would both count to the same value.
 */
class BoardWrite {
  private readonly nonce: string;
  /** A condition for every statement after the swap. Its two bound values are the board and this write's nonce. */
  readonly ifWon = 'EXISTS (SELECT 1 FROM rank_index WHERE board = ? AND nonce = ?)';
  private readonly statements: Statement[] = [];

  /**
   * `unlessBanned` also refuses the write when that player has been banned since the caller looked. A change that
   * leaves the index as it was swaps nothing: its statements run only while the index still holds the nonce read.
   */
  constructor(
    private readonly db: Db,
    private readonly board: Board,
    stored: StoredIndex,
    change: RankChange,
    seq: number,
    unlessBanned?: number,
  ) {
    const same = seq === stored.seq && writesNothing(change);
    this.nonce = same ? stored.nonce : crypto.randomUUID();
    if (same) return;
    const alive = unlessBanned === undefined ? '' : ' AND EXISTS (SELECT 1 FROM players WHERE id = ? AND banned_at IS NULL)';
    this.statements.push(
      db
        .prepare(`UPDATE rank_index SET chunks = ?, total = ?, seq = ?, nonce = ? WHERE board = ? AND nonce = ?${alive}`)
        .bind(serialiseChunkRefs(change.index), change.index.total, seq, this.nonce, board, stored.nonce, ...(unlessBanned === undefined ? [] : [unlessBanned])),
    );
    for (const { id, chunk } of change.changed) this.add(`UPDATE rank_chunk SET keys = ? WHERE id = ? AND ${this.ifWon}`, serialiseChunk(chunk), id);
    for (const { id, chunk } of change.added) this.add(`INSERT INTO rank_chunk (id, board, keys) SELECT ?, ?, ? WHERE ${this.ifWon}`, id, board, serialiseChunk(chunk));
    for (const id of change.deleted) this.add(`DELETE FROM rank_chunk WHERE id = ? AND ${this.ifWon}`, id);
  }

  /** Adds a statement that ends its conditions with `ifWon`. `add` binds the board and nonce after `values`, so no placeholder may follow `ifWon`. */
  add(sql: string, ...values: unknown[]): void {
    this.statements.push(this.db.prepare(sql).bind(...values, this.board, this.nonce));
  }

  /** Whether this write won. Every statement changes rows only if it did, so any changed row says so. */
  async run(): Promise<boolean> {
    const results = await this.db.batch(this.statements);
    return results.some((result) => result.meta.changes > 0);
  }
}

const BEST_COLUMNS = 'board, score_key, seq, player_id, name, split1, split2, split3, deaths, collectibles, device, sim, checked, submitted_at';

const isBanned = async (db: Db, player: number): Promise<boolean> =>
  ((await rowsOf(db, [db.prepare('SELECT 1 FROM players WHERE id = ? AND banned_at IS NOT NULL').bind(player)]))[0] ?? []).length > 0;

/**
 * Puts a run on its board with its recording, as one guarded write. A player's run that is not faster than their best
 * changes nothing. The read decides that: a write that wins finds the best it read, so the upsert needs no condition.
 * A known player's lost write looks for a ban, which refuses it, before trying again. `busy` after `TRIES` lost races.
 */
async function place(db: Db, who: Player | Claimant, run: NewRun): Promise<'kept' | 'slower' | 'banned' | 'busy'> {
  const key = sortKeyOf(run.score);
  if (key === null) throw new RangeError('standings: the score cannot be ranked');
  const fresh = isClaimant(who);
  const owner = fresh ? 'p.key_hash = ?' : 'p.id = ?';
  const ownerValue = fresh ? who.keyHash : who.id;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const [indexRows = [], bestRows = []] = await rowsOf(db, [indexQuery(db, run.board), ...(fresh ? [] : [bestQuery(db, run.board, who.id)])]);
    const stored = storedIndex(indexRows);
    const old = bestRows[0] ? entryOf(bestRows[0]) : null;
    if (old && key >= old.key) return 'slower';
    const next: Entry = { key, seq: stored.seq + 1 };
    const chunks = await loadChunks(db, stored.index, [next, old]);
    if (chunks === 'stale') continue;
    const change = old ? replace(stored.index, chunks, old, next) : insert(stored.index, chunks, next);
    const write = new BoardWrite(db, run.board, stored, change, next.seq, fresh ? undefined : who.id);
    if (fresh) write.add(`INSERT INTO players (name, name_key, key_hash, created_at) SELECT ?, ?, ?, ? WHERE ${write.ifWon}`, who.name, who.nameKey, who.keyHash, run.now);
    const { splits, deaths, collectibles } = run.score;
    write.add(
      `INSERT INTO best (${BEST_COLUMNS}) SELECT ?, ?, ?, p.id, p.name, ?, ?, ?, ?, ?, ?, ?, 0, ? FROM players p WHERE ${owner} AND ${write.ifWon}
       ON CONFLICT (player_id, board) DO UPDATE SET score_key = excluded.score_key, seq = excluded.seq, name = excluded.name,
         split1 = excluded.split1, split2 = excluded.split2, split3 = excluded.split3, deaths = excluded.deaths, collectibles = excluded.collectibles,
         device = excluded.device, sim = excluded.sim, checked = 0, submitted_at = excluded.submitted_at`,
      ...[run.board, key, next.seq, splits[0], splits[1], splits[2], deaths, collectibles, run.device, run.sim, run.now, ownerValue],
    );
    write.add(
      `INSERT INTO recordings (player_id, board, seq, recording) SELECT p.id, ?, ?, ? FROM players p WHERE ${owner} AND ${write.ifWon}
       ON CONFLICT (player_id, board) DO UPDATE SET seq = excluded.seq, recording = excluded.recording`,
      ...[run.board, next.seq, run.recording, ownerValue],
    );
    if (await write.run()) return 'kept';
    if (!fresh && (await isBanned(db, who.id))) return 'banned';
  }
  return 'busy';
}

/** A known player's run. Only a faster run replaces their best and its recording. A slower one writes nothing, and so does a banned player's. */
export const submitRun = (db: Db, player: Player, run: NewRun): Promise<'kept' | 'slower' | 'banned' | 'busy'> => place(db, player, run);

/**
 * Claims the name for a key and puts its first run on the board, all or nothing. `name-taken` when another player has
 * the name, and `key-known` when the key already owns a name, as when two submits of a new key race.
 */
export async function addPlayerWithRun(db: Db, claimant: Claimant, run: NewRun): Promise<'kept' | 'name-taken' | 'key-known' | 'busy'> {
  try {
    return (await place(db, claimant, run)) === 'kept' ? 'kept' : 'busy';
  } catch (error) {
    if (isTaken(error, 'players.name_key')) return 'name-taken';
    if (isTaken(error, 'players.key_hash')) return 'key-known';
    throw error;
  }
}

/** Renames a player on every board. `unknown` for a player that is banned or gone. */
export async function rename(db: Db, player: number, name: PlayerName, nameKey: string): Promise<'renamed' | 'name-taken' | 'unknown'> {
  try {
    const [renamed] = await db.batch([
      db.prepare('UPDATE players SET name = ?, name_key = ? WHERE id = ? AND banned_at IS NULL').bind(name, nameKey, player),
      db.prepare('UPDATE best SET name = (SELECT name FROM players WHERE id = ?) WHERE player_id = ?').bind(player, player),
    ]);
    return renamed?.meta.changes === 1 ? 'renamed' : 'unknown';
  } catch (error) {
    if (isTaken(error, 'players.name_key')) return 'name-taken';
    throw error;
  }
}

/**
 * Takes the player's best with submission id `seq` and its recording off a board and re-ranks it, as one guarded
 * write. For the admin script's removal of a run it judged fake. Safe to run twice: `none` when the player has no best
 * there, and `changed`, writing nothing, when their best is another run, as after a faster one the script never judged.
 */
export const removeBest = (db: Db, board: Board, player: number, seq: number): Promise<'removed' | 'none' | 'changed' | 'busy'> => takeOff(db, board, player, seq);

/** `removeBest`, or with `'any'` whichever best the player has there, as a ban needs. */
async function takeOff(db: Db, board: Board, player: number, seq: number | 'any'): Promise<'removed' | 'none' | 'changed' | 'busy'> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const [indexRows = [], bestRows = []] = await rowsOf(db, [indexQuery(db, board), bestQuery(db, board, player)]);
    if (!bestRows[0]) return 'none';
    const stored = storedIndex(indexRows);
    const old = entryOf(bestRows[0]);
    if (seq !== 'any' && old.seq !== seq) return 'changed';
    const chunks = await loadChunks(db, stored.index, [old]);
    if (chunks === 'stale') continue;
    const write = new BoardWrite(db, board, stored, remove(stored.index, chunks, old), stored.seq);
    write.add(`DELETE FROM best WHERE board = ? AND score_key = ? AND seq = ? AND ${write.ifWon}`, board, old.key, old.seq);
    write.add(`DELETE FROM recordings WHERE player_id = ? AND board = ? AND ${write.ifWon}`, player, board);
    if (await write.run()) return 'removed';
  }
  return 'busy';
}

/**
 * Bans a player: their submits are refused from the first statement on, the name is free for others, and their bests
 * and recordings leave both boards. Safe to run twice, and after `busy` a second run finishes the job.
 */
export async function ban(db: Db, player: number, now: number): Promise<'banned' | 'unknown' | 'busy'> {
  const [marked] = await db.batch([db.prepare("UPDATE players SET banned_at = COALESCE(banned_at, ?), name_key = 'banned:' || id WHERE id = ?").bind(now, player)]);
  if (marked?.meta.changes !== 1) return 'unknown';
  for (const board of BOARDS) if ((await takeOff(db, board, player, 'any')) === 'busy') return 'busy';
  return 'banned';
}
