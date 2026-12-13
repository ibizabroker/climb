import { createClient, type Client } from '@libsql/client';

/**
 * A run's id is never reused (AUTOINCREMENT): a background check holds an id, and the run it was started for may be
 * replaced by a better one before the check ends. Nor is a player's, since a rejected first run deletes its player and
 * anything still holding the old id must not reach a stranger.
 *
 * One migration per entry, run in order and recorded in `user_version`, so a database that is behind catches up and one
 * that is current is left alone.
 */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    key_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER NOT NULL REFERENCES players(id),
    board TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('checking', 'confirmed')),
    split1 INTEGER NOT NULL,
    split2 INTEGER NOT NULL,
    split3 INTEGER NOT NULL,
    total INTEGER NOT NULL,
    deaths INTEGER NOT NULL,
    collectibles INTEGER NOT NULL,
    device TEXT NOT NULL,
    sim INTEGER NOT NULL,
    submitted_at INTEGER NOT NULL,
    check_started_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    -- 0 for a run confirmed as claimed without a replay, so it can be checked later.
    verified INTEGER NOT NULL DEFAULT 1,
    recording TEXT NOT NULL
  );
  CREATE UNIQUE INDEX runs_one_confirmed ON runs (player_id, board) WHERE state = 'confirmed';
  CREATE UNIQUE INDEX runs_one_checking ON runs (player_id, board) WHERE state = 'checking';
  CREATE INDEX runs_rank ON runs (board, total, deaths, collectibles DESC, submitted_at, id);
  CREATE TABLE latest (
    player_id INTEGER NOT NULL REFERENCES players(id),
    board TEXT NOT NULL,
    state TEXT NOT NULL,
    PRIMARY KEY (player_id, board)
  );
  CREATE TABLE hits (
    bucket TEXT NOT NULL,
    window INTEGER NOT NULL,
    n INTEGER NOT NULL,
    expires INTEGER NOT NULL,
    PRIMARY KEY (bucket, window)
  );
  CREATE INDEX hits_expires ON hits (expires);
  `,
];

/** A database at `url`: `file:` locally, a Turso URL with its token later. */
export function openDatabase(url: string, authToken?: string): Client {
  return createClient({ url, authToken });
}

export async function migrate(db: Client): Promise<void> {
  const row = (await db.execute('PRAGMA user_version')).rows[0];
  const done = Number(row?.[0] ?? 0);
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < done) continue;
    await db.executeMultiple(`BEGIN; ${sql} PRAGMA user_version = ${index + 1}; COMMIT;`);
  }
}
