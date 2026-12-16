import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { claimHeader, createFetchClient } from './client';
import { CLAIM_HEADER, KEY_HEADER, MAX_RECORDING_BYTES, SIM_VERSION, type Claim, type PlayerName, type Submission } from './contract';
import { newPlayerKey } from './identity';

type Call = { readonly url: string; readonly init: RequestInit };

function recording(answer: () => Response | Promise<Response>): { readonly calls: Call[]; readonly fetcher: typeof fetch } {
  const calls: Call[] = [];
  return { calls, fetcher: (url, init = {}) => (calls.push({ url: String(url), init }), Promise.resolve(answer())) };
}

const submission: Submission = {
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

  it('posts a run as a keyed claim in headers and the gzip of its chain as the body', async () => {
    const { calls, fetcher } = recording(() => Response.json({ ok: false, error: { code: 'name-taken' } }, { status: 409 }));
    const reply = await createFetchClient('/api/standings', fetcher).submit(submission);
    expect(reply).toEqual({ ok: false, error: { code: 'name-taken' } });
    const { method, headers, body } = calls[0]?.init ?? {};
    expect(method).toBe('POST');
    expect(headers).toMatchObject({ authorization: `Bearer ${submission.key}`, 'content-type': 'application/octet-stream' });
    const bytes = new Uint8Array(await (body as Blob).arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b]);
    expect(JSON.parse(gunzipSync(bytes).toString())).toEqual(submission.run.chain);
    const claim = JSON.parse((headers as Record<string, string>)[CLAIM_HEADER] ?? '') as Claim;
    expect(claim).toEqual({ v: 1, board: 'gamer', splits: [1, 2, 3], deaths: 0, collectibles: 0, device: 'desktop', sim: SIM_VERSION, name: 'Umbo' });
  });

  it('keeps the claim header to printable ASCII whatever the name holds, and reads back whole', () => {
    const name = 'Zoë 山 \u{1F344}' as PlayerName;
    const header = claimHeader({ ...submission, name });
    expect(header).toMatch(/^[\x20-\x7e]*$/);
    expect((JSON.parse(header) as Claim).name).toBe(name);
  });

  it('refuses a recording past the limit without sending it', async () => {
    const { calls, fetcher } = recording(() => Response.json({ ok: true, value: {} }));
    const noise = Array.from({ length: MAX_RECORDING_BYTES / 2 }, (_, index) => [(index * 2654435761) >>> 0, index % 7, index % 5, 0, 0, 0]);
    const big: Submission = { ...submission, run: { ...submission.run, chain: { mode: 'gamer', first: noise as never, rest: [] } } };
    expect(await createFetchClient('/api/standings', fetcher).submit(big)).toEqual({ ok: false, error: { code: 'too-large' } });
    expect(calls).toEqual([]);
  });

  it('refuses for good, without sending, in a browser that cannot compress', async () => {
    const { calls, fetcher } = recording(() => Response.json({ ok: true, value: {} }));
    vi.stubGlobal('CompressionStream', undefined);
    try {
      expect(await createFetchClient('/api/standings', fetcher).submit(submission)).toEqual({ ok: false, error: { code: 'unsupported' } });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(calls).toEqual([]);
  });

  it('sends a rename as plain JSON with no claim', async () => {
    const { calls, fetcher } = recording(() => Response.json({ ok: true, value: { name: 'Stipe' } }));
    const key = newPlayerKey();
    await createFetchClient('/api/standings', fetcher).rename(key, 'Stipe' as PlayerName);
    expect(calls[0]?.init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ op: 'rename', key, name: 'Stipe' });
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
