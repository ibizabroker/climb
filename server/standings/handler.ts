import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';
import type { Client } from '@libsql/client';
import {
  KEY_HEADER,
  SIM_VERSION,
  compareScores,
  needsReplay,
  type Board,
  type ErrorCode,
  type PlayerKey,
  type Score,
  type SubmitOutcome,
  type WireReply,
} from '../../src/standings/contract.js';
import { nameKey, parseName } from '../../src/standings/identity.js';
import { NOBODY, pageOf, viewOf } from './board.js';
import { checkRun, sweep, type Checking } from './check.js';
import { exhausted, hit, type Limit, type Limits } from './limits.js';
import * as store from './store.js';
import { decodeJson, parseBoard, parseKey, parsePost, readBody, type RawPost } from './wire.js';

/** Everything the handler leans on, so a test or a host can swap any of it. */
export interface Standings extends Checking {
  readonly db: Client;
  /** Mixed into every hash the database keeps: the keys and the callers' addresses. */
  readonly pepper: string;
  readonly limits: Limits;
  /** Lets work go on after the answer is sent. */
  readonly waitUntil: (work: Promise<unknown>) => void;
}

const STATUS: Record<ErrorCode, number> = {
  'rate-limited': 429,
  unavailable: 503,
  malformed: 400,
  'name-invalid': 422,
  'name-taken': 409,
  'too-large': 413,
  'sim-mismatch': 409,
  'unknown-player': 404,
};

const ok = (value: unknown): Response => Response.json({ ok: true, value } satisfies WireReply<unknown, ErrorCode>);

function fail(code: ErrorCode, retryAfterS?: number): Response {
  const error = retryAfterS === undefined ? { code } : { code, retryAfterS };
  const headers = retryAfterS === undefined ? undefined : { 'retry-after': String(retryAfterS) };
  return Response.json({ ok: false, error } satisfies WireReply<never, ErrorCode>, { status: STATUS[code], headers });
}

/**
 * The block a caller's limits count against: an IPv4 address, or the /64 of an IPv6 one, since one home or phone is
 * given a whole /64 and could take a new address for each request.
 */
export function addressBlock(address: string): string {
  if (!isIPv6(address)) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  const [head = '', tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

/** The caller's address block, hashed, so the database holds no address. */
function caller(request: Request, pepper: string): string {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
  return createHash('sha256').update(`${pepper}:ip:${addressBlock(address)}`).digest('hex').slice(0, 24);
}

/** A rate-limit answer, or null when the caller may go on. */
async function throttled(standings: Standings, bucket: string, limit: Limits[keyof Limits]): Promise<Response | null> {
  const wait = await hit(standings.db, { bucket, ...limit }, standings.now());
  return wait === null ? null : fail('rate-limited', wait);
}

/** Looks the key up. A key the server does not know counts as a guess, and a caller out of guesses is stopped before the lookup. */
async function playerOf(standings: Standings, who: string, key: PlayerKey | null): Promise<store.Player | null | Response> {
  if (!key) return null;
  const guess: Limit = { bucket: `guess:${who}`, ...standings.limits.guess };
  const waiting = await exhausted(standings.db, guess, standings.now());
  if (waiting !== null) return fail('rate-limited', waiting);
  const player = await store.playerByKeyHash(standings.db, store.hashKey(standings.pepper, key));
  if (player) return player;
  const wait = await hit(standings.db, guess, standings.now());
  return wait === null ? null : fail('rate-limited', wait);
}

async function read(standings: Standings, request: Request, who: string): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const board = parseBoard(query.get('board'));
  const op = query.get('op');
  const header = request.headers.get(KEY_HEADER);
  const key = header === null ? null : parseKey(header);
  if (!board || (op !== 'view' && op !== 'page') || (header !== null && !key)) return fail('malformed');
  const player = await playerOf(standings, who, key);
  if (player instanceof Response) return player;
  if (op === 'view') return ok(await viewOf(standings.db, board, player));
  const from = Number(query.get('from') ?? 0);
  if (!Number.isSafeInteger(from) || from < 0) return fail('malformed');
  return ok(await pageOf(standings.db, board, from, player?.id ?? NOBODY));
}

async function submit(standings: Standings, who: string, post: Extract<RawPost, { op: 'submit' }>): Promise<Response> {
  const { db } = standings;
  const { upload } = post;
  const slow = await throttled(standings, `submit:${who}`, standings.limits.submit);
  if (slow) return slow;
  if (upload.sim !== SIM_VERSION) return fail('sim-mismatch');
  const board: Board = upload.chain.mode;
  const hash = store.hashKey(standings.pepper, post.key);
  const run = { board, claimed: upload.claimed, device: post.device, sim: upload.sim, chain: upload.chain, now: standings.now() };

  let player = await playerOf(standings, who, post.key);
  if (player instanceof Response) return player;
  if (!player) {
    const name = parseName(post.name);
    if (!name) return fail('name-invalid');
    if ((await store.addPlayerWithRun(db, hash, name, nameKey(name), run)) === 'added') return checked(standings, board, hash, upload.claimed);
    // A submit with the same key may have claimed it a moment ago.
    player = await store.playerByKeyHash(db, hash);
    if (!player) return fail('name-taken');
  }
  const best = await store.bestScore(db, player.id, board, run.now - standings.timeoutMs);
  if (best && compareScores(upload.claimed, best) >= 0) return ok({ kept: false, view: await viewOf(db, board, player) } satisfies SubmitOutcome);
  await store.addRun(db, hash, run);
  return checked(standings, board, hash, upload.claimed);
}

/** Starts the check of the run just stored for the key, and answers with its board. A run taken unreplayed settles first. */
async function checked(standings: Standings, board: Board, hash: string, claimed: Score): Promise<Response> {
  const player = await store.playerByKeyHash(standings.db, hash);
  if (!player) return fail('unavailable');
  const id = await store.checkingRun(standings.db, player.id, board);
  if (id !== null && !needsReplay(claimed)) await checkRun(standings, id);
  else if (id !== null) standings.waitUntil(checkRun(standings, id));
  return ok({ kept: true, view: await viewOf(standings.db, board, player) } satisfies SubmitOutcome);
}

async function rename(standings: Standings, who: string, post: Extract<RawPost, { op: 'rename' }>): Promise<Response> {
  const player = await playerOf(standings, who, post.key);
  if (player instanceof Response) return player;
  if (!player) return fail('unknown-player');
  const name = parseName(post.name);
  if (!name) return fail('name-invalid');
  const owner = await store.playerByNameKey(standings.db, nameKey(name));
  if (owner !== null && owner !== player.id) return fail('name-taken');
  await store.rename(standings.db, player.id, name, nameKey(name));
  return ok({ name });
}

async function write(standings: Standings, request: Request, who: string): Promise<Response> {
  const body = await readBody(request);
  if (!body.ok) return fail(body.fault);
  const json = decodeJson(body.value);
  if (!json.ok) return fail(json.fault);
  const post = parsePost(json.value);
  if (!post.ok) return fail(post.fault);
  return post.value.op === 'submit' ? submit(standings, who, post.value) : rename(standings, who, post.value);
}

/**
 * Answers one request to `STANDINGS_PATH`, as `src/standings/contract.ts` lays the wire out. The Vercel function in
 * `api/` and the dev server's middleware both call it, so neither holds any logic of its own.
 */
export async function handleStandings(request: Request, standings: Standings): Promise<Response> {
  try {
    const who = caller(request, standings.pepper);
    const slow = await throttled(standings, `any:${who}`, standings.limits.any);
    if (slow) return slow;
    const response = request.method === 'GET' ? await read(standings, request, who) : request.method === 'POST' ? await write(standings, request, who) : fail('malformed');
    // After the answer, so the sweep never revives a stalled check this request has just weighed.
    standings.waitUntil(sweep(standings));
    return response;
  } catch (error) {
    console.error('standings: request failed', error);
    return fail('unavailable');
  }
}
