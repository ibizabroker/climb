import { BOARDS } from '../../src/standings/contract.js';
import { numberOf, type AdminDb, type Row } from './db.js';
import type { Io } from './io.js';

export const FREE_PLAN_BYTES = 500 * 1024 * 1024;

const count = async (db: AdminDb, table: string): Promise<number> => numberOf((await db.run(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0], 'n');
const perBoard = async (db: AdminDb, sql: string): Promise<Map<unknown, Row>> => new Map((await db.run(sql)).rows.map((row) => [row.board, row]));

/**
 * Each board's runs as its index counts them, and its unchecked runs through the `best_unchecked` index, so neither reads
 * every run. `deep` also counts each board's runs, to say when the index disagrees with them.
 */
export async function status(db: AdminDb, io: Io, sizeNow: () => number | null, deep = false): Promise<void> {
  const players = (await db.run('SELECT COUNT(*) AS n, COUNT(banned_at) AS banned FROM players')).rows[0];
  io.out(`players        ${numberOf(players, 'n')} (${numberOf(players, 'banned')} banned)`);
  const indexes = await perBoard(db, 'SELECT board, total FROM rank_index');
  const unchecked = await perBoard(db, 'SELECT board, COUNT(*) AS n FROM best WHERE checked = 0 GROUP BY board');
  const recordings = await perBoard(db, 'SELECT board, COUNT(*) AS n FROM recordings GROUP BY board');
  const stored = deep ? await perBoard(db, 'SELECT board, COUNT(*) AS n FROM best GROUP BY board') : null;
  for (const board of BOARDS) {
    const total = numberOf(indexes.get(board), 'total');
    io.out(`${board.padEnd(14)} ${total} runs, ${numberOf(unchecked.get(board), 'n')} unchecked, ${numberOf(recordings.get(board), 'n')} recordings`);
    const rows = numberOf(stored?.get(board), 'n');
    if (stored && rows !== total) io.out(`  the ${board} index counts ${total} but ${rows} runs are stored: run rebuild`);
  }
  io.out(`rank_chunk     ${await count(db, 'rank_chunk')} rows`);
  io.out(`hits           ${await count(db, 'hits')} rows`);
  const size = sizeNow();
  io.out(size === null ? 'database size  unknown' : `database size  ${(size / 1024 / 1024).toFixed(2)} MB of ${FREE_PLAN_BYTES / 1024 / 1024} MB (${((size / FREE_PLAN_BYTES) * 100).toFixed(1)}%)`);
}
