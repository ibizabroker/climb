import { BOARDS } from '../../src/standings/contract.js';
import type { PlayerName } from '../../src/standings/contract.js';
import { nameKey } from '../../src/standings/identity.js';
import { removeRun } from './boards.js';
import type { AdminDb } from './db.js';
import { scoreText, type Io } from './io.js';

/**
 * Bans a player by name: their submits are refused, the name is free, and their bests and recordings leave both boards.
 * Works without a replay, and a second run finishes what a stopped one left.
 */
export async function ban(db: AdminDb, io: Io, name: string, now: () => number = Date.now): Promise<void> {
  const key = nameKey(name as PlayerName);
  let { rows } = await db.run('SELECT id, name, banned_at FROM players WHERE name_key = ?', [key]);
  if (rows.length === 0) rows = (await db.run('SELECT id, name, banned_at FROM players WHERE banned_at IS NOT NULL AND lower(name) = ?', [key])).rows;
  const player = rows[0];
  if (!player) return io.out(`no player is named ${name}.`);
  const id = Number(player.id);
  io.out(`${String(player.name)} (player ${id})${player.banned_at === null ? '' : ', already banned'}`);
  const bests = (await db.run('SELECT board, score_key, seq, split1, split2, split3, deaths, collectibles FROM best WHERE player_id = ?', [id])).rows;
  for (const best of bests) io.out(`  ${String(best.board)}: ${scoreText({ splits: [Number(best.split1), Number(best.split2), Number(best.split3)], deaths: Number(best.deaths), collectibles: Number(best.collectibles) })}`);
  if (!(await io.ask(`Ban ${String(player.name)} and remove ${bests.length} runs? [y/N] `))) return io.out('nobody banned.');
  await db.run("UPDATE players SET banned_at = COALESCE(banned_at, ?), name_key = 'banned:' || id WHERE id = ?", [now(), id]);
  let busy = false;
  for (const board of BOARDS) {
    const best = (await db.run('SELECT score_key, seq FROM best WHERE player_id = ? AND board = ?', [id, board])).rows[0];
    if (best && (await removeRun(db, { board, playerId: id, key: Number(best.score_key), seq: Number(best.seq) })) === 'busy') busy = true;
  }
  io.out(busy ? 'banned, but a board kept changing: run ban again to finish.' : 'banned. The name is free.');
}
