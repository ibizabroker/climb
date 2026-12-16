import { Readable } from 'node:stream';
import type { ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import type { Env } from './env.js';

const PATH = '/api/standings';

function toRequest(req: Connect.IncomingMessage): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  if (!headers.has('cf-connecting-ip') && req.socket.remoteAddress) headers.set('cf-connecting-ip', req.socket.remoteAddress);
  const method = req.method ?? 'GET';
  const body = method === 'GET' || method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream<Uint8Array>);
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.originalUrl ?? req.url ?? PATH}`, { method, headers, body, duplex: 'half' } as RequestInit);
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}

/**
 * Serves the standings API from the dev server, so `npm run dev` gives the game and its API on one origin. It runs
 * the same entry as the Pages Function, with the D1 database and `.dev.vars` secrets that Wrangler's platform proxy
 * provides, kept under `.wrangler/`. The server code loads through Vite, which keeps it out of the client bundle,
 * and never runs in a build.
 */
export function standingsDevServer(): Plugin {
  let proxy: Promise<{ env: Env; dispose: () => Promise<void> }> | undefined;
  return {
    name: 'standings-dev-server',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.once('close', () => void proxy?.then((p) => p.dispose()));
      server.middlewares.use(PATH, (req, res) => {
        void (async () => {
          try {
            proxy ??= import('wrangler')
              .then(({ getPlatformProxy }) => getPlatformProxy<Env>())
              .catch((error: unknown) => {
                proxy = undefined;
                throw error;
              });
            const [{ handleStandingsRequest }, { env }] = await Promise.all([
              server.ssrLoadModule('/server/standings/pages.ts') as Promise<typeof import('./pages.js')>,
              proxy,
            ]);
            await send(res, await handleStandingsRequest(toRequest(req), env));
          } catch (error) {
            server.config.logger.error(`standings: ${String(error)}`);
            await send(res, Response.json({ ok: false, error: { code: 'unavailable' } }, { status: 503 }));
          }
        })();
      });
    },
  };
}
