import type { D1Database } from '@cloudflare/workers-types';
import type { AdminDb, Param } from './db.js';
import type { Io } from './io.js';

/** A local D1 database behind the interface the commands use, with the row counts D1 reports. */
export function localDb(d1: D1Database): AdminDb {
  return {
    async run(sql, params: readonly Param[] = []) {
      const { results, meta } = await d1.prepare(sql).bind(...params).all<Record<string, unknown>>();
      return { rows: results, changes: meta.changes, read: meta.rows_read, written: meta.rows_written, size: meta.size_after ?? null };
    },
  };
}

/** An `Io` that records what a command printed and answers each question with `answer`. */
export function scriptedIo(answer: boolean): Io & { readonly lines: string[]; readonly asked: string[] } {
  const lines: string[] = [];
  const asked: string[] = [];
  return {
    lines,
    asked,
    out: (line) => void lines.push(line),
    ask: async (question) => (asked.push(question), answer),
  };
}
