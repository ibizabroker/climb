import { NEIGHBOURS, PAGE_SIZE, TOP_ROWS, type Board, type BoardPage, type Device, type PlayerName, type Standing, type StandingsView } from '../../src/standings/contract.js';
import { TRIES, chunkQuery, chunksOf, indexQuery, nonceQuery, rowsOf, sameNonce, storedIndex, type Db, type Row } from './db.js';
import { chunkIdAtRank, chunkIdFor, entryAt, rankOf, type Entry, type SortKey } from './rank.js';

/** A player id that no player has, for a viewer with no name. */
export const NOBODY = 0;

const COLUMNS = 'score_key, seq, player_id, name, split1, split2, split3, deaths, collectibles, device, submitted_at';

export const entryOf = (row: Row): Entry => ({ key: Number(row.score_key) as SortKey, seq: Number(row.seq) });

/** The player's best on a board, by the `best_player` index. */
export const bestQuery = (db: Db, board: Board, player: number) => db.prepare(`SELECT ${COLUMNS} FROM best WHERE player_id = ? AND board = ?`).bind(player, board);

function standing(row: Row, rank: number, me: number): Standing {
  const base = {
    rank,
    name: String(row.name) as PlayerName,
    score: {
      splits: [Number(row.split1), Number(row.split2), Number(row.split3)] as const,
      deaths: Number(row.deaths),
      collectibles: Number(row.collectibles),
    },
    device: String(row.device) as Device,
    at: new Date(Number(row.submitted_at)).toISOString(),
  };
  return Number(row.player_id) === me ? { ...base, mine: true } : base;
}

const changing = (): Error => new Error('standings: the rank index kept changing under a read');

/**
 * Up to `PAGE_SIZE` rows from rank `from + 1`. The index and one chunk give the run at that rank, and the rows are one
 * range scan of `best` from it, so a page deep in the board costs what the first one does. The last batch reads the
 * nonce again, so a page never mixes the board before a write with the board after it.
 */
export async function pageOf(db: Db, board: Board, from: number, me: number): Promise<BoardPage> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const [indexRows = []] = await rowsOf(db, [indexQuery(db, board)]);
    const stored = storedIndex(indexRows);
    const { index } = stored;
    const id = chunkIdAtRank(index, from + 1);
    if (id === null) return { board, count: index.total, from, rows: [] };
    const chunks = chunksOf(index, [id], await rowsOf(db, [chunkQuery(db, id)]));
    const first = chunks === 'stale' ? null : entryAt(index, chunks, from + 1);
    if (!first) continue;
    const [rows = [], nonceRows = []] = await rowsOf(db, [
      db
        .prepare(`SELECT ${COLUMNS} FROM best WHERE board = ? AND (score_key, seq) >= (?, ?) ORDER BY score_key, seq LIMIT ?`)
        .bind(board, first.key, first.seq, PAGE_SIZE),
      nonceQuery(db, board),
    ]);
    if (!sameNonce(nonceRows, stored)) continue;
    return { board, count: index.total, from, rows: rows.map((row, at) => standing(row, from + 1 + at, me)) };
  }
  throw changing();
}

/**
 * A board's head, and the player's own row with its exact rank and neighbours. The rank is the index row and one
 * chunk, whatever the board's size. The second batch reads the nonce again, so the head and the rank are of one board.
 */
export async function viewOf(db: Db, board: Board, player: { readonly id: number; readonly name: PlayerName } | null): Promise<StandingsView> {
  const me = player?.id ?? NOBODY;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const [indexRows = [], topRows = [], ownRows = []] = await rowsOf(db, [
      indexQuery(db, board),
      db.prepare(`SELECT ${COLUMNS} FROM best WHERE board = ? ORDER BY score_key, seq LIMIT ?`).bind(board, TOP_ROWS),
      ...(player ? [bestQuery(db, board, player.id)] : []),
    ]);
    const stored = storedIndex(indexRows);
    const { index } = stored;
    const head = { board, count: index.total, top: topRows.map((row, at) => standing(row, at + 1, me)) };
    if (!player) return { ...head, you: null };
    const own = ownRows[0];
    if (!own) return { ...head, you: { name: player.name, around: [] } };
    const entry = entryOf(own);
    const id = chunkIdFor(index, entry);
    if (id === null) throw new Error('standings: a best is on a board whose rank index is empty');
    const beside = `SELECT ${COLUMNS} FROM best WHERE board = ? AND (score_key, seq)`;
    const [chunkRows = [], above = [], below = [], nonceRows = []] = await rowsOf(db, [
      chunkQuery(db, id),
      db.prepare(`${beside} < (?, ?) ORDER BY score_key DESC, seq DESC LIMIT ?`).bind(board, entry.key, entry.seq, NEIGHBOURS),
      db.prepare(`${beside} > (?, ?) ORDER BY score_key, seq LIMIT ?`).bind(board, entry.key, entry.seq, NEIGHBOURS),
      nonceQuery(db, board),
    ]);
    if (!sameNonce(nonceRows, stored)) continue;
    const chunks = chunksOf(index, [id], [chunkRows]);
    if (chunks === 'stale') continue;
    const rank = rankOf(index, chunks, entry);
    const around = [
      ...above.reverse().map((row, at) => standing(row, rank - above.length + at, me)),
      standing(own, rank, me),
      ...below.map((row, at) => standing(row, rank + 1 + at, me)),
    ];
    return { ...head, you: { name: player.name, around } };
  }
  throw changing();
}
