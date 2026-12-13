import { createHash } from 'node:crypto';
import type { Client, InStatement } from '@libsql/client';
import { compareScores, scoreSteps, type Board, type Device, type PlayerKey, type PlayerName, type RunChain, type Score } from '../../src/standings/contract.js';

export interface Player {
  readonly id: number;
  readonly name: PlayerName;
}

/** What the database holds of a key: SHA-256 of the pepper and the key, so a leaked table gives no key. */
export const hashKey = (pepper: string, key: PlayerKey): string => createHash('sha256').update(`${pepper}:${key}`).digest('hex');

export async function playerByKeyHash(db: Client, hash: string): Promise<Player | null> {
  const { rows } = await db.execute({ sql: 'SELECT id, name FROM players WHERE key_hash = ?', args: [hash] });
  const row = rows[0];
  return row ? { id: Number(row.id), name: String(row.name) as PlayerName } : null;
}

/** The player whose name has this key, if any. */
export async function playerByNameKey(db: Client, nameKey: string): Promise<number | null> {
  const { rows } = await db.execute({ sql: 'SELECT id FROM players WHERE name_key = ?', args: [nameKey] });
  return rows[0] ? Number(rows[0].id) : null;
}

export async function rename(db: Client, player: number, name: PlayerName, nameKey: string): Promise<void> {
  await db.execute({ sql: 'UPDATE players SET name = ?, name_key = ? WHERE id = ?', args: [name, nameKey, player] });
}

/**
 * The player's best run on `board`: confirmed, or checking with a sign of life since `staleBefore`. A run whose check
 * stalled does not count, so a later run can take its place instead of being turned away by a claim nobody is checking.
 */
export async function bestScore(db: Client, player: number, board: Board, staleBefore: number): Promise<Score | null> {
  const { rows } = await db.execute({
    sql: `SELECT split1, split2, split3, deaths, collectibles FROM runs WHERE player_id = ? AND board = ?
          AND (state = 'confirmed' OR check_started_at > ? OR submitted_at > ?)
          ORDER BY total, deaths, collectibles DESC LIMIT 1`,
    args: [player, board, staleBefore, staleBefore],
  });
  const row = rows[0];
  return row ? { splits: [Number(row.split1), Number(row.split2), Number(row.split3)], deaths: Number(row.deaths), collectibles: Number(row.collectibles) } : null;
}

export interface NewRun {
  readonly board: Board;
  readonly claimed: Score;
  readonly device: Device;
  readonly sim: number;
  readonly chain: RunChain;
  readonly now: number;
}

/** A run as the server stores it while it checks: in place of any run still checking, and marked as the latest. */
function storeRun(player: string, run: NewRun): InStatement[] {
  const { splits } = run.claimed;
  return [
    { sql: "DELETE FROM runs WHERE player_id = (SELECT id FROM players WHERE key_hash = :player) AND board = :board AND state = 'checking'", args: { player, board: run.board } },
    {
      sql: `INSERT INTO runs (player_id, board, state, split1, split2, split3, total, deaths, collectibles, device, sim, submitted_at, check_started_at, recording)
            SELECT id, :board, 'checking', :s1, :s2, :s3, :total, :deaths, :collectibles, :device, :sim, :now, 0, :recording FROM players WHERE key_hash = :player`,
      args: {
        player,
        board: run.board,
        s1: splits[0],
        s2: splits[1],
        s3: splits[2],
        total: scoreSteps(run.claimed),
        deaths: run.claimed.deaths,
        collectibles: run.claimed.collectibles,
        device: run.device,
        sim: run.sim,
        now: run.now,
        recording: JSON.stringify(run.chain),
      },
    },
    {
      sql: `INSERT INTO latest (player_id, board, state) SELECT id, :board, 'checking' FROM players WHERE key_hash = :player
            ON CONFLICT (player_id, board) DO UPDATE SET state = 'checking'`,
      args: { player, board: run.board },
    },
  ];
}

/** Stores a run for a player the server knows. */
export async function addRun(db: Client, keyHash: string, run: NewRun): Promise<void> {
  await db.batch(storeRun(keyHash, run), 'write');
}

/** Claims the name for a key and stores its first run, or says another player has the name or the key already. */
export async function addPlayerWithRun(db: Client, keyHash: string, name: PlayerName, nameKey: string, run: NewRun): Promise<'added' | 'taken'> {
  const claim: InStatement = { sql: 'INSERT INTO players (name, name_key, key_hash, created_at) VALUES (?, ?, ?, ?)', args: [name, nameKey, keyHash, run.now] };
  try {
    await db.batch([claim, ...storeRun(keyHash, run)], 'write');
    return 'added';
  } catch (error) {
    if (error instanceof Error && /UNIQUE.*players\./i.test(error.message)) return 'taken';
    throw error;
  }
}

export interface Pending {
  readonly id: number;
  readonly attempts: number;
}

/**
 * Takes the right to check a run, and says how many tries it has had. A run another check started less than
 * `timeoutMs` ago is still being checked, so it is not taken.
 */
export async function claimCheck(db: Client, run: number, now: number, timeoutMs: number): Promise<number | null> {
  const { rows } = await db.execute({
    sql: `UPDATE runs SET check_started_at = ?, attempts = attempts + 1
          WHERE id = ? AND state = 'checking' AND check_started_at <= ? RETURNING attempts`,
    args: [now, run, now - timeoutMs],
  });
  return rows[0] ? Number(rows[0].attempts) : null;
}

/** Tells the other requests a check is still running, so a long replay is not taken over while it works. */
export async function heartbeat(db: Client, run: number, now: number): Promise<void> {
  await db.execute({ sql: "UPDATE runs SET check_started_at = ? WHERE id = ? AND state = 'checking'", args: [now, run] });
}

/** Up to `limit` checking runs, of any player, that have gone `timeoutMs` without a verdict or a heartbeat. */
export async function stalled(db: Client, now: number, timeoutMs: number, limit: number): Promise<number[]> {
  const { rows } = await db.execute({ sql: "SELECT id FROM runs WHERE state = 'checking' AND check_started_at <= ? ORDER BY check_started_at LIMIT ?", args: [now - timeoutMs, limit] });
  return rows.map((row) => Number(row.id));
}

export interface Checked {
  readonly chain: RunChain;
  readonly claimed: Score;
}

/** A run still checking, as it was stored. */
export async function checking(db: Client, run: number): Promise<Checked | null> {
  const { rows } = await db.execute({ sql: "SELECT recording, split1, split2, split3, deaths, collectibles FROM runs WHERE id = ? AND state = 'checking'", args: [run] });
  const row = rows[0];
  if (!row) return null;
  const claimed: Score = { splits: [Number(row.split1), Number(row.split2), Number(row.split3)], deaths: Number(row.deaths), collectibles: Number(row.collectibles) };
  return { chain: JSON.parse(String(row.recording)) as RunChain, claimed };
}

/**
 * Makes a checking run the player's confirmed one with `score`, unless the player has a better one. `verified` is false
 * for a run confirmed as claimed without a replay.
 */
export async function confirm(db: Client, run: number, score: Score, verified = true): Promise<void> {
  const tx = await db.transaction('write');
  try {
    const found = (await tx.execute({ sql: "SELECT player_id, board FROM runs WHERE id = ? AND state = 'checking'", args: [run] })).rows[0];
    if (found) {
      const [player, board] = [Number(found.player_id), String(found.board)];
      const old = (await tx.execute({ sql: "SELECT split1, split2, split3, deaths, collectibles FROM runs WHERE player_id = ? AND board = ? AND state = 'confirmed'", args: [player, board] })).rows[0];
      const oldScore: Score | null = old ? { splits: [Number(old.split1), Number(old.split2), Number(old.split3)], deaths: Number(old.deaths), collectibles: Number(old.collectibles) } : null;
      if (oldScore && compareScores(oldScore, score) <= 0) {
        await tx.execute({ sql: 'DELETE FROM runs WHERE id = ?', args: [run] });
      } else {
        await tx.execute({ sql: "DELETE FROM runs WHERE player_id = ? AND board = ? AND state = 'confirmed'", args: [player, board] });
        await tx.execute({
          sql: "UPDATE runs SET state = 'confirmed', split1 = ?, split2 = ?, split3 = ?, total = ?, deaths = ?, collectibles = ?, verified = ? WHERE id = ?",
          args: [score.splits[0], score.splits[1], score.splits[2], scoreSteps(score), score.deaths, score.collectibles, verified ? 1 : 0, run],
        });
      }
      await tx.execute({ sql: "UPDATE latest SET state = 'confirmed' WHERE player_id = ? AND board = ?", args: [player, board] });
    }
    await tx.commit();
  } finally {
    tx.close();
  }
}

/**
 * Removes a checking run the replay does not bear out. The player's confirmed run stays. A player left with no run at
 * all is removed too, so a name is only held for good by a confirmed run: one the replay bore out, or a claim of
 * `REPLAY_BELOW_STEPS` or more, taken unreplayed.
 */
export async function reject(db: Client, run: number): Promise<void> {
  const tx = await db.transaction('write');
  try {
    const found = (await tx.execute({ sql: "SELECT player_id, board FROM runs WHERE id = ? AND state = 'checking'", args: [run] })).rows[0];
    if (found) {
      const player = Number(found.player_id);
      await tx.execute({ sql: "UPDATE latest SET state = 'rejected' WHERE player_id = ? AND board = ?", args: [player, String(found.board)] });
      await tx.execute({ sql: 'DELETE FROM runs WHERE id = ?', args: [run] });
      const left = (await tx.execute({ sql: 'SELECT 1 FROM runs WHERE player_id = ? LIMIT 1', args: [player] })).rows.length;
      if (left === 0) {
        await tx.execute({ sql: 'DELETE FROM latest WHERE player_id = ?', args: [player] });
        await tx.execute({ sql: 'DELETE FROM players WHERE id = ?', args: [player] });
      }
    }
    await tx.commit();
  } finally {
    tx.close();
  }
}

/** The id of the player's checking run on `board`. */
export async function checkingRun(db: Client, player: number, board: Board): Promise<number | null> {
  const { rows } = await db.execute({ sql: "SELECT id FROM runs WHERE player_id = ? AND board = ? AND state = 'checking'", args: [player, board] });
  return rows[0] ? Number(rows[0].id) : null;
}
