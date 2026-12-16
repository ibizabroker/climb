import { BOARDS } from '../../src/standings/contract.js';
import { numberOf, type AdminDb } from './db.js';
import type { Io } from './io.js';

export const FREE_PLAN_BYTES = 500 * 1024 * 1024;

const count = async (db: AdminDb, table: string, where = ''): Promise<number> => numberOf((await db.run(`SELECT COUNT(*) AS n FROM ${table} ${where}`)).rows[0], 'n');

export async function status(db: AdminDb, io: Io, sizeNow: () => number | null): Promise<void> {
  const players = await count(db, 'players');
  const banned = await count(db, 'players', 'WHERE banned_at IS NOT NULL');
  io.out(`players        ${players} (${banned} banned)`);
  const perBoard = (await db.run('SELECT board, COUNT(*) AS n, SUM(checked = 0) AS unchecked FROM best GROUP BY board')).rows;
  const recordings = (await db.run('SELECT board, COUNT(*) AS n FROM recordings GROUP BY board')).rows;
  const indexes = (await db.run('SELECT board, total, chunks FROM rank_index')).rows;
  for (const board of BOARDS) {
    const best = perBoard.find((row) => row.board === board);
    const index = indexes.find((row) => row.board === board);
    const rows = numberOf(best, 'n');
    const total = numberOf(index, 'total');
    io.out(`${board.padEnd(14)} ${rows} runs, ${numberOf(best, 'unchecked')} unchecked, ${numberOf(recordings.find((row) => row.board === board), 'n')} recordings, index counts ${total}`);
    if (rows !== total) io.out(`  the ${board} index counts ${total} but ${rows} runs are stored: run rebuild`);
  }
  io.out(`rank_chunk     ${await count(db, 'rank_chunk')} rows`);
  io.out(`hits           ${await count(db, 'hits')} rows`);
  const size = sizeNow();
  io.out(size === null ? 'database size  unknown' : `database size  ${(size / 1024 / 1024).toFixed(2)} MB of ${FREE_PLAN_BYTES / 1024 / 1024} MB (${((size / FREE_PLAN_BYTES) * 100).toFixed(1)}%)`);
}
