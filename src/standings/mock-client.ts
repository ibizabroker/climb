import type { StandingsClient } from './client';
import {
  compareScores,
  NEIGHBOURS,
  PAGE_SIZE,
  SIM_VERSION,
  TOP_ROWS,
  type Board,
  type Device,
  type PlayerKey,
  type PlayerName,
  type RowState,
  type Score,
  type Standing,
  type StandingsView,
  type TransientCode,
  type You,
} from './contract';
import { nameKey } from './identity';

/** A confirmed row that is on the board before the first call. */
export interface SeedRow {
  readonly board: Board;
  readonly name: PlayerName;
  readonly score: Score;
  readonly device: Device;
  readonly at: string;
}

/** A server in memory, for the screens' tests and for the game with no server running. It checks no recording. */
export interface MockClient extends StandingsClient {
  /**
   * Ends every check as the server's replay would: a confirmed run takes its player's row, a rejected one is removed,
   * and so is a player left with no run.
   */
  readonly settle: (outcome: 'confirmed' | 'rejected') => void;
  /** While a code is set, every call fails with it. `offline` fails as a browser with no network does. */
  readonly fail: (code: TransientCode | 'offline' | null) => void;
}

interface Player {
  name: PlayerName;
  readonly latest: Record<Board, You['latest']>;
}

interface Row {
  readonly board: Board;
  readonly player: Player;
  readonly score: Score;
  readonly device: Device;
  readonly at: string;
  state: RowState;
}

export function createMockClient(seed: readonly SeedRow[] = [], now: () => string = () => new Date().toISOString()): MockClient {
  const players = new Map<PlayerKey, Player>();
  const newPlayer = (name: PlayerName): Player => ({ name, latest: { normal: 'none', gamer: 'none' } });
  let rows: Row[] = seed.map(({ name, ...row }) => ({ ...row, player: newPlayer(name), state: 'confirmed' }));
  let failing: TransientCode | 'offline' | null = null;

  const taken = (name: PlayerName, by: Player | null): boolean =>
    [...players.values(), ...rows.map((row) => row.player)].some((player) => player !== by && nameKey(player.name) === nameKey(name));

  /** The board as `viewer` sees it: every confirmed row, but for the viewer the run being checked in place of it. */
  function standings(board: Board, viewer: Player | null): Standing[] {
    const checking = rows.find((row) => row.board === board && row.player === viewer && row.state === 'checking');
    return rows
      .filter((row) => row.board === board && (row.state === 'confirmed' ? !checking || row.player !== viewer : row === checking))
      .sort((a, b) => compareScores(a.score, b.score) || a.at.localeCompare(b.at))
      .map((row, index) => ({
        rank: index + 1,
        name: row.player.name,
        score: row.score,
        device: row.device,
        at: row.at,
        ...(row.player === viewer && { mine: row.state }),
      }));
  }

  function viewOf(board: Board, viewer: Player | null): StandingsView {
    const all = standings(board, viewer);
    const mine = all.findIndex((row) => row.mine);
    const around = mine < 0 ? [] : all.slice(Math.max(0, mine - NEIGHBOURS), mine + NEIGHBOURS + 1);
    return { board, count: all.length, top: all.slice(0, TOP_ROWS), you: viewer && { name: viewer.name, latest: viewer.latest[board], around } };
  }

  const viewer = (key: PlayerKey | null): Player | null => (key && players.get(key)) || null;
  const ok = <T>(value: T) => Promise.resolve({ ok: true, value } as const);
  const no = <C extends string>(code: C) => Promise.resolve({ ok: false, error: { code } } as const);

  return {
    submit({ key, name, device, run }) {
      if (failing) return no(failing);
      if (run.sim !== SIM_VERSION) return no('sim-mismatch');
      let player = players.get(key);
      if (!player) {
        if (taken(name, null)) return no('name-taken');
        player = newPlayer(name);
        players.set(key, player);
      }
      const board = run.chain.mode;
      const best = standings(board, player).find((row) => row.mine);
      const kept = !best || compareScores(run.claimed, best.score) < 0;
      if (kept) {
        rows = rows.filter((row) => row.board !== board || row.player !== player || row.state !== 'checking');
        rows.push({ board, player, score: run.claimed, device, at: now(), state: 'checking' });
        player.latest[board] = 'checking';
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
      if (taken(name, player)) return no('name-taken');
      player.name = name;
      return ok({ name });
    },
    settle(outcome) {
      for (const row of rows.filter((each) => each.state === 'checking')) {
        row.player.latest[row.board] = outcome;
        const replaced = (each: Row): boolean => each !== row && each.board === row.board && each.player === row.player;
        rows = rows.filter((each) => (outcome === 'confirmed' ? !replaced(each) : each !== row));
        if (outcome === 'confirmed') row.state = 'confirmed';
      }
      for (const [key, player] of players) if (!rows.some((row) => row.player === player)) players.delete(key);
    },
    fail(code) {
      failing = code;
    },
  };
}
