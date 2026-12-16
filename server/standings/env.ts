import type { D1Database } from '@cloudflare/workers-types';

/** The bindings a Pages Function receives: the D1 database in `wrangler.jsonc` and the secret from `.dev.vars` or the project. */
export interface Env {
  readonly DB: D1Database;
  readonly STANDINGS_PEPPER: string;
}
