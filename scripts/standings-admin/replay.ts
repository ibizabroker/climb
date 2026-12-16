import { chainFits, chainSteps, SIM_VERSION, scoreSteps, type RunChain, type Score } from '../../src/standings/contract.js';
import type { FrameRow } from '../../src/sim/replay-frames.js';
import { verdictOf } from '../../src/standings/verify.js';

/** The rules versions this checkout can replay. A run recorded under another is reported and left alone. */
export const KNOWN_SIM_VERSIONS: readonly number[] = [SIM_VERSION];

/** A climb's chain is a few hundred KB of JSON at most: past this, a recording is a decompression bomb, not a run. */
const MAX_JSON_BYTES = 64 * 1024 * 1024;

/** The bytes of a gzip stream, or null when they are not one or inflate past `limit`. */
export async function gunzip(bytes: Uint8Array, limit = MAX_JSON_BYTES): Promise<Uint8Array | null> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) return null;
      parts.push(value);
    }
  } catch {
    return null;
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

const isRow = (value: unknown): value is FrameRow => {
  if (!Array.isArray(value) || value.length !== 6) return false;
  const [steps, move, ...flags] = value as unknown[];
  return Number.isSafeInteger(steps) && (steps as number) >= 1 && (move === -1 || move === 0 || move === 1) && flags.every((flag) => flag === 0 || flag === 1);
};
const isRows = (value: unknown): value is FrameRow[] => Array.isArray(value) && value.every(isRow);

/** The chain the browser uploaded, or null when it is not shaped like one. */
export function parseChain(value: unknown): RunChain | null {
  if (typeof value !== 'object' || value === null) return null;
  const { mode, first, rest } = value as Record<string, unknown>;
  if ((mode !== 'normal' && mode !== 'gamer') || !isRows(first) || !Array.isArray(rest)) return null;
  const pieces = rest.every((piece) => {
    const { link, frames } = (piece ?? {}) as Record<string, unknown>;
    return (link === 'continue' || link === 'restart' || link === 'gate') && isRows(frames);
  });
  return pieces ? (value as RunChain) : null;
}

export type Judgement = { readonly ok: true } | { readonly ok: false; readonly reason: string };

const stepsText = (score: Score): string => `${score.splits.join('+')} steps, ${score.deaths} deaths, ${score.collectibles} seeds`;

/** Replays the chain under the game's rules. It passes only if the replay finishes with exactly the claimed splits, deaths and collectibles. */
export function judgeChain(chain: RunChain, claimed: Score, board: string): Judgement {
  if (chain.mode !== board) return { ok: false, reason: `the recording is a ${chain.mode} run on the ${board} board` };
  if (!chainFits(chain, claimed)) return { ok: false, reason: `the recording holds ${chainSteps(chain)} steps, more than the ${scoreSteps(claimed) + claimed.deaths} the claim allows` };
  const verdict = verdictOf(chain, claimed);
  if (!verdict.ok) return { ok: false, reason: `the replay rejects it (${verdict.reason})` };
  const same = verdict.score.splits.every((split, at) => split === claimed.splits[at]) && verdict.score.deaths === claimed.deaths && verdict.score.collectibles === claimed.collectibles;
  return same ? { ok: true } : { ok: false, reason: `the replay reaches ${stepsText(verdict.score)}, not the claimed ${stepsText(claimed)}` };
}

/** `judgeChain` on a stored recording: the gzipped chain JSON as the browser sent it. */
export async function judgeRecording(recording: Uint8Array, claimed: Score, board: string): Promise<Judgement> {
  const json = await gunzip(recording);
  if (!json) return { ok: false, reason: 'the recording is not a gzip stream, or inflates past its limit' };
  let chain: RunChain | null = null;
  try {
    chain = parseChain(JSON.parse(new TextDecoder().decode(json)));
  } catch {
    // not JSON
  }
  return chain ? judgeChain(chain, claimed, board) : { ok: false, reason: 'the recording is not a run chain' };
}
