import {
  BOARDS,
  compareScores,
  UPLOAD_VERSION,
  type Board,
  type PlayerKey,
  type PlayerName,
  type RunUpload,
  type SubmitRequest,
} from '../standings/contract';
import { parseName, parsePlayerKey } from '../standings/identity';

export const STANDINGS_STORAGE_KEY = 'climb.standings.v1';

/** The browser's own player: the secret that owns the name, and the name. The key is also the "keep my name" code. */
export interface Player {
  readonly key: PlayerKey;
  readonly name: PlayerName;
}

/** A whole run that could not be sent yet, with what it needs to go. */
export type QueuedRun = Omit<SubmitRequest, 'op'>;

export interface StandingsRecord {
  readonly player: Player | null;
  /** At most one run for each board: the best of those that waited. */
  readonly queue: readonly QueuedRun[];
  /**
   * The whole run the player reached the crown with and has not yet decided about: kept at the crown so a closed tab
   * loses nothing. It leaves for the queue when it is sent or queued, and for good when the player declines it.
   */
  readonly pending: RunUpload | null;
  /** Boards whose rejected run the player has been told about. */
  readonly told: readonly Board[];
}

export const EMPTY_RECORD: StandingsRecord = {
  player: null,
  queue: [],
  pending: null,
  told: [],
};

const isBoard = (value: unknown): value is Board => BOARDS.includes(value as Board);

function parseUpload(value: unknown): RunUpload | null {
  const upload = value as Partial<RunUpload> | null;
  return typeof upload === 'object' && upload !== null && upload.v === UPLOAD_VERSION && isBoard(upload.chain?.mode) ? (upload as RunUpload) : null;
}

function parseQueued(value: unknown): QueuedRun[] {
  if (typeof value !== 'object' || value === null) return [];
  const { key, name, device, run } = value as Record<string, unknown>;
  const parsedKey = typeof key === 'string' ? parsePlayerKey(key) : null;
  const parsedName = typeof name === 'string' ? parseName(name) : null;
  const upload = parseUpload(run);
  if (!parsedKey || !parsedName || (device !== 'phone' && device !== 'desktop') || !upload) return [];
  return [{ key: parsedKey, name: parsedName, device, run: upload }];
}

export function parseRecord(raw: string | null): StandingsRecord {
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? 'null');
  } catch {
    return EMPTY_RECORD;
  }
  if (typeof stored !== 'object' || stored === null) return EMPTY_RECORD;
  const { player, queue, pending, told } = stored as Record<string, unknown>;
  const key = typeof player === 'object' && player !== null ? parsePlayerKey(String((player as Record<string, unknown>)['key'])) : null;
  const name = typeof player === 'object' && player !== null ? parseName(String((player as Record<string, unknown>)['name'])) : null;
  return {
    player: key && name ? { key, name } : null,
    queue: Array.isArray(queue) ? queue.flatMap(parseQueued) : [],
    pending: parseUpload(pending),
    told: Array.isArray(told) ? told.filter(isBoard) : [],
  };
}

export function loadRecord(): StandingsRecord {
  try {
    return parseRecord(localStorage.getItem(STANDINGS_STORAGE_KEY));
  } catch {
    return EMPTY_RECORD;
  }
}

/** Writes the record. Returns whether it landed: a full storage drops a queued run, never the screen. */
export function saveRecord(record: StandingsRecord): boolean {
  try {
    localStorage.setItem(STANDINGS_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/** Changes the stored record in one read and one write. */
export function updateRecord(change: (record: StandingsRecord) => StandingsRecord): StandingsRecord {
  const next = change(loadRecord());
  saveRecord(next);
  return next;
}

/** Adds a run to the queue in place of a slower one for the same board. */
export function queueRun(queue: readonly QueuedRun[], run: QueuedRun): QueuedRun[] {
  const board = run.run.chain.mode;
  const same = queue.find((queued) => queued.run.chain.mode === board);
  const rest = queue.filter((queued) => queued !== same);
  return !same || compareScores(run.run.claimed, same.run.claimed) < 0 ? [...rest, run] : [...queue];
}

export const withoutBoard = (queue: readonly QueuedRun[], board: Board): QueuedRun[] =>
  queue.filter((queued) => queued.run.chain.mode !== board);
