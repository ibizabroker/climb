import { BOARDS } from '../../src/standings/contract.js';
import { nameKey, parseName } from '../../src/standings/identity.js';
import { removeRun } from './boards.js';
import type { AdminDb, Row } from './db.js';
import { scoreText, type Io } from './io.js';

/** The player `who` names: `#<id>`, or a name as the board shows it. A ban frees the name, so a banned player is found by id. */
async function playerOf(db: AdminDb, io: Io, who: string): Promise<Row | null> {
  const id = /^#(\d+)$/.exec(who)?.[1];
  if (id !== undefined) {
    const player = (await db.run('SELECT id, name, banned_at FROM players WHERE id = ?', [Number(id)])).rows[0];
    return player ?? (io.out(`no player has id ${id}.`), null);
  }
  const name = parseName(who);
  const player = name === null ? undefined : (await db.run('SELECT id, name, banned_at FROM players WHERE name_key = ?', [nameKey(name)])).rows[0];
  return player ?? (io.out(`no player holds the name ${who}. A ban frees the name, so name a banned player by id: ban #<id>.`), null);
}

/**
 * Bans a player: their submits are refused, the name is free, and their bests and recordings leave both boards. Works
 * without a replay, and a second run finishes what a stopped one left. False when the player is not found or a board
 * kept changing.
 */
export async function ban(db: AdminDb, io: Io, who: string, now: () => number = Date.now): Promise<boolean> {
  const player = await playerOf(db, io, who);
  if (!player) return false;
  const id = Number(player.id);
  const name = String(player.name);
  io.out(`${name} (player ${id})${player.banned_at === null ? '' : ', already banned'}`);
  const bests = (await db.run('SELECT board, score_key, seq, split1, split2, split3, deaths, collectibles FROM best WHERE player_id = ?', [id])).rows;
  for (const best of bests) io.out(`  ${String(best.board)}: ${scoreText({ splits: [Number(best.split1), Number(best.split2), Number(best.split3)], deaths: Number(best.deaths), collectibles: Number(best.collectibles) })}`);
  if (!(await io.ask(`Ban ${name} (player ${id}) and remove ${bests.length} runs? [y/N] `))) return (io.out('nobody banned.'), true);
  await db.run("UPDATE players SET banned_at = COALESCE(banned_at, ?), name_key = 'banned:' || id WHERE id = ?", [now(), id]);
  let busy = false;
  for (const board of BOARDS) {
    const best = (await db.run('SELECT score_key, seq FROM best WHERE player_id = ? AND board = ?', [id, board])).rows[0];
    if (best && (await removeRun(db, { board, playerId: id, key: Number(best.score_key), seq: Number(best.seq) })) === 'busy') busy = true;
  }
  io.out(busy ? `banned ${name} (player ${id}), but a board kept changing: run ban #${id} again to finish.` : `banned ${name} (player ${id}). The name is free.`);
  return !busy;
}
