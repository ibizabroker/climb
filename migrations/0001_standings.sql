-- The Global Standings on D1. The queries that read and write these tables are in server/standings/.

CREATE TABLE players (
  id INTEGER PRIMARY KEY,            -- never reused: players are never deleted, and a ban keeps the row
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,     -- lowercase form; a banned player's becomes 'banned:<id>', freeing the name
  key_hash TEXT NOT NULL UNIQUE,     -- hash of the browser's secret key with the pepper
  created_at INTEGER NOT NULL,
  banned_at INTEGER                  -- set by a ban; this player's submits and renames are refused
);

-- One best per player and board. The primary key is the board order, so a page is one range scan.
CREATE TABLE best (
  board TEXT NOT NULL,               -- 'normal' or 'gamer'
  score_key INTEGER NOT NULL,        -- total * 2^21 + min(deaths, 65535) * 32 + (31 - collectibles)
  seq INTEGER NOT NULL,              -- the submission id from rank_index.seq, so the earlier of two equal scores ranks first
  player_id INTEGER NOT NULL REFERENCES players(id),
  name TEXT NOT NULL,                -- copied from players so a page reads one table
  split1 INTEGER NOT NULL,           -- sim steps, 1/120 s
  split2 INTEGER NOT NULL,
  split3 INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  collectibles INTEGER NOT NULL,
  device TEXT NOT NULL,              -- 'desktop' or 'phone'
  sim INTEGER NOT NULL,              -- game rules version, so the admin script replays with the right rules
  checked INTEGER NOT NULL DEFAULT 0, -- 1 once the admin script's replay matched the claim
  submitted_at INTEGER NOT NULL,
  PRIMARY KEY (board, score_key, seq)
) WITHOUT ROWID;
CREATE UNIQUE INDEX best_player ON best (player_id, board);
CREATE INDEX best_unchecked ON best (checked) WHERE checked = 0;

-- The recording behind each best. Replaced with the best, pruned by the admin script once checked.
CREATE TABLE recordings (
  player_id INTEGER NOT NULL,
  board TEXT NOT NULL,
  seq INTEGER NOT NULL,              -- the best's seq, so a stale recording is never replayed against a newer best
  recording BLOB NOT NULL,           -- gzipped chain exactly as the browser sent it
  PRIMARY KEY (player_id, board)
) WITHOUT ROWID;

-- One row per board. Every write to a board's best rows and chunks swaps the nonce in the same batch.
CREATE TABLE rank_index (
  board TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  seq INTEGER NOT NULL,              -- the last submission id given out on this board; it only grows
  total INTEGER NOT NULL,
  chunks TEXT NOT NULL               -- JSON: [[firstKey, firstSeq, count, chunkId], ...]
) WITHOUT ROWID;
INSERT INTO rank_index (board, nonce, seq, total, chunks) VALUES ('normal', '', 0, 0, '[]'), ('gamer', '', 0, 0, '[]');

CREATE TABLE rank_chunk (
  id INTEGER PRIMARY KEY,
  board TEXT NOT NULL,
  keys TEXT NOT NULL                 -- JSON: [key, seq, key, seq, ...], sorted
);

-- Hourly limits only: submit and guess. The window's end leads the key, so clearing old windows reads only those.
CREATE TABLE hits (
  expires INTEGER NOT NULL,          -- when the window ends, in ms
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (expires, bucket)
) WITHOUT ROWID;
