import type { Config } from './config.js';
import type { AdminDb, Result, Row } from './db.js';

const RETRIES = 3;

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; text(): Promise<string> }>;

interface Reply {
  readonly success?: boolean;
  readonly errors?: readonly { code?: number; message?: string }[];
  readonly result?: readonly {
    readonly results?: readonly Row[];
    readonly meta?: { changes?: number; rows_read?: number; rows_written?: number; size_after?: number };
  }[];
}

/**
 * D1 through Cloudflare's HTTP query API: `POST .../d1/database/{id}/query` with `{ sql, params }`, which answers
 * `{ success, errors, result: [{ results, meta }] }`. One statement a call. A call that fails with a 429, a 5xx or
 * no answer is sent again after a pause, which is safe because every write the commands make is guarded by a
 * condition that holds once. The token goes into one header and no message.
 */
export function createHttpDb(config: Config, fetcher: Fetcher = (url, init) => fetch(url, init), pause: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms))): AdminDb {
  const url = `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/d1/database/${config.databaseId}/query`;
  const headers = { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' };

  async function send(body: string): Promise<{ status: number; text: string } | null> {
    try {
      const response = await fetcher(url, { method: 'POST', headers, body });
      return { status: response.status, text: await response.text() };
    } catch {
      return null;
    }
  }

  return {
    async run(sql, params = []): Promise<Result> {
      const body = JSON.stringify({ sql, params });
      let answer = await send(body);
      for (let attempt = 1; attempt <= RETRIES && (!answer || answer.status === 429 || answer.status >= 500); attempt++) {
        await pause(500 * 2 ** attempt);
        answer = await send(body);
      }
      if (!answer) throw new Error('D1 could not be reached');
      let reply: Reply = {};
      try {
        reply = JSON.parse(answer.text) as Reply;
      } catch {
        // an HTML error page, as from a gateway: the status says enough
      }
      const first = reply.result?.[0];
      if (answer.status !== 200 || reply.success !== true || !first) {
        const why = reply.errors?.map((error) => error.message).filter(Boolean).join('; ');
        throw new Error(`D1 refused the query (HTTP ${answer.status})${why ? `: ${why}` : ''}`);
      }
      const meta = first.meta ?? {};
      return { rows: first.results ?? [], changes: meta.changes ?? 0, read: meta.rows_read ?? 0, written: meta.rows_written ?? 0, size: meta.size_after ?? null };
    },
  };
}
