import type { ErrorCode, WireReply } from '../../src/standings/contract';

/**
 * Answers one request to `STANDINGS_PATH`, as `src/standings/contract.ts` lays the wire out. The Vercel function in
 * `api/` and the dev server's middleware both call it, so neither holds any logic of its own.
 */
export function handleStandings(request: Request): Promise<Response> {
  void request;
  const reply: WireReply<never, ErrorCode> = { ok: false, error: { code: 'unavailable' } };
  return Promise.resolve(Response.json(reply, { status: 503 }));
}
