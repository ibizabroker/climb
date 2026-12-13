import { gunzipSync } from 'node:zlib';
import {
  BOARDS,
  chainFits,
  MAX_INFLATED_BYTES,
  MAX_UPLOAD_BYTES,
  UPLOAD_VERSION,
  type Board,
  type Device,
  type LinkedPiece,
  type PieceLink,
  type PlayerKey,
  type RunChain,
  type RunUpload,
  type Score,
  scoreSteps,
} from '../../src/standings/contract.js';
import { parsePlayerKey } from '../../src/standings/identity.js';
import { seedsInClimb } from '../../src/standings/verify.js';
import type { FrameRow } from '../../src/sim/replay-frames.js';

/** What a request can be refused for before the server looks at what it says. */
export type WireFault = 'malformed' | 'too-large';

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly fault: WireFault };

const fault = (code: WireFault): { readonly ok: false; readonly fault: WireFault } => ({ ok: false, fault: code });
const parsed = <T>(value: T): Parsed<T> => ({ ok: true, value });

/** The body's bytes, refused as soon as more than `MAX_UPLOAD_BYTES` have arrived. */
export async function readBody(request: Request): Promise<Parsed<Uint8Array>> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES) return fault('too-large');
  if (!request.body) return fault('malformed');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_UPLOAD_BYTES) {
      await reader.cancel();
      return fault('too-large');
    }
    chunks.push(value);
  }
  return parsed(Buffer.concat(chunks));
}

/** JSON from the bytes, inflated first when they begin with the gzip magic `1f 8b`. */
export function decodeJson(bytes: Uint8Array): Parsed<unknown> {
  let text: Uint8Array = bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      text = gunzipSync(bytes, { maxOutputLength: MAX_INFLATED_BYTES });
    } catch (error) {
      return error instanceof RangeError ? fault('too-large') : fault('malformed');
    }
  }
  try {
    return parsed(JSON.parse(new TextDecoder().decode(text)));
  } catch {
    return fault('malformed');
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isFlag = (value: unknown): boolean => value === 0 || value === 1;

function parseRows(value: unknown): FrameRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows: FrameRow[] = [];
  for (const row of value as unknown[]) {
    if (!Array.isArray(row) || row.length !== 6) return null;
    const [steps, move, ...flags] = row as unknown[];
    if (!isCount(steps) || steps < 1 || (move !== -1 && move !== 0 && move !== 1) || !flags.every(isFlag)) return null;
    rows.push(row as unknown as FrameRow);
  }
  return rows;
}

/**
 * A score the game could have counted: every biome takes a step, a death takes one too, and no run holds more seeds
 * than the climb. A claim of 4 hours or more goes on the board as sent, so these bounds are all that keep its row sane.
 */
function parseScore(value: unknown): Score | null {
  if (!isObject(value) || !Array.isArray(value.splits) || value.splits.length !== 3) return null;
  if (!value.splits.every((steps) => isCount(steps) && steps > 0) || !isCount(value.deaths) || !isCount(value.collectibles)) return null;
  const score: Score = { splits: value.splits as unknown as Score['splits'], deaths: value.deaths, collectibles: value.collectibles };
  return score.deaths <= scoreSteps(score) && score.collectibles <= seedsInClimb() ? score : null;
}

const LINKS: readonly PieceLink[] = ['continue', 'restart', 'gate'];

function parseChain(value: unknown): RunChain | null {
  if (!isObject(value) || !Array.isArray(value.rest)) return null;
  if (value.mode !== 'normal' && value.mode !== 'gamer') return null;
  const first = parseRows(value.first);
  if (!first) return null;
  const rest: LinkedPiece[] = [];
  for (const piece of value.rest as unknown[]) {
    if (!isObject(piece) || !LINKS.includes(piece.link as PieceLink)) return null;
    const frames = parseRows(piece.frames);
    if (!frames) return null;
    rest.push({ link: piece.link as PieceLink, frames });
  }
  return { mode: value.mode, first, rest };
}

/** A whole run as the game sends it, or why it is refused. A chain longer than its claim allows is refused unread. */
export function parseUpload(value: unknown): Parsed<RunUpload> {
  if (!isObject(value) || value.v !== UPLOAD_VERSION || !isCount(value.sim)) return fault('malformed');
  const claimed = parseScore(value.claimed);
  const chain = parseChain(value.chain);
  if (!claimed || !chain || !chainFits(chain, claimed)) return fault('malformed');
  return parsed({ v: UPLOAD_VERSION, sim: value.sim, claimed, chain });
}

export const parseBoard = (value: unknown): Board | null => BOARDS.find((board) => board === value) ?? null;

export function parseDevice(value: unknown): Device | null {
  return value === 'phone' || value === 'desktop' ? value : null;
}

/** A key as the browser makes it. Typed variants are the screens' to fold: the wire takes the canonical form only. */
export function parseKey(value: unknown): PlayerKey | null {
  return typeof value === 'string' && parsePlayerKey(value) === value ? (value as PlayerKey) : null;
}

/** A POST body, with its name left as sent: the handler decides whether a name is needed. */
export type RawPost =
  | { readonly op: 'submit'; readonly key: PlayerKey; readonly name: string; readonly device: Device; readonly upload: RunUpload }
  | { readonly op: 'rename'; readonly key: PlayerKey; readonly name: string };

export function parsePost(value: unknown): Parsed<RawPost> {
  if (!isObject(value) || typeof value.name !== 'string') return fault('malformed');
  const key = parseKey(value.key);
  if (!key) return fault('malformed');
  if (value.op === 'rename') return parsed({ op: 'rename', key, name: value.name });
  const device = parseDevice(value.device);
  if (value.op !== 'submit' || !device) return fault('malformed');
  const upload = parseUpload(value.run);
  return upload.ok ? parsed({ op: 'submit', key, name: value.name, device, upload: upload.value }) : upload;
}
