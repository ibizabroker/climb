import type { LastCheck } from './check.js';
import { removeRun } from './boards.js';
import type { AdminDb } from './db.js';
import { scoreText, type Io } from './io.js';

/**
 * Takes the runs `check` failed off the boards, after a yes. Each goes only while its best row is still the run that was
 * judged: a player who submitted again since gets the new run left alone and reported, for the next check. False when a
 * board kept changing and a run is left to remove.
 */
export async function removeFailures(db: AdminDb, io: Io, last: LastCheck | null): Promise<boolean> {
  if (!last || last.failures.length === 0) return (io.out('no failed runs in the last check. Run check first.'), true);
  io.out(`checked ${new Date(last.checkedAt).toISOString()}`);
  for (const run of last.failures) io.out(`  ${run.name} (${run.board}, player ${run.playerId}) ${scoreText(run.claimed)}: ${run.reason}`);
  if (!(await io.ask(`Remove these ${last.failures.length} runs? [y/N] `))) return (io.out('nothing removed.'), true);
  const counts = { removed: 0, changed: 0, busy: 0 };
  for (const run of last.failures) {
    const result = await removeRun(db, run);
    counts[result]++;
    if (result === 'changed') io.out(`  left ${run.name} (${run.board}, player ${run.playerId}): the best is no longer the run that was checked`);
    if (result === 'busy') io.out(`  could not remove ${run.name} (${run.board}, player ${run.playerId}): the board kept changing. Run remove again.`);
  }
  io.out(`${counts.removed} removed, ${counts.changed} changed since the check, ${counts.busy} busy`);
  return counts.busy === 0;
}
