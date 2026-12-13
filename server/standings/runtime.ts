import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { verifyRun } from '../../src/standings/verify';
import { migrate, openDatabase } from './db';
import type { Standings } from './handler';
import { DEFAULT_LIMITS } from './limits';

type Env = Readonly<Record<string, string | undefined>>;

const DEV_DATABASE = 'file:.data/standings.db';
const DEV_PEPPER = 'umbo-local-pepper';

let started: Promise<Standings> | undefined;

/**
 * The server as the environment configures it: a `file:` database in the git-ignored `.data/` folder when nothing is
 * set, and the Turso URL and token from `STANDINGS_DB_URL` and `STANDINGS_DB_TOKEN` later. A production run with no
 * `STANDINGS_PEPPER` stops, since the key hashes would rest on a pepper everyone can read here. Built once for each process.
 */
export function standingsFromEnv(env: Env, waitUntil: Standings['waitUntil']): Promise<Standings> {
  started ??= (async () => {
    const url = env.STANDINGS_DB_URL ?? DEV_DATABASE;
    const pepper = env.STANDINGS_PEPPER ?? (env.NODE_ENV === 'production' ? undefined : DEV_PEPPER);
    if (!pepper) throw new Error('STANDINGS_PEPPER is not set');
    if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true });
    const db = openDatabase(url, env.STANDINGS_DB_TOKEN);
    await migrate(db);
    return { db, pepper, limits: DEFAULT_LIMITS, waitUntil, verify: verifyRun, now: Date.now, timeoutMs: 60_000, sliceSteps: 20_000, maxAttempts: 3 };
  })();
  started.catch(() => (started = undefined));
  return started;
}
