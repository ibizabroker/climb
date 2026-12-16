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
import { NAME_MAX_TYPED, parsePlayerKey } from '../standings/identity';

export const STANDINGS_STORAGE_KEY = 'climb.standings.v1';

/** The browser's own player: the secret that owns the name, and the name. The key is also the "keep my name" code. */
export interface Player {
  readonly key: PlayerKey;
  /** Null when the stored name was lost: the dialog asks for one, under the same key. */
  readonly name: PlayerName | null;
  /**
   * Whether the server knows the key: a submit under it went through, or a code restored it. Until then the name is
   * only asked for, so the board is read without the key and a refused name sends the player back to the dialog.
   */
  readonly known: boolean;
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

/**
 * A stored name is read as it was kept, not checked against today's rules: a name the board once took stays the
 * player's, and the key beside it is their keep-my-name code. The server's copy wins either way, since it ignores the
 * name sent with a key it knows and refuses a bad one for a key it does not, which sends the player to the dialog.
 */
const storedName = (value: unknown): PlayerName | null =>
  typeof value === 'string' && value.length <= NAME_MAX_TYPED && value.trim() !== '' ? (value.trim() as PlayerName) : null;

const isBoard = (value: unknown): value is Board => BOARDS.includes(value as Board);

function parseUpload(value: unknown): RunUpload | null {
  const upload = value as Partial<RunUpload> | null;
  return typeof upload === 'object' && upload !== null && upload.v === UPLOAD_VERSION && isBoard(upload.chain?.mode) ? (upload as RunUpload) : null;
}

function parseQueued(value: unknown): QueuedRun[] {
  if (typeof value !== 'object' || value === null) return [];
  const { key, name, device, run } = value as Record<string, unknown>;
  const parsedKey = typeof key === 'string' ? parsePlayerKey(key) : null;
  const upload = parseUpload(run);
  if (!parsedKey || (device !== 'phone' && device !== 'desktop') || !upload) return [];
  return [{ key: parsedKey, name: storedName(name) ?? ('' as PlayerName), device, run: upload }];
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
  const fields = typeof player === 'object' && player !== null ? (player as Record<string, unknown>) : {};
  const key = parsePlayerKey(String(fields['key']));
  return {
    player: key ? { key, name: storedName(fields['name']), known: fields['known'] === true } : null,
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

/** How the server answered a submit, as the record cares: the name it refused is the one case the player must act on. */
export type SubmitResult = 'sent' | 'waiting' | 'name-refused' | 'refused';

/** Whether two queued runs are the same submit: one key, one board, one score. */
export const sameRun = (a: QueuedRun, b: QueuedRun): boolean =>
  a.key === b.key && a.run.chain.mode === b.run.chain.mode && compareScores(a.run.claimed, b.run.claimed) === 0;

/**
 * The record after a submit of `entry`, which waits in the queue until answered. Only that entry settles: a sent run
 * makes its key known, a run that waits stays queued, and any other refusal drops it, since the server will never take
 * it. A refused name forgets the key and makes the run the kept one, so the dialog offers it again. When another run is
 * already kept, it stays queued and is offered once that one is decided.
 */
export function afterSubmit(record: StandingsRecord, entry: QueuedRun, result: SubmitResult): StandingsRecord {
  const queue = record.queue.filter((queued) => !sameRun(queued, entry));
  const mine = record.player?.key === entry.key;
  switch (result) {
    case 'sent':
      return { ...record, queue, player: mine && record.player ? { ...record.player, known: true } : (record.player ?? { key: entry.key, name: entry.name, known: true }) };
    case 'waiting':
      return { ...record, queue: queueRun(record.queue, entry), player: record.player ?? { key: entry.key, name: entry.name, known: false } };
    case 'name-refused': {
      const player = mine ? null : record.player;
      return record.pending ? { ...record, player } : { ...record, queue, pending: entry.run, player };
    }
    case 'refused':
      return { ...record, queue };
  }
}
