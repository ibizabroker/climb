import type { Env } from '../../server/standings/env.js';
import { handleStandingsRequest } from '../../server/standings/pages.js';

export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> => handleStandingsRequest(request, env);
