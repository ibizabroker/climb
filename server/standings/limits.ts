import type { Client } from '@libsql/client';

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
  readonly any: Omit<Limit, 'bucket'>;
  readonly submit: Omit<Limit, 'bucket'>;
  readonly guess: Omit<Limit, 'bucket'>;
}

export const DEFAULT_LIMITS: Limits = {
  any: { windowS: 60, max: 120 },
  submit: { windowS: 3600, max: 10 },
  guess: { windowS: 3600, max: 20 },
};

const windowOf = (limit: Limit, nowMs: number): number => Math.floor(nowMs / (limit.windowS * 1000));
/** Whether the `n`th hit in a window is refused: the first `max` go through. */
const refused = (n: number, limit: Limit): boolean => n > limit.max;
const retryAfterS = (limit: Limit, nowMs: number): number => Math.max(1, Math.ceil(((windowOf(limit, nowMs) + 1) * limit.windowS * 1000 - nowMs) / 1000));

/** Counts a hit. Null when it is within the limit, and otherwise the seconds until the next window. */
export async function hit(db: Client, limit: Limit, nowMs: number): Promise<number | null> {
  const window = windowOf(limit, nowMs);
  const { rows } = await db.execute({
    sql: `INSERT INTO hits (bucket, window, n, expires) VALUES (?, ?, 1, ?)
          ON CONFLICT (bucket, window) DO UPDATE SET n = n + 1 RETURNING n`,
    args: [limit.bucket, window, (window + 2) * limit.windowS * 1000],
  });
  const n = Number(rows[0]?.n);
  if (n === 1) await db.execute({ sql: 'DELETE FROM hits WHERE expires < ?', args: [nowMs] });
  return refused(n, limit) ? retryAfterS(limit, nowMs) : null;
}

/** What `hit` would answer for the next hit, without counting it. */
export async function exhausted(db: Client, limit: Limit, nowMs: number): Promise<number | null> {
  const { rows } = await db.execute({ sql: 'SELECT n FROM hits WHERE bucket = ? AND window = ?', args: [limit.bucket, windowOf(limit, nowMs)] });
  return refused(Number(rows[0]?.n ?? 0) + 1, limit) ? retryAfterS(limit, nowMs) : null;
}
