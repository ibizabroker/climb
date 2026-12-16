import type { Env } from './env.js';

/** The one entry the Pages Function and the dev server share. */
// The request and the bindings are for the handler the next units put here.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function handleStandingsRequest(_request: Request, _env: Env): Promise<Response> {
  return Response.json({ ok: false, error: { code: 'unavailable' } }, { status: 503 });
}
