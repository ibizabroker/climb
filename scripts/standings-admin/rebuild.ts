import { BOARDS } from '../../src/standings/contract.js';
import { numberOf, type AdminDb } from './db.js';
import { rebuildBoard } from './boards.js';
import type { Io } from './io.js';

/** Rebuilds both boards' index from the best rows and checks that each counts every run. False when a board kept changing. */
export async function rebuildBoards(db: AdminDb, io: Io): Promise<boolean> {
  let finished = true;
  for (const board of BOARDS) {
    const result = await rebuildBoard(db, board);
    if (result === 'busy') {
      io.out(`${board}: the board kept changing. Run rebuild again.`);
      finished = false;
      continue;
    }
    const stored = numberOf((await db.run('SELECT COUNT(*) AS n FROM best WHERE board = ?', [board])).rows[0], 'n');
    const counted = numberOf((await db.run('SELECT total FROM rank_index WHERE board = ?', [board])).rows[0], 'total');
    io.out(`${board}: index counted ${result.before}, now ${counted} in ${result.chunks} chunks, ${stored} runs stored${counted === stored ? '' : ' (a run was added meanwhile: run rebuild again)'}`);
  }
  return finished;
}
