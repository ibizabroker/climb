import type { Board, StandingsView } from '../../src/standings/contract.js';

/** How long a visitor's board may be out of date: the top rows and the count. */
export const VISITOR_VIEW_TTL_MS = 30_000;

/** The part of the Workers Cache API the views use. The Node dev server has none. */
export interface ViewCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

const cacheRequest = (board: Board): Request => new Request(`https://standings.cache.invalid/view/${board}`);

/**
 * The board as a visitor with no name sees it, kept for `VISITOR_VIEW_TTL_MS`: in this isolate's memory first, then in
 * the data centre's Cache API when the host has one, then read from the database. Most requests are for this view, so
 * the database sees about one read of it in 30 s for each isolate and data centre.
 */
export function visitorViews(load: (board: Board) => Promise<StandingsView>, now: () => number, cache?: ViewCache): (board: Board) => Promise<StandingsView> {
  const memory = new Map<Board, { readonly until: number; readonly view: StandingsView }>();
  return async (board) => {
    const kept = memory.get(board);
    if (kept && kept.until > now()) return kept.view;
    const shared = await cache?.match(cacheRequest(board)).catch(() => undefined);
    const view = shared ? ((await shared.json()) as StandingsView) : await load(board);
    memory.set(board, { until: now() + VISITOR_VIEW_TTL_MS, view });
    if (!shared) {
      const stored = Response.json(view, { headers: { 'cache-control': `public, max-age=${VISITOR_VIEW_TTL_MS / 1000}` } });
      await cache?.put(cacheRequest(board), stored).catch(() => undefined);
    }
    return view;
  };
}
