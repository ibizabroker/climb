import { viewOf } from './board.js';
import type { Env } from './env.js';
import { handleStandings, type Standings } from './handler.js';
import { DEFAULT_LIMITS } from './limits.js';
import { visitorViews, type ViewCache } from './visitor-view.js';

let views: ReturnType<typeof visitorViews> | undefined;

/** The one entry the Pages Function and the dev server share. */
export function handleStandingsRequest(request: Request, env: Env): Promise<Response> {
  const cache = (globalThis as { caches?: { default?: ViewCache } }).caches?.default;
  views ??= visitorViews((board) => viewOf(env.DB, board, null), Date.now, cache);
  const standings: Standings = { db: env.DB, pepper: env.STANDINGS_PEPPER, limits: DEFAULT_LIMITS, now: Date.now, visitorView: views };
  return handleStandings(request, standings);
}
