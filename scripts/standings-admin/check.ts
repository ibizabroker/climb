import { scoreSteps, type Board, type Score } from '../../src/standings/contract.js';
import { sortKeyOf } from '../../server/standings/rank.js';
import { numberOf, type AdminDb } from './db.js';
import { scoreText, type Io } from './io.js';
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

/** A run the check left unchecked, and why. */
export interface Skipped {
  readonly board: Board;
  readonly playerId: number;
  readonly name: string;
  readonly reason: string;
}

export interface LastCheck {
  readonly checkedAt: number;
  readonly passed: number;
  readonly failures: readonly Failure[];
  readonly skipped: readonly Skipped[];
}

/**
 * The most steps one replay may cost: two hours of climbing. A replay runs at about 60,000 steps a second on a laptop,
 * so the longest takes about 15 seconds. `chainFits` caps an honest chain at the claimed steps plus one per death, so a
 * claim whose steps and deaths together pass this is skipped before its recording is fetched. Skipped, not failed: such
 * a claim ranks below nearly every run, so leaving it unchecked costs nobody a place, while a failure would let one yes
 * remove an honest slow climb.
 */
export const MAX_REPLAY_STEPS = 2 * 60 * 60 * 120;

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
 * Replays every unchecked best, one at a time, and marks the ones that match `checked = 1` as it goes. Hands `save` what
 * it has found at the start, after each failure or skip and at the end, so a check stopped by Ctrl-C or an API error
 * keeps both. Reads only the unchecked rows.
 */
export async function check(db: AdminDb, io: Io, save: (last: LastCheck) => void, judge: Judge = judgeRecording, now: () => number = Date.now): Promise<LastCheck> {
  const { rows } = await db.run(
    `SELECT b.board, b.score_key, b.seq, b.player_id, b.name, b.split1, b.split2, b.split3, b.deaths, b.collectibles, b.sim,
            r.seq AS recording_seq, length(r.recording) AS bytes
     FROM best b LEFT JOIN recordings r ON r.player_id = b.player_id AND r.board = b.board
     WHERE b.checked = 0 ORDER BY b.board, b.score_key, b.seq`,
  );
  io.out(`${rows.length} unchecked runs`);
  const checkedAt = now();
  const failures: Failure[] = [];
  const skipped: Skipped[] = [];
  let passed = 0;
  const found = (): LastCheck => ({ checkedAt, passed, failures: [...failures], skipped: [...skipped] });
  save(found());
  try {
    for (const [at, row] of rows.entries()) {
      const board = String(row.board) as Board;
      const claimed: Score = { splits: [Number(row.split1), Number(row.split2), Number(row.split3)], deaths: Number(row.deaths), collectibles: Number(row.collectibles) };
      const ref = { board, playerId: Number(row.player_id), name: String(row.name), key: Number(row.score_key), seq: Number(row.seq), claimed };
      const fail = (reason: string): void => {
        failures.push({ ...ref, reason });
        io.out(`FAKE  ${ref.name} (${board}, player ${ref.playerId}) claims ${scoreText(claimed)}: ${reason}`);
        save(found());
      };
      const skip = (reason: string): void => {
        skipped.push({ board, playerId: ref.playerId, name: ref.name, reason });
        io.out(`SKIPPED  ${ref.name} (${board}, player ${ref.playerId}): ${reason}`);
        save(found());
      };
      if (!KNOWN_SIM_VERSIONS.includes(Number(row.sim))) skip(`recorded under rules version ${Number(row.sim)}, which this checkout cannot replay`);
      else if (sortKeyOf(claimed) !== ref.key) fail('the stored score key does not match its columns');
      else if (scoreSteps(claimed) + claimed.deaths > MAX_REPLAY_STEPS) skip(`claims ${scoreText(claimed)}, longer than the ${MAX_REPLAY_STEPS / 120 / 3600} hours one replay may take`);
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
  } finally {
    save(found());
  }
  io.out(`${passed} passed and marked checked, ${failures.length} failed, ${skipped.length} skipped`);
  return found();
}
