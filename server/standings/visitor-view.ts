import type { Board, StandingsView } from '../../src/standings/contract.js';

/** How long a visitor's board may be out of date: the top rows and the count. */
export const VISITOR_VIEW_TTL_MS = 30_000;

/** The part of the Workers Cache API the views use. The Node dev server has none. */
export interface ViewCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

interface Kept {
  /** When the view stops being served, in ms. It travels with the view, so no copy outlives the first. */
  readonly until: number;
  readonly view: StandingsView;
}

/**
 * The board as a visitor with no name sees it, at most `VISITOR_VIEW_TTL_MS` old: kept in this isolate's memory first,
 * then in the data centre's Cache API when the host has one, then read from the database. Most requests are for this
 * view, so the database sees about one read of it in 30 s for each isolate and data centre. `origin` is the request's,
 * so a preview and production never share a cached board.
 */
export function visitorViews(load: (board: Board) => Promise<StandingsView>, now: () => number, cache?: ViewCache): (board: Board, origin: string) => Promise<StandingsView> {
  const memory = new Map<string, Kept>();
  return async (board, origin) => {
    const url = `${origin}/__visitor-view/${board}`;
    const kept = memory.get(url);
    if (kept && kept.until > now()) return kept.view;
    const shared = await cache
      ?.match(new Request(url))
      .then((hit) => (hit ? (hit.json() as Promise<Kept>) : undefined))
      .catch(() => undefined);
    const fresh = shared && shared.until > now() ? shared : { until: now() + VISITOR_VIEW_TTL_MS, view: await load(board) };
    memory.set(url, fresh);
    if (fresh !== shared) {
      const stored = Response.json(fresh, { headers: { 'cache-control': `public, max-age=${VISITOR_VIEW_TTL_MS / 1000}` } });
      await cache?.put(new Request(url), stored).catch(() => undefined);
    }
    return fresh.view;
  };
}
