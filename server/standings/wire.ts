import {
  BOARDS,
  CLAIM_VERSION,
  MAX_CLAIM_CHARS,
  type Board,
  type BiomeSplits,
  type Claim,
  type Device,
  type PlayerKey,
  type PlayerName,
  type RenameRequest,
} from '../../src/standings/contract.js';
import { parsePlayerKey } from '../../src/standings/identity.js';

/** What a request can be refused for before the server looks at what it says. */
export type WireFault = 'malformed' | 'too-large';

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly fault: WireFault };

const fault = (code: WireFault): { readonly ok: false; readonly fault: WireFault } => ({ ok: false, fault: code });
const parsed = <T>(value: T): Parsed<T> => ({ ok: true, value });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The body's bytes, refused as soon as more than `limit` have arrived, whatever the request says it holds. */
export async function readBody(request: Request, limit: number): Promise<Parsed<Uint8Array>> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) return fault('too-large');
  if (!request.body) return fault('malformed');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return fault('too-large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return parsed(bytes);
}

/** Whether the recording starts with the gzip bytes. Nothing after them is read. */
export const looksGzipped = (bytes: Uint8Array): boolean => bytes[0] === 0x1f && bytes[1] === 0x8b;

export const parseBoard = (value: unknown): Board | null => BOARDS.find((board) => board === value) ?? null;

/** A key as the browser makes it. Typed variants are the screens' to fold: the wire takes the canonical form only. */
export function parseKey(value: unknown): PlayerKey | null {
  return typeof value === 'string' && parsePlayerKey(value) === value ? (value as PlayerKey) : null;
}

/** The key in `Authorization: Bearer <key>`. */
export function bearerKey(header: string | null): PlayerKey | null {
  return header?.startsWith('Bearer ') ? parseKey(header.slice('Bearer '.length)) : null;
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isDevice = (value: unknown): value is Device => value === 'phone' || value === 'desktop';

/**
 * The claim in the `Umbo-Claim` header: printable ASCII only, at most `MAX_CLAIM_CHARS`, JSON of the shape `Claim`
 * lays out. Whether its numbers are believable is `isPlausible`'s to say, and its name is parsed only for a new player.
 */
export function parseClaim(header: string | null): Parsed<Claim> {
  if (header === null || header.length > MAX_CLAIM_CHARS || !/^[\x20-\x7e]*$/.test(header)) return fault('malformed');
  let value: unknown;
  try {
    value = JSON.parse(header);
  } catch {
    return fault('malformed');
  }
  if (!isObject(value) || value.v !== CLAIM_VERSION) return fault('malformed');
  const { splits, board, deaths, collectibles, device, sim, name } = value;
  const known = parseBoard(board);
  if (!known || !Array.isArray(splits) || splits.length !== 3 || !splits.every(isCount)) return fault('malformed');
  if (!isCount(deaths) || !isCount(collectibles) || !isCount(sim) || !isDevice(device) || typeof name !== 'string') return fault('malformed');
  return parsed({ v: CLAIM_VERSION, board: known, splits: splits as unknown as BiomeSplits, deaths, collectibles, device, sim, name: name as PlayerName });
}

/** The most a rename's JSON takes, far above the longest key and name. */
export const MAX_RENAME_BYTES = 1024;

export function parseRename(bytes: Uint8Array): Parsed<{ readonly key: PlayerKey; readonly name: string }> {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fault('malformed');
  }
  const key = isObject(value) ? parseKey(value.key) : null;
  return isObject(value) && value.op === ('rename' satisfies RenameRequest['op']) && key && typeof value.name === 'string' ? parsed({ key, name: value.name }) : fault('malformed');
}
