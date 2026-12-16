import { describe, expect, it } from 'vitest';
import type { Board, StandingsView } from '../../src/standings/contract.js';
import { VISITOR_VIEW_TTL_MS, visitorViews, type ViewCache } from './visitor-view.js';

const viewOf = (board: Board, count: number): StandingsView => ({ board, count, top: [], you: null });

function setup(cache?: ViewCache) {
  let clock = 0;
  const loads: Board[] = [];
  let count = 0;
  const views = visitorViews(async (board) => (loads.push(board), viewOf(board, ++count)), () => clock, cache);
  return { views, loads, advance: (ms: number) => void (clock += ms) };
}

/** A Cache API stand-in keyed by URL. */
function fakeCache(): ViewCache & { readonly stored: Map<string, Response> } {
  const stored = new Map<string, Response>();
  return { stored, match: async (request) => stored.get(request.url)?.clone(), put: async (request, response) => void stored.set(request.url, response) };
}

describe('visitorViews', () => {
  it('reads the database once in the time to live, for each board', async () => {
    const { views, loads, advance } = setup();
    expect((await views('normal')).count).toBe(1);
    expect((await views('normal')).count).toBe(1);
    expect((await views('gamer')).count).toBe(2);
    advance(VISITOR_VIEW_TTL_MS - 1);
    expect((await views('normal')).count).toBe(1);
    advance(1);
    expect((await views('normal')).count).toBe(3);
    expect(loads).toEqual(['normal', 'gamer', 'normal']);
  });

  it('shares a view through the cache, so a second isolate does not read the database', async () => {
    const cache = fakeCache();
    const first = setup(cache);
    await first.views('normal');
    expect(cache.stored.get('https://standings.cache.invalid/view/normal')?.headers.get('cache-control')).toBe('public, max-age=30');
    const second = setup(cache);
    expect(await second.views('normal')).toEqual(viewOf('normal', 1));
    expect(second.loads).toEqual([]);
  });

  it('reads the database when the cache fails', async () => {
    const broken: ViewCache = { match: () => Promise.reject(new Error('cache down')), put: () => Promise.reject(new Error('cache down')) };
    const { views, loads } = setup(broken);
    expect((await views('normal')).count).toBe(1);
    expect(loads).toEqual(['normal']);
  });
});
