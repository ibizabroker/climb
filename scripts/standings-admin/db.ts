export type Row = Record<string, unknown>;
export type Param = string | number | null;

/** What one statement returned, with the counts D1 bills it by. */
export interface Result {
  readonly rows: readonly Row[];
  /** Rows the statement changed. 0 for a guarded write that lost its race. */
  readonly changes: number;
  readonly read: number;
  readonly written: number;
  /** The database's size in bytes after the statement, when D1 says. */
  readonly size: number | null;
}

/**
 * The only way the admin commands reach the database: one statement at a time, so the real client needs nothing from
 * Cloudflare's HTTP API beyond a single query. Tests put a local D1 behind the same interface.
 */
export interface AdminDb {
  run(sql: string, params?: readonly Param[]): Promise<Result>;
}

export interface Meter {
  readonly db: AdminDb;
  /** What the statements run through `db` have read and written so far. */
  readonly total: () => { read: number; written: number; size: number | null };
}

/** `db` that adds up what each statement costs, for the line a command prints at its end. */
export function metered(inner: AdminDb): Meter {
  const sum = { read: 0, written: 0, size: null as number | null };
  return {
    db: {
      async run(sql, params) {
        const result = await inner.run(sql, params);
        sum.read += result.read;
        sum.written += result.written;
        sum.size = result.size ?? sum.size;
        return result;
      },
    },
    total: () => ({ ...sum }),
  };
}

export const numberOf = (row: Row | undefined, column: string): number => Number(row?.[column] ?? 0);
