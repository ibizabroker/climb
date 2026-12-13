import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { verifyRun } from '../../src/standings/verify.js';
import { migrate, openDatabase } from './db.js';
import type { Standings } from './handler.js';
import { DEFAULT_LIMITS } from './limits.js';

type Env = Readonly<Record<string, string | undefined>>;

const DEV_DATABASE = 'file:.data/standings.db';
const DEV_PEPPER = 'umbo-local-pepper';

let started: Promise<Standings> | undefined;

/**
 * The pepper the key hashes rest on. The one written here, which everyone can read, serves only a local `file:`
 * database in development, off Vercel. Anywhere else an unset `STANDINGS_PEPPER` gives none, and the server stops.
 * Never change it once deployed: every stored key hash rests on it, and a client whose key the server no longer knows
 * forgets that key, so a new pepper would cost every player their name and keep-my-name code.
 */
export function pepperOf(env: Env): string | undefined {
  if (env.STANDINGS_PEPPER) return env.STANDINGS_PEPPER;
  const local = (env.STANDINGS_DB_URL ?? DEV_DATABASE).startsWith('file:') && !env.VERCEL && env.NODE_ENV !== 'production';
  return local ? DEV_PEPPER : undefined;
}

/**
 * The server as the environment configures it: a `file:` database in the git-ignored `.data/` folder when nothing is
 * set, and the Turso URL and token from `STANDINGS_DB_URL` and `STANDINGS_DB_TOKEN` later. Built once for each process.
 */
export function standingsFromEnv(env: Env, waitUntil: Standings['waitUntil']): Promise<Standings> {
  started ??= (async () => {
    const url = env.STANDINGS_DB_URL ?? DEV_DATABASE;
    const pepper = pepperOf(env);
    if (!pepper) throw new Error('STANDINGS_PEPPER is not set');
    if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true });
    const db = openDatabase(url, env.STANDINGS_DB_TOKEN);
    await migrate(db);
    return { db, pepper, limits: DEFAULT_LIMITS, waitUntil, verify: verifyRun, now: Date.now, timeoutMs: 60_000, sliceSteps: 20_000, maxAttempts: 3 };
  })();
  started.catch(() => (started = undefined));
  return started;
}
