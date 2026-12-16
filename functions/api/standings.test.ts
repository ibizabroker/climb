import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { onRequest } from './standings';
import type { Env } from '../../server/standings/env.js';

describe('the standings Pages Function', () => {
  it('answers every request with unavailable', async () => {
    const response = await onRequest({ request: new Request('https://umbo.test/api/standings?op=view&board=normal'), env: env as unknown as Env });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: { code: 'unavailable' } });
  });

  it('has a local D1 database to query', async () => {
    const db = (env as unknown as Env).DB;
    await db.exec('CREATE TABLE smoke (n INTEGER)');
    await db.prepare('INSERT INTO smoke (n) VALUES (?)').bind(7).run();
    expect(await db.prepare('SELECT n FROM smoke').first('n')).toBe(7);
  });
});
