import { waitUntil } from '@vercel/functions';
import { handleStandings } from '../server/standings/handler';
import { standingsFromEnv } from '../server/standings/runtime';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleStandings(request, await standingsFromEnv(process.env, waitUntil));
  },
};
