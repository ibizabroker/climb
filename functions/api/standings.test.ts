import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { CLAIM_HEADER, type StandingsView, type WireReply } from '../../src/standings/contract.js';
import { claimHeader } from '../../src/standings/client.js';
import { BIOME_FLOORS } from '../../server/standings/claim.js';
import type { Env } from '../../server/standings/env.js';
import { emptyDatabase } from '../../server/standings/workers-support.js';
import { onRequest } from './standings';

const KEY = 'UMBO-7QK2-M9XF';
const call = (request: Request) => onRequest({ request, env: env as unknown as Env });
const viewOf = async (key?: string) => {
  const response = await call(new Request('https://umbo.test/api/standings?op=view&board=normal', { headers: key ? { 'x-umbo-key': key } : {} }));
  return ((await response.json()) as Extract<WireReply<StandingsView, string>, { ok: true }>).value;
};

describe('the standings Pages Function', () => {
  it('serves the board from D1 with the secret from its environment, and keeps the visitor view for 30 s', async () => {
    await emptyDatabase();
    expect((await viewOf()).count).toBe(0);

    const score = { splits: BIOME_FLOORS, deaths: 0, collectibles: 0 };
    const claim = claimHeader({ key: KEY as never, name: 'Ann' as never, device: 'desktop', run: { v: 1, sim: 1, claimed: score, chain: { mode: 'normal', first: [], rest: [] } } });
    const submitted = await call(new Request('https://umbo.test/api/standings', { method: 'POST', headers: { authorization: `Bearer ${KEY}`, [CLAIM_HEADER]: claim }, body: new Uint8Array([0x1f, 0x8b, 1]) }));
    expect(await submitted.json()).toMatchObject({ ok: true, value: { kept: true } });

    expect((await viewOf(KEY)).count).toBe(1);
    expect((await viewOf(KEY)).you?.around).toMatchObject([{ rank: 1, name: 'Ann' }]);
    expect((await viewOf()).count).toBe(0);
  });
});
