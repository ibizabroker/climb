import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createFetchClient } from './client';
import { KEY_HEADER, SIM_VERSION, type PlayerName, type SubmitRequest } from './contract';
import { newPlayerKey } from './identity';

type Call = { readonly url: string; readonly init: RequestInit };

function recording(answer: () => Response | Promise<Response>): { readonly calls: Call[]; readonly fetcher: typeof fetch } {
  const calls: Call[] = [];
  return { calls, fetcher: (url, init = {}) => (calls.push({ url: String(url), init }), Promise.resolve(answer())) };
}

const submission: Omit<SubmitRequest, 'op'> = {
  key: newPlayerKey(),
  name: 'Umbo' as PlayerName,
  device: 'desktop',
  run: { v: 1, sim: SIM_VERSION, claimed: { splits: [1, 2, 3], deaths: 0, collectibles: 0 }, chain: { mode: 'gamer', first: [[5, 1, 0, 0, 0, 0]], rest: [] } },
};

describe('the fetch client', () => {
  it('asks for a view with the key in a header and in no URL', async () => {
    const { calls, fetcher } = recording(() => Response.json({ ok: true, value: { board: 'gamer', count: 0, top: [], you: null } }));
    const key = newPlayerKey();
    const reply = await createFetchClient('/api/standings', fetcher).view('gamer', key);
    expect(reply).toEqual({ ok: true, value: { board: 'gamer', count: 0, top: [], you: null } });
    expect(calls[0]?.url).toBe('/api/standings?op=view&board=gamer');
    expect(calls[0]?.init.headers).toEqual({ [KEY_HEADER]: key });
  });

  it('posts a run as the gzip of its JSON', async () => {
    const { calls, fetcher } = recording(() => Response.json({ ok: false, error: { code: 'name-taken' } }, { status: 409 }));
    const reply = await createFetchClient('/api/standings', fetcher).submit(submission);
    expect(reply).toEqual({ ok: false, error: { code: 'name-taken' } });
    const bytes = new Uint8Array(await (calls[0]?.init.body as Blob).arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b]);
    expect(JSON.parse(gunzipSync(bytes).toString())).toEqual({ op: 'submit', ...submission });
  });

  it('answers offline when the request never leaves', async () => {
    const client = createFetchClient('/api/standings', () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await client.page('normal', 0, null)).toEqual({ ok: false, error: { code: 'offline' } });
  });

  it('answers unavailable to an answer that is no reply', async () => {
    const { fetcher } = recording(() => new Response('<html>502</html>', { status: 502 }));
    expect(await createFetchClient('/api/standings', fetcher).view('normal', null)).toEqual({ ok: false, error: { code: 'unavailable' } });
  });
});
