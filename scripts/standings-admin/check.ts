import type { Board, Score } from '../../src/standings/contract.js';
import { sortKeyOf } from '../../server/standings/rank.js';
import { numberOf, type AdminDb } from './db.js';
import type { Io } from './io.js';
import { scoreText } from './io.js';
import { KNOWN_SIM_VERSIONS, judgeRecording, type Judgement } from './replay.js';

/** A run that did not pass. `key` and `seq` name the best row, so `remove` takes only that run. */
export interface Failure {
  readonly board: Board;
  readonly playerId: number;
  readonly name: string;
  readonly key: number;
  readonly seq: number;
  readonly claimed: Score;
  readonly reason: string;
}

export interface Skipped {
  readonly board: Board;
  readonly name: string;
  readonly sim: number;
}

export interface LastCheck {
  readonly checkedAt: number;
  readonly passed: number;
  readonly failures: readonly Failure[];
  readonly unknownSim: readonly Skipped[];
}

/** Bytes fetched a call. Hex doubles them, and D1 refuses a value over 2,000,000 bytes. */
const SLICE = 500_000;

async function download(db: AdminDb, playerId: number, board: string, seq: number, bytes: number): Promise<Uint8Array | null> {
  const whole = new Uint8Array(bytes);
  for (let from = 0; from < bytes; from += SLICE) {
    const { rows } = await db.run('SELECT hex(substr(recording, ?, ?)) AS hex FROM recordings WHERE player_id = ? AND board = ? AND seq = ?', [from + 1, SLICE, playerId, board, seq]);
    const hex = rows[0]?.hex;
    if (typeof hex !== 'string') return null;
    whole.set(Buffer.from(hex, 'hex'), from);
  }
  return whole;
}

export type Judge = (recording: Uint8Array, claimed: Score, board: string) => Promise<Judgement>;

/**
 * Replays every unchecked best, one at a time, and marks the ones that match `checked = 1` as it goes, so a stopped
 * check loses nothing. Reads only the unchecked rows. A run recorded under a rules version this checkout does not know
 * is reported and left alone.
 */
export async function check(db: AdminDb, io: Io, judge: Judge = judgeRecording, now: () => number = Date.now): Promise<LastCheck> {
  const { rows } = await db.run(
    `SELECT b.board, b.score_key, b.seq, b.player_id, b.name, b.split1, b.split2, b.split3, b.deaths, b.collectibles, b.sim,
            r.seq AS recording_seq, length(r.recording) AS bytes
     FROM best b LEFT JOIN recordings r ON r.player_id = b.player_id AND r.board = b.board
     WHERE b.checked = 0 ORDER BY b.board, b.score_key, b.seq`,
  );
  io.out(`${rows.length} unchecked runs`);
  const failures: Failure[] = [];
  const unknownSim: Skipped[] = [];
  let passed = 0;
  for (const [at, row] of rows.entries()) {
    const board = String(row.board) as Board;
    const claimed: Score = { splits: [Number(row.split1), Number(row.split2), Number(row.split3)], deaths: Number(row.deaths), collectibles: Number(row.collectibles) };
    const ref = { board, playerId: Number(row.player_id), name: String(row.name), key: Number(row.score_key), seq: Number(row.seq), claimed };
    const fail = (reason: string): void => void failures.push({ ...ref, reason });
    if (!KNOWN_SIM_VERSIONS.includes(Number(row.sim))) unknownSim.push({ board, name: ref.name, sim: Number(row.sim) });
    else if (sortKeyOf(claimed) !== ref.key) fail('the stored score key does not match its columns');
    else if (row.recording_seq === null || row.recording_seq === undefined) fail('the run has no recording');
    else if (Number(row.recording_seq) !== ref.seq) fail('the recording belongs to another run');
    else {
      const recording = await download(db, ref.playerId, board, ref.seq, numberOf(row, 'bytes'));
      // Gone or replaced while the check ran: a newer run is for the next check.
      if (!recording) continue;
      const verdict = await judge(recording, claimed, board);
      if (verdict.ok) {
        await db.run('UPDATE best SET checked = 1 WHERE board = ? AND score_key = ? AND seq = ? AND checked = 0', [board, ref.key, ref.seq]);
        passed++;
      } else fail(verdict.reason);
    }
    if ((at + 1) % 25 === 0) io.out(`  ${at + 1} of ${rows.length} replayed`);
  }
  for (const failure of failures) io.out(`FAKE  ${failure.name} (${failure.board}) claims ${scoreText(failure.claimed)}: ${failure.reason}`);
  for (const skipped of unknownSim) io.out(`SKIPPED  ${skipped.name} (${skipped.board}) was recorded under rules version ${skipped.sim}, which this checkout cannot replay`);
  io.out(`${passed} passed and marked checked, ${failures.length} failed, ${unknownSim.length} skipped`);
  return { checkedAt: now(), passed, failures, unknownSim };
}
