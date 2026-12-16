import { rowsOf, type Db } from './db.js';

/** At most `max` hits on `bucket` in each `windowS` seconds. */
export interface Limit {
  readonly bucket: string;
  readonly windowS: number;
  readonly max: number;
}

/**
 * The limits for one caller, which the database keeps, since a function has no memory between requests. The key
 * limit counts only a key the server does not know, so a caller who guesses is stopped long before 40 bits are covered.
 */
export interface Limits {
  readonly submit: Omit<Limit, 'bucket'>;
  readonly guess: Omit<Limit, 'bucket'>;
}

export const DEFAULT_LIMITS: Limits = {
  submit: { windowS: 3600, max: 10 },
  guess: { windowS: 3600, max: 20 },
};

/** When the window that holds `nowMs` ends, in ms. It names the window in the `hits` table. */
const windowEnd = (limit: Limit, nowMs: number): number => (Math.floor(nowMs / (limit.windowS * 1000)) + 1) * limit.windowS * 1000;
/** Whether the `n`th hit in a window is refused: the first `max` go through. */
const refused = (n: number, limit: Limit): boolean => n > limit.max;
const retryAfterS = (limit: Limit, nowMs: number): number => Math.max(1, Math.ceil((windowEnd(limit, nowMs) - nowMs) / 1000));

/**
 * Counts a hit. Null when it is within the limit, and otherwise the seconds until the next window. The same batch
 * clears the windows that have ended, which reads only those and costs one row written for each.
 */
export async function hit(db: Db, limit: Limit, nowMs: number): Promise<number | null> {
  const [rows = []] = await rowsOf(db, [
    db
      .prepare('INSERT INTO hits (expires, bucket, n) VALUES (?, ?, 1) ON CONFLICT (expires, bucket) DO UPDATE SET n = n + 1 RETURNING n')
      .bind(windowEnd(limit, nowMs), limit.bucket),
    db.prepare('DELETE FROM hits WHERE expires <= ?').bind(nowMs),
  ]);
  return refused(Number(rows[0]?.n), limit) ? retryAfterS(limit, nowMs) : null;
}

/** What `hit` would answer for the next hit, without counting it. */
export async function exhausted(db: Db, limit: Limit, nowMs: number): Promise<number | null> {
  const [rows = []] = await rowsOf(db, [db.prepare('SELECT n FROM hits WHERE expires = ? AND bucket = ?').bind(windowEnd(limit, nowMs), limit.bucket)]);
  return refused(Number(rows[0]?.n ?? 0) + 1, limit) ? retryAfterS(limit, nowMs) : null;
}
