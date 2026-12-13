import { waitUntil } from '@vercel/functions';
import { handleStandings } from '../server/standings/handler.js';
import { standingsFromEnv } from '../server/standings/runtime.js';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleStandings(request, await standingsFromEnv(process.env, waitUntil));
  },
};
