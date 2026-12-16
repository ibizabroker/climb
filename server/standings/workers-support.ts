import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { PlayerName, Score } from '../../src/standings/contract.js';
import type { Db } from './db.js';
import type { Claimant, NewRun } from './store.js';

const TABLES = ['recordings', 'best', 'players', 'rank_chunk', 'hits'];

/** The test file's local D1 database with the migrations applied and every table as the first migration leaves it. */
export async function emptyDatabase(): Promise<D1Database> {
  const { DB, TEST_MIGRATIONS } = env as { DB: D1Database; TEST_MIGRATIONS: unknown };
  await applyD1Migrations(DB, TEST_MIGRATIONS);
  await DB.batch([...TABLES.map((table) => DB.prepare(`DELETE FROM ${table}`)), DB.prepare("UPDATE rank_index SET nonce = '', seq = 0, total = 0, chunks = '[]'")]);
  return DB;
}

export interface Cost {
  readonly read: number;
  readonly written: number;
  readonly batches: number;
}

/**
 * A database that counts what D1 bills, from the `meta` of every statement, and runs `before` ahead of each batch
 * with that batch's SQL, so a test can put another writer between two steps of an operation. The standings reach D1
 * only through `prepare`, `bind` and `batch`, so nothing gets past it.
 */
export function tapped(real: D1Database, before: (sql: readonly string[]) => Promise<void> = async () => {}) {
  const total = { read: 0, written: 0, batches: 0 };
  const inner = new WeakMap<object, { statement: D1PreparedStatement; sql: string }>();
  const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const outer = { bind: (...values: unknown[]) => wrap(statement.bind(...values), sql) };
    inner.set(outer, { statement, sql });
    return outer as D1PreparedStatement;
  };
  const db: Db = {
    prepare: (sql) => wrap(real.prepare(sql), sql),
    batch: async (statements) => {
      const items = statements.map((statement) => inner.get(statement)!);
      await before(items.map((item) => item.sql));
      const results = await real.batch(items.map((item) => item.statement));
      total.batches++;
      for (const { meta } of results) {
        total.read += meta.rows_read;
        total.written += meta.rows_written;
      }
      return results as never;
    },
  };
  /** What `work` cost on its own. */
  const costOf = async (work: () => Promise<unknown>): Promise<Cost> => {
    const start = { ...total };
    await work();
    return { read: total.read - start.read, written: total.written - start.written, batches: total.batches - start.batches };
  };
  return { db, costOf };
}

export const scoreOf = (total: number, deaths = 0, collectibles = 0): Score => ({ splits: [total - 2, 1, 1], deaths, collectibles });

/** A run whose recording is the gzip magic bytes and `tag`, so a test can tell which run's recording is stored. */
export const runOf = (score: Score, tag = 0, board: NewRun['board'] = 'normal'): NewRun => ({ board, score, device: 'desktop', sim: 1, recording: new Uint8Array([0x1f, 0x8b, tag & 0xff]), now: 1_700_000_000_000 + tag });

export const claimantOf = (name: string): Claimant => ({ keyHash: `hash-${name}`, name: name as PlayerName, nameKey: name.toLowerCase() });

/** A seeded generator (mulberry32), so a failing run is the same on the next try. */
export function seeded(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
  };
}
