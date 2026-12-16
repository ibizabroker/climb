import type { StandingsClient } from './client';
import {
  compareScores,
  NEIGHBOURS,
  PAGE_SIZE,
  TOP_ROWS,
  type Board,
  type Device,
  type PlayerKey,
  type PlayerName,
  type Score,
  type Standing,
  type StandingsView,
  type TransientCode,
} from './contract';
import { nameKey } from './identity';

/** A row that is on the board before the first call. */
export interface SeedRow {
  readonly board: Board;
  readonly name: PlayerName;
  readonly score: Score;
  readonly device: Device;
  readonly at: string;
}

/** A server in memory, for the screens' tests and for the game with no server running. It reads no recording. */
export interface MockClient extends StandingsClient {
  /** Removes a player's rows as the owner's script does for a fake run: the player stays, with no time. */
  readonly remove: (name: PlayerName) => void;
  /** Bans a player as the script does: their rows go, their name is free, and their next submit is refused as `banned`. */
  readonly ban: (name: PlayerName) => void;
  /** While a code is set, every call fails with it. `offline` fails as a browser with no network does. */
  readonly fail: (code: TransientCode | 'offline' | null) => void;
}

interface Player {
  name: PlayerName;
  banned: boolean;
}

interface Row {
  readonly board: Board;
  readonly player: Player;
  readonly score: Score;
  readonly device: Device;
  readonly at: string;
}

export function createMockClient(seed: readonly SeedRow[] = [], now: () => string = () => new Date().toISOString()): MockClient {
  const players = new Map<PlayerKey, Player>();
  const newPlayer = (name: PlayerName): Player => ({ name, banned: false });
  let rows: Row[] = seed.map(({ name, ...row }) => ({ ...row, player: newPlayer(name) }));
  let failing: TransientCode | 'offline' | null = null;

  const taken = (name: PlayerName, by: Player | null): boolean =>
    [...players.values(), ...rows.map((row) => row.player)].some((player) => player !== by && !player.banned && nameKey(player.name) === nameKey(name));

  function standings(board: Board, viewer: Player | null): Standing[] {
    return rows
      .filter((row) => row.board === board)
      .sort((a, b) => compareScores(a.score, b.score) || a.at.localeCompare(b.at))
      .map((row, index) => ({
        rank: index + 1,
        name: row.player.name,
        score: row.score,
        device: row.device,
        at: row.at,
        ...(row.player === viewer && { mine: true as const }),
      }));
  }

  function viewOf(board: Board, viewer: Player | null): StandingsView {
    const all = standings(board, viewer);
    const mine = all.findIndex((row) => row.mine);
    const around = mine < 0 ? [] : all.slice(Math.max(0, mine - NEIGHBOURS), mine + NEIGHBOURS + 1);
    return { board, count: all.length, top: all.slice(0, TOP_ROWS), you: viewer && { name: viewer.name, around } };
  }

  const viewer = (key: PlayerKey | null): Player | null => (key && players.get(key)) || null;
  const ok = <T>(value: T) => Promise.resolve({ ok: true, value } as const);
  const no = <C extends string>(code: C) => Promise.resolve({ ok: false, error: { code } } as const);

  return {
    submit({ key, name, device, run }) {
      if (failing) return no(failing);
      let player = players.get(key);
      if (!player) {
        if (taken(name, null)) return no('name-taken');
        player = newPlayer(name);
        players.set(key, player);
      }
      if (player.banned) return no('banned');
      const board = run.chain.mode;
      const best = standings(board, player).find((row) => row.mine);
      const kept = !best || compareScores(run.claimed, best.score) < 0;
      if (kept) {
        rows = rows.filter((row) => row.board !== board || row.player !== player);
        rows.push({ board, player, score: run.claimed, device, at: now() });
      }
      return ok({ kept, view: viewOf(board, player) });
    },
    view: (board, key) => (failing ? no(failing) : ok(viewOf(board, viewer(key)))),
    page(board, from, key) {
      if (failing) return no(failing);
      const all = standings(board, viewer(key));
      return ok({ board, count: all.length, from, rows: all.slice(from, from + PAGE_SIZE) });
    },
    rename(key, name) {
      if (failing) return no(failing);
      const player = players.get(key);
      if (!player) return no('unknown-player');
      if (player.banned) return no('banned');
      if (taken(name, player)) return no('name-taken');
      player.name = name;
      return ok({ name });
    },
    remove(name) {
      rows = rows.filter((row) => row.player.name !== name);
    },
    ban(name) {
      for (const player of players.values()) if (player.name === name) player.banned = true;
      rows = rows.filter((row) => row.player.name !== name);
    },
    fail(code) {
      failing = code;
    },
  };
}
