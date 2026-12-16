import { describe, expect, it } from 'vitest';
import { configFrom, parseEnv } from './config.js';
import { createHttpDb } from './d1-http.js';

const config = { accountId: 'acct', databaseId: 'db1', token: 'secret-token' };

const reply = (status: number, body: unknown) => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const ok = { success: true, errors: [], result: [{ results: [{ n: 3 }], meta: { changes: 2, rows_read: 5, rows_written: 4, size_after: 8192 } }] };

describe('the .env keys', () => {
  it('reads plain, quoted and commented lines', () => {
    expect(parseEnv("# keys\nA=1\nexport B = 'two words'\nC=\"3\" \nD=4 # note\n\nnot a line")).toEqual({ A: '1', B: 'two words', C: '3', D: '4' });
  });

  it('prefers the process environment, then each file in order', () => {
    const got = configFrom([{ CLOUDFLARE_ACCOUNT_ID: 'env' }, { CLOUDFLARE_ACCOUNT_ID: 'file', D1_DATABASE_ID: 'db' }, { CLOUDFLARE_D1_TOKEN: 't' }]);
    expect(got).toEqual({ accountId: 'env', databaseId: 'db', token: 't' });
  });

  it('names each missing key', () => {
    expect(() => configFrom([{ D1_DATABASE_ID: 'db' }])).toThrow(/CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_TOKEN/);
  });
});

describe('the HTTP query client', () => {
  it('posts one statement with the token in the header and reads rows and costs from the reply', async () => {
    const seen: { url: string; headers: Record<string, string>; body: unknown }[] = [];
    const db = createHttpDb(config, async (url, init) => (seen.push({ url, headers: init.headers, body: JSON.parse(init.body) }), reply(200, ok)));
    const result = await db.run('SELECT ? AS n', [3]);
    expect(seen).toEqual([{ url: 'https://api.cloudflare.com/client/v4/accounts/acct/d1/database/db1/query', headers: { authorization: 'Bearer secret-token', 'content-type': 'application/json' }, body: { sql: 'SELECT ? AS n', params: [3] } }]);
    expect(result).toEqual({ rows: [{ n: 3 }], changes: 2, read: 5, written: 4, size: 8192 });
  });

  it('sends the call again after a 429 or a dropped connection, and gives up after three tries', async () => {
    const answers = [reply(429, 'slow down'), null, reply(200, ok)];
    const db = createHttpDb(config, async () => {
      const next = answers.shift();
      if (!next) throw new Error('offline');
      return next;
    }, async () => {});
    expect((await db.run('SELECT 1')).read).toBe(5);
    let calls = 0;
    const down = createHttpDb(config, async () => (calls++, reply(503, 'down')), async () => {});
    await expect(down.run('SELECT 1')).rejects.toThrow('HTTP 503');
    expect(calls).toBe(4);
  });

  it('reports a refused query with Cloudflare\'s message and never the token', async () => {
    const db = createHttpDb(config, async () => reply(400, { success: false, errors: [{ code: 7500, message: 'no such table: nope' }], result: [] }));
    const error = await db.run('SELECT * FROM nope').catch((caught: Error) => caught);
    expect((error as Error).message).toBe('D1 refused the query (HTTP 400): no such table: nope');
    expect((error as Error).message).not.toContain('secret-token');
  });
});
