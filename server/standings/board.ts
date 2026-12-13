import type { Client, InValue, Row } from '@libsql/client';
import {
  NEIGHBOURS,
  PAGE_SIZE,
  TOP_ROWS,
  type Board,
  type BoardPage,
  type Device,
  type PlayerName,
  type RowState,
  type Standing,
  type StandingsView,
  type You,
} from '../../src/standings/contract.js';

/** A player id that no player has, for a viewer with no name. */
export const NOBODY = 0;

/**
 * The rows a viewer sees, ranked: every confirmed row, with the viewer's own checking row in place of their confirmed
 * one. The order is the contract's: time, fewer deaths, more collectibles, then the earlier submission.
 */
const VISIBLE = `
  WITH visible AS (
    SELECT r.player_id, r.state, r.split1, r.split2, r.split3, r.deaths, r.collectibles, r.device, r.submitted_at, p.name,
           ROW_NUMBER() OVER (ORDER BY r.total, r.deaths, r.collectibles DESC, r.submitted_at, r.id) AS rank
    FROM runs r JOIN players p ON p.id = r.player_id
    WHERE r.board = :board AND (
      (r.state = 'confirmed' AND NOT (r.player_id = :me AND EXISTS (
        SELECT 1 FROM runs c WHERE c.player_id = r.player_id AND c.board = r.board AND c.state = 'checking')))
      OR (r.state = 'checking' AND r.player_id = :me))
  )`;

function standing(row: Row, me: number): Standing {
  const base = {
    rank: Number(row.rank),
    name: String(row.name) as PlayerName,
    score: {
      splits: [Number(row.split1), Number(row.split2), Number(row.split3)] as const,
      deaths: Number(row.deaths),
      collectibles: Number(row.collectibles),
    },
    device: String(row.device) as Device,
    at: new Date(Number(row.submitted_at)).toISOString(),
  };
  return Number(row.player_id) === me ? { ...base, mine: String(row.state) as RowState } : base;
}

async function select(db: Client, board: Board, me: number, tail: string, args: Record<string, InValue> = {}): Promise<Standing[]> {
  const { rows } = await db.execute({ sql: `${VISIBLE} SELECT * FROM visible ${tail}`, args: { board, me, ...args } });
  return rows.map((row) => standing(row, me));
}

async function count(db: Client, board: Board, me: number): Promise<number> {
  const { rows } = await db.execute({ sql: `${VISIBLE} SELECT COUNT(*) AS n FROM visible`, args: { board, me } });
  return Number(rows[0]?.n ?? 0);
}

export async function pageOf(db: Client, board: Board, from: number, me: number): Promise<BoardPage> {
  const rows = await select(db, board, me, 'ORDER BY rank LIMIT :limit OFFSET :from', { limit: PAGE_SIZE, from });
  return { board, count: await count(db, board, me), from, rows };
}

/** Where a check stands for the player's last stored run on `board`. */
async function latestOf(db: Client, board: Board, player: number): Promise<You['latest']> {
  const { rows } = await db.execute({ sql: 'SELECT state FROM latest WHERE player_id = ? AND board = ?', args: [player, board] });
  return (rows[0] ? String(rows[0].state) : 'none') as You['latest'];
}

export async function viewOf(db: Client, board: Board, player: { readonly id: number; readonly name: PlayerName } | null): Promise<StandingsView> {
  const me = player?.id ?? NOBODY;
  const top = await select(db, board, me, 'ORDER BY rank LIMIT :limit', { limit: TOP_ROWS });
  const total = await count(db, board, me);
  if (!player) return { board, count: total, top, you: null };
  const own = (await select(db, board, me, 'WHERE player_id = :me'))[0];
  const around = own
    ? await select(db, board, me, 'WHERE rank BETWEEN :low AND :high ORDER BY rank', { low: own.rank - NEIGHBOURS, high: own.rank + NEIGHBOURS })
    : [];
  return { board, count: total, top, you: { name: player.name, latest: await latestOf(db, board, player.id), around } };
}
