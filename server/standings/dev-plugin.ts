import { Readable } from 'node:stream';
import type { ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';

const PATH = '/api/standings';

function toRequest(req: Connect.IncomingMessage): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  if (!headers.has('x-forwarded-for') && req.socket.remoteAddress) headers.set('x-forwarded-for', req.socket.remoteAddress);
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
 * Serves the standings API from the dev server, so `npm run dev` gives the game and its API on one origin. The server
 * code loads through Vite, which keeps it out of the client bundle, and never runs in a build.
 */
export function standingsDevServer(): Plugin {
  return {
    name: 'standings-dev-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(PATH, (req, res) => {
        void (async () => {
          try {
            const [{ handleStandings }, { standingsFromEnv }] = await Promise.all([
              server.ssrLoadModule('/server/standings/handler.ts') as Promise<typeof import('./handler')>,
              server.ssrLoadModule('/server/standings/runtime.ts') as Promise<typeof import('./runtime')>,
            ]);
            const standings = await standingsFromEnv(process.env, (work) => void work.catch((error: unknown) => console.error('standings: background work failed', error)));
            await send(res, await handleStandings(toRequest(req), standings));
          } catch (error) {
            server.config.logger.error(`standings: ${String(error)}`);
            await send(res, Response.json({ ok: false, error: { code: 'unavailable' } }, { status: 503 }));
          }
        })();
      });
    },
  };
}
