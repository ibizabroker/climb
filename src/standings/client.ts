import {
  KEY_HEADER,
  STANDINGS_PATH,
  type Board,
  type BoardPage,
  type PlayerKey,
  type PlayerName,
  type PostRequest,
  type ReadCode,
  type RenameCode,
  type Renamed,
  type StandingsView,
  type SubmitCode,
  type SubmitOutcome,
  type SubmitRequest,
  type WireReply,
} from './contract';

/** `offline` is the browser's own: the request never reached the server. A run it stops is worth sending again. */
export type Reply<T, C extends string> = WireReply<T, C | 'offline'>;

/** Everything the screens ask the server. No call throws or rejects: each failure is a reply. */
export interface StandingsClient {
  /** Sends a whole run. The first submission under a key claims `name`. */
  readonly submit: (submission: Omit<SubmitRequest, 'op'>) => Promise<Reply<SubmitOutcome, SubmitCode>>;
  /** The top of a board, and the player's place on it when `key` owns a name. */
  readonly view: (board: Board, key: PlayerKey | null) => Promise<Reply<StandingsView, ReadCode>>;
  /** A batch of the full board, the first row at rank `from + 1`. */
  readonly page: (board: Board, from: number, key: PlayerKey | null) => Promise<Reply<BoardPage, ReadCode>>;
  readonly rename: (key: PlayerKey, name: PlayerName) => Promise<Reply<Renamed, RenameCode>>;
}

const failed = <C extends string>(code: C) => ({ ok: false, error: { code } }) as const;

/** The answer's envelope. What is inside it is the server's own and is trusted. */
function isReply(body: unknown): body is WireReply<unknown, string> {
  if (typeof body !== 'object' || body === null || !('ok' in body)) return false;
  if (body.ok === true) return 'value' in body;
  return body.ok === false && 'error' in body && typeof body.error === 'object' && body.error !== null && 'code' in body.error;
}

/** The gzip of `json`, or `json` itself in a browser with no `CompressionStream`. */
async function packed(json: string): Promise<{ readonly body: BodyInit; readonly type: string }> {
  if (typeof CompressionStream === 'undefined') return { body: json, type: 'application/json' };
  const zipped = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return { body: await new Response(zipped).blob(), type: 'application/gzip' };
}

export function createFetchClient(endpoint: string = STANDINGS_PATH, fetcher: typeof fetch = (...args) => fetch(...args)): StandingsClient {
  async function call<T, C extends string>(url: string, init: RequestInit): Promise<Reply<T, C | 'unavailable'>> {
    let response: Response;
    try {
      response = await fetcher(url, init);
    } catch {
      return failed('offline');
    }
    const body: unknown = await response.json().catch(() => null);
    return isReply(body) ? (body as WireReply<T, C>) : failed('unavailable');
  }

  const get = <T>(query: Record<string, string>, key: PlayerKey | null) =>
    call<T, ReadCode>(`${endpoint}?${new URLSearchParams(query)}`, { headers: key ? { [KEY_HEADER]: key } : {} });

  async function post<T, C extends string>(request: PostRequest) {
    const { body, type } = await packed(JSON.stringify(request));
    return call<T, C>(endpoint, { method: 'POST', headers: { 'content-type': type }, body });
  }

  return {
    submit: (submission) => post<SubmitOutcome, SubmitCode>({ op: 'submit', ...submission }),
    view: (board, key) => get<StandingsView>({ op: 'view', board }, key),
    page: (board, from, key) => get<BoardPage>({ op: 'page', board, from: String(from) }, key),
    rename: (key, name) => post<Renamed, RenameCode>({ op: 'rename', key, name }),
  };
}
