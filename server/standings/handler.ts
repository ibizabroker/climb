import { createHash } from 'node:crypto';
import { CLAIM_HEADER, KEY_HEADER, MAX_RECORDING_BYTES, type Board, type Claim, type ErrorCode, type PlayerKey, type PlayerName, type StandingsView, type SubmitOutcome, type WireReply } from '../../src/standings/contract.js';
import { nameKey, parseName } from '../../src/standings/identity.js';
import { NOBODY, pageOf, viewOf } from './board.js';
import { isPlausible } from './claim.js';
import type { Db } from './db.js';
import { hit, type Limits } from './limits.js';
import * as store from './store.js';
import { bearerKey, looksGzipped, MAX_RENAME_BYTES, parseBoard, parseClaim, parseKey, parseRename, readBody } from './wire.js';

/** Everything the handler leans on, so a test or a host can swap any of it. */
export interface Standings {
  readonly db: Db;
  /** Mixed into every hash the database keeps: the keys and the callers' addresses. */
  readonly pepper: string;
  readonly limits: Limits;
  readonly now: () => number;
  /** The board as a visitor with no name sees it, which a host may keep for a while. */
  readonly visitorView: (board: Board) => Promise<StandingsView>;
}

const STATUS: Record<ErrorCode, number> = {
  'rate-limited': 429,
  unavailable: 503,
  malformed: 400,
  'name-invalid': 422,
  'name-taken': 409,
  'too-large': 413,
  'unknown-player': 404,
  banned: 403,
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
  if (!address.includes(':')) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  const [head = '', tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

const digest = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 24);

/** The caller's address block, hashed, so the database holds no address. Cloudflare sets `CF-Connecting-IP`, and a caller cannot. */
const callerOf = (request: Request, pepper: string): string => digest(`${pepper}:ip:${addressBlock(request.headers.get('cf-connecting-ip') ?? 'unknown')}`);

/** A rate-limit answer, or null when the caller may go on. */
async function throttled(standings: Standings, bucket: string, limit: Limits[keyof Limits]): Promise<Response | null> {
  const wait = await hit(standings.db, { bucket, ...limit }, standings.now());
  return wait === null ? null : fail('rate-limited', wait);
}

const playerOf = (standings: Standings, key: PlayerKey): Promise<store.Player | null> => store.playerByKeyHash(standings.db, store.hashKey(standings.pepper, key));

/**
 * Counts a key the server does not know as a guess. A known key never counts and is never stopped, so the players
 * behind one shared address, as on a phone network, keep their names while someone there guesses.
 */
const guessed = (standings: Standings, who: string): Promise<Response | null> => throttled(standings, `guess:${who}`, standings.limits.guess);

async function read(standings: Standings, request: Request, who: string): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const board = parseBoard(query.get('board'));
  const op = query.get('op');
  const header = request.headers.get(KEY_HEADER);
  const key = header === null ? null : parseKey(header);
  if (!board || (op !== 'view' && op !== 'page') || (header !== null && !key)) return fail('malformed');
  const from = Number(query.get('from') ?? 0);
  if (op === 'page' && (!Number.isSafeInteger(from) || from < 0)) return fail('malformed');
  const player = key ? await playerOf(standings, key) : null;
  if (key && !player) {
    const slow = await guessed(standings, who);
    if (slow) return slow;
  }
  if (op === 'page') return ok(await pageOf(standings.db, board, from, player?.id ?? NOBODY));
  if (!player) return ok(await standings.visitorView(board));
  // A banned player keeps a name on file, so the game keeps the key and the ban cannot be dodged with a new name.
  if (player.bannedAt !== null) return ok(await withoutRows(standings, board, player));
  return ok(await viewOf(standings.db, board, player));
}

/** The visitor's view with the player named but none of their rows. */
const withoutRows = async (standings: Standings, board: Board, player: store.Player): Promise<StandingsView> => ({ ...(await standings.visitorView(board)), you: { name: player.name, around: [] } });

/**
 * Puts the claim on the board for the key's player, or claims `who` for the key with the run when the key is new. A
 * `Response` when the run is refused, and otherwise whether it beat the player's best, with the player.
 */
async function place(standings: Standings, hash: string, who: store.Player | PlayerName, claim: Claim, recording: Uint8Array): Promise<Response | { player: store.Player; kept: boolean }> {
  const { db } = standings;
  const run: store.NewRun = { board: claim.board, score: claim, device: claim.device, sim: claim.sim, recording, now: standings.now() };
  let player: store.Player;
  if (typeof who === 'string') {
    const added = await store.addPlayerWithRun(db, { keyHash: hash, name: who, nameKey: nameKey(who) }, run);
    if (added === 'name-taken') return fail('name-taken');
    if (added === 'busy') return fail('unavailable');
    const claimed = await store.playerByKeyHash(db, hash);
    if (!claimed) return fail('unavailable');
    if (added === 'kept') return { player: claimed, kept: true };
    // `key-known`: a submit with the same key claimed it a moment ago, so this run is the known player's.
    player = claimed;
  } else player = who;
  if (player.bannedAt !== null) return fail('banned');
  const placed = await store.submitRun(db, player, run);
  if (placed === 'banned') return fail('banned');
  if (placed === 'busy') return fail('unavailable');
  return { player, kept: placed === 'kept' };
}

async function submit(standings: Standings, request: Request, who: string): Promise<Response> {
  const key = bearerKey(request.headers.get('authorization'));
  const claim = parseClaim(request.headers.get(CLAIM_HEADER));
  if (!key || !claim.ok) return fail('malformed');
  if (!isPlausible(claim.value)) return fail('malformed');
  const body = await readBody(request, MAX_RECORDING_BYTES);
  if (!body.ok) return fail(body.fault);
  if (!looksGzipped(body.value)) return fail('malformed');

  const hash = store.hashKey(standings.pepper, key);
  const player = await store.playerByKeyHash(standings.db, hash);
  if (player && player.bannedAt !== null) return fail('banned');
  const claimant = player ?? parseName(claim.value.name);
  if (!claimant) return fail('name-invalid');
  const slow =
    (player ? null : await guessed(standings, who)) ??
    (await throttled(standings, `submit:${who}`, standings.limits.submit)) ??
    (await throttled(standings, `submit:${digest(hash)}`, standings.limits.submit));
  if (slow) return slow;

  const placed = await place(standings, hash, claimant, claim.value, body.value);
  if (placed instanceof Response) return placed;
  const { board } = claim.value;
  const view = await viewOf(standings.db, board, placed.player).catch((error: unknown) => {
    // The run is stored, so the player hears so even when their rows cannot be read back.
    console.error('standings: reading the board after a submit failed', error);
    return withoutRows(standings, board, placed.player);
  });
  return ok({ kept: placed.kept, view } satisfies SubmitOutcome);
}

async function rename(standings: Standings, request: Request, who: string): Promise<Response> {
  // A rename body past the limit is no rename: `too-large` is for a recording.
  const body = await readBody(request, MAX_RENAME_BYTES);
  if (!body.ok) return fail('malformed');
  const post = parseRename(body.value);
  if (!post.ok) return fail(post.fault);
  const player = await playerOf(standings, post.value.key);
  if (!player) return (await guessed(standings, who)) ?? fail('unknown-player');
  if (player.bannedAt !== null) return fail('banned');
  const name = parseName(post.value.name);
  if (!name) return fail('name-invalid');
  const slow = await throttled(standings, `rename:${who}`, standings.limits.submit);
  if (slow) return slow;
  const renamed = await store.rename(standings.db, player.id, name, nameKey(name));
  if (renamed === 'renamed') return ok({ name });
  // Players are never deleted, so one the update missed was banned after the lookup.
  return fail(renamed === 'name-taken' ? 'name-taken' : 'banned');
}

let warnedNoPepper = false;

/** Answers one request to `STANDINGS_PATH`, as `src/standings/contract.ts` lays the wire out. */
export async function handleStandings(request: Request, standings: Standings): Promise<Response> {
  // Without the pepper every hash would be guessable, so nothing is read or written.
  if (!standings.pepper) {
    if (!warnedNoPepper) console.error('standings: STANDINGS_PEPPER is not set, so every request is refused');
    warnedNoPepper = true;
    return fail('unavailable');
  }
  try {
    const who = callerOf(request, standings.pepper);
    if (request.method === 'GET') return await read(standings, request, who);
    if (request.method !== 'POST') return fail('malformed');
    return request.headers.has(CLAIM_HEADER) ? await submit(standings, request, who) : await rename(standings, request, who);
  } catch (error) {
    console.error('standings: request failed', error);
    return fail('unavailable');
  }
}
