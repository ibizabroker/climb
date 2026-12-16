import { BOARDS } from '../../src/standings/contract.js';
import { chunkIdAtRank, entryAt } from '../../server/standings/rank.js';
import { chunksOf } from '../../server/standings/db.js';
import { readIndex } from './boards.js';
import type { AdminDb } from './db.js';
import type { Io } from './io.js';

export const KEEP_TOP = 1000;

/** Deletes the recordings of checked runs below each board's top `keep`: they are proven, so nothing is left to check. Reads only the recordings table. False when an index changed under the read. */
export async function prune(db: AdminDb, io: Io, keep = KEEP_TOP): Promise<boolean> {
  let finished = true;
  for (const board of BOARDS) {
    const { index } = await readIndex(db, board);
    const id = chunkIdAtRank(index, keep);
    if (id === null) {
      io.out(`${board}: ${index.total} runs, none below the top ${keep}`);
      continue;
    }
    const chunks = chunksOf(index, [id], [(await db.run('SELECT id, keys FROM rank_chunk WHERE id = ?', [id])).rows]);
    const last = chunks === 'stale' ? null : entryAt(index, chunks, keep);
    if (!last) {
      io.out(`${board}: the index changed under the read. Run prune again.`);
      finished = false;
      continue;
    }
    const { changes } = await db.run(
      `DELETE FROM recordings WHERE board = ? AND EXISTS (
         SELECT 1 FROM best b WHERE b.player_id = recordings.player_id AND b.board = recordings.board AND b.seq = recordings.seq
           AND b.checked = 1 AND (b.score_key > ? OR (b.score_key = ? AND b.seq > ?)))`,
      [board, last.key, last.key, last.seq],
    );
    io.out(`${board}: deleted ${changes} recordings below rank ${keep}`);
  }
  return finished;
}
