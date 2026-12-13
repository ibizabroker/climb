import { worldIdOf, type WorldId } from '../level/worlds';
import type { FrameRow } from '../sim/replay-frames';
import type { LinkedPiece, PieceLink, RunChain } from '../standings/contract';

export const RECORDING_STORAGE_KEY = 'climb.recording.v1';

/**
 * The recording of the climb in progress, as it stood when the save was last written. It lasts through a reload, so a
 * climb across gates and sittings stays one chain. `world` and `steps` tie it to the save: a Continue from any other
 * save cannot follow it.
 */
export interface Recording {
  readonly chain: RunChain;
  /** The biome the last piece climbs. */
  readonly world: WorldId;
  /** The biome's clock where the last piece ends: the save's `steps`, or the biome's split when `finished`. */
  readonly steps: number;
  /** Whether the last piece ends on the step that finished its biome, so the next piece is a gate. */
  readonly finished: boolean;
  readonly deaths: number;
  /** Seeds held at the finish of each biome finished so far, summed. */
  readonly collectibles: number;
}

const LINKS: readonly unknown[] = ['continue', 'restart', 'gate'] satisfies PieceLink[];

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isFlag = (value: unknown): boolean => value === 0 || value === 1;

function isRow(value: unknown): value is FrameRow {
  if (!Array.isArray(value) || value.length !== 6) return false;
  const [steps, move, ...flags]: unknown[] = value;
  return isCount(steps) && steps >= 1 && (move === -1 || move === 0 || move === 1) && flags.every(isFlag);
}

const isRows = (value: unknown): value is FrameRow[] => Array.isArray(value) && value.every(isRow);

function isPiece(value: unknown): value is LinkedPiece {
  if (typeof value !== 'object' || value === null) return false;
  const { link, frames } = value as Partial<Record<keyof LinkedPiece, unknown>>;
  return LINKS.includes(link) && isRows(frames);
}

/** The stored recording, or null for anything this version did not write. */
export function parseRecording(raw: string | null): Recording | null {
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
  if (typeof stored !== 'object' || stored === null) return null;
  const { version, chain, world, steps, finished, deaths, collectibles } = stored as Record<string, unknown>;
  if (version !== 1 || typeof chain !== 'object' || chain === null) return null;
  const { mode, first, rest } = chain as Partial<Record<keyof RunChain, unknown>>;
  const worldId = typeof world === 'string' ? worldIdOf(world) : null;
  const valid =
    (mode === 'normal' || mode === 'gamer') &&
    isRows(first) &&
    Array.isArray(rest) &&
    rest.every(isPiece) &&
    worldId !== null &&
    isCount(steps) &&
    typeof finished === 'boolean' &&
    isCount(deaths) &&
    isCount(collectibles);
  return valid ? { chain: { mode, first, rest }, world: worldId, steps, finished, deaths, collectibles } : null;
}

export function loadRecording(): Recording | null {
  try {
    return parseRecording(localStorage.getItem(RECORDING_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Returns whether it landed. A recording that did not land leaves the stored one behind the save, which no Continue then follows. */
export function writeRecording(recording: Recording): boolean {
  try {
    localStorage.setItem(RECORDING_STORAGE_KEY, JSON.stringify({ version: 1, ...recording }));
    return true;
  } catch {
    return false;
  }
}

export function clearRecording(): void {
  try {
    localStorage.removeItem(RECORDING_STORAGE_KEY);
  } catch {
    // A blocked store holds no recording to follow.
  }
}
