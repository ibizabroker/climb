import {
  CLAIM_HEADER,
  CLAIM_VERSION,
  KEY_HEADER,
  MAX_RECORDING_BYTES,
  STANDINGS_PATH,
  type Board,
  type BoardPage,
  type PlayerKey,
  type PlayerName,
  type RenameRequest,
  type RunChain,
  type ReadCode,
  type RenameCode,
  type Renamed,
  type StandingsView,
  type SubmitCode,
  type SubmitOutcome,
  type Claim,
  type Submission,
  type WireReply,
} from './contract';

/**
 * `offline` and `unsupported` are the browser's own: the request never reached the server. A run `offline` stops is worth
 * sending again. `unsupported` means this browser cannot compress a recording, so sending again would never work.
 */
export type Reply<T, C extends string> = WireReply<T, C | 'offline' | 'unsupported'>;

/** Everything the screens ask the server. No call throws or rejects: each failure is a reply. */
export interface StandingsClient {
  /** Sends a whole run. The first submission under a key claims `name`. */
  readonly submit: (submission: Submission) => Promise<Reply<SubmitOutcome, SubmitCode>>;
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

/** The claim as header text: JSON with every character outside printable ASCII written as a `\u` escape. */
export function claimHeader(submission: Submission): string {
  const { run, device, name } = submission;
  const claim: Claim = {
    v: CLAIM_VERSION,
    board: run.chain.mode,
    splits: run.claimed.splits,
    deaths: run.claimed.deaths,
    collectibles: run.claimed.collectibles,
    device,
    sim: run.sim,
    name,
  };
  return JSON.stringify(claim).replace(/[^\x20-\x7e]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/** The recording as the server stores it: the chain's JSON, gzipped. Null where the browser cannot gzip. */
export async function gzipChain(chain: RunChain): Promise<Blob | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const zipped = new Blob([JSON.stringify(chain)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(zipped).blob();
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

  async function submit(submission: Submission): Promise<Reply<SubmitOutcome, SubmitCode>> {
    const recording = await gzipChain(submission.run.chain);
    if (!recording) return failed('unsupported');
    if (recording.size > MAX_RECORDING_BYTES) return failed('too-large');
    return call<SubmitOutcome, SubmitCode>(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${submission.key}`, [CLAIM_HEADER]: claimHeader(submission), 'content-type': 'application/octet-stream' },
      body: recording,
    });
  }

  function rename(key: PlayerKey, name: PlayerName) {
    const request: RenameRequest = { op: 'rename', key, name };
    return call<Renamed, RenameCode>(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) });
  }

  return {
    submit,
    view: (board, key) => get<StandingsView>({ op: 'view', board }, key),
    page: (board, from, key) => get<BoardPage>({ op: 'page', board, from: String(from) }, key),
    rename,
  };
}
