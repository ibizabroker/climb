// @vitest-environment happy-dom
import { beforeEach, expect, it } from 'vitest';
import { UPLOAD_VERSION, type Board, type PlayerKey, type PlayerName, type RunUpload } from '../standings/contract';
import {
  afterSubmit,
  EMPTY_RECORD,
  loadRecord,
  parseRecord,
  queueRun,
  saveRecord,
  STANDINGS_STORAGE_KEY,
  updateRecord,
  type QueuedRun,
} from './standings';

const KEY = 'UMBO-7QK2-M9XF' as PlayerKey;
const NAME = 'Mossy' as PlayerName;
const upload = (board: Board, total: number): RunUpload => ({
  v: UPLOAD_VERSION,
  sim: 1,
  claimed: { splits: [total, 0, 0], deaths: 0, collectibles: 0 },
  chain: { mode: board, first: [], rest: [] },
});
const queued = (board: Board, total: number): QueuedRun => ({
  key: KEY,
  name: NAME,
  device: 'desktop',
  run: upload(board, total),
});

beforeEach(() => localStorage.clear());

it('starts empty and survives a round trip', () => {
  expect(loadRecord()).toEqual(EMPTY_RECORD);
  const record = {
    player: { key: KEY, name: NAME, known: true },
    queue: [queued('gamer', 500)],
    pending: upload('normal', 700),
    told: ['normal' as const],
  };
  expect(saveRecord(record)).toBe(true);
  expect(loadRecord()).toEqual(record);
});

it.each([['not json'], ['{"player":{"key":"nope","name":"Mossy"}}'], ['null'], ['[]']])('reads %s as no player', (raw) => {
  expect(parseRecord(raw).player).toBeNull();
});

it('drops a queued run it cannot read and keeps the others', () => {
  const raw = JSON.stringify({
    player: null,
    queue: [{ key: 'bad' }, queued('normal', 9), 4],
    told: ['normal', 'nowhere'],
  });
  expect(parseRecord(raw)).toEqual({
    player: null,
    queue: [queued('normal', 9)],
    pending: null,
    told: ['normal'],
  });
});

it('reads a kept run only when it is a whole upload of this version', () => {
  const read = (pending: unknown) => parseRecord(JSON.stringify({ pending })).pending;
  expect(read(upload('gamer', 5))).toEqual(upload('gamer', 5));
  expect(read({ ...upload('gamer', 5), v: 99 })).toBeNull();
  expect(read({ v: UPLOAD_VERSION })).toBeNull();
  expect(read('x')).toBeNull();
});

it('keeps one queued run for each board, the faster one', () => {
  const slow = queued('normal', 900);
  const fast = queued('normal', 800);
  expect(queueRun([slow], fast)).toEqual([fast]);
  expect(queueRun([fast], slow)).toEqual([fast]);
  expect(queueRun([fast], queued('gamer', 1))).toHaveLength(2);
});

it('settles a submit: sent makes the key known, waiting queues it unknown, a refused name forgets it and keeps the run', () => {
  const entry = queued('normal', 700);
  const asked = { ...EMPTY_RECORD, player: { key: KEY, name: NAME, known: false }, queue: [entry] };
  expect(afterSubmit(asked, entry, 'sent')).toEqual({ ...EMPTY_RECORD, player: { key: KEY, name: NAME, known: true } });
  expect(afterSubmit(EMPTY_RECORD, entry, 'waiting')).toEqual({ ...EMPTY_RECORD, player: { key: KEY, name: NAME, known: false }, queue: [entry] });
  expect(afterSubmit(asked, entry, 'name-refused')).toEqual({ ...EMPTY_RECORD, pending: entry.run });
  expect(afterSubmit(asked, entry, 'refused')).toEqual({ ...asked, queue: [] });
});

it('settles only the answered run, and never drops another', () => {
  const player = { key: KEY, name: NAME, known: true };
  const normal = queued('normal', 700);
  const gamer = queued('gamer', 500);
  const kept = upload('normal', 650);
  expect(afterSubmit({ ...EMPTY_RECORD, player, queue: [gamer], pending: kept }, gamer, 'sent')).toEqual({ ...EMPTY_RECORD, player, pending: kept });
  expect(afterSubmit({ ...EMPTY_RECORD, player, queue: [queued('gamer', 400)] }, gamer, 'sent').queue).toEqual([queued('gamer', 400)]);
  const asked = { ...EMPTY_RECORD, player: { ...player, known: false }, queue: [gamer, normal] };
  const twice = afterSubmit(afterSubmit(asked, gamer, 'name-refused'), normal, 'name-refused');
  expect([twice.pending, ...twice.queue.map((entry) => entry.run)]).toEqual(expect.arrayContaining([gamer.run, normal.run]));
});

it('reads a stored player as known only when it says so', () => {
  expect(parseRecord(JSON.stringify({ player: { key: KEY, name: NAME } })).player).toEqual({ key: KEY, name: NAME, known: false });
});

it('keeps the key and the queued runs of a stored name that the rules now refuse', () => {
  const old = 'ab!' as PlayerName;
  const record = parseRecord(JSON.stringify({ player: { key: KEY, name: old, known: true }, queue: [{ ...queued('normal', 9), name: old }] }));
  expect(record.player).toEqual({ key: KEY, name: old, known: true });
  expect(record.queue).toEqual([{ ...queued('normal', 9), name: old }]);
  expect(parseRecord(JSON.stringify({ player: { key: KEY, name: 7 } })).player).toEqual({ key: KEY, name: null, known: false });
  expect(parseRecord(JSON.stringify({ player: { key: KEY, name: '   ' } })).player).toEqual({ key: KEY, name: null, known: false });
});

it('updates the stored record in one step', () => {
  updateRecord((record) => ({ ...record, told: ['gamer'] }));
  expect(JSON.parse(localStorage.getItem(STANDINGS_STORAGE_KEY) ?? '').told).toEqual(['gamer']);
});

it('reports a failed write as false and a blocked read as empty', () => {
  const broken = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('full');
    },
  };
  const real = Object.getOwnPropertyDescriptor(window, 'localStorage');
  Object.defineProperty(window, 'localStorage', {
    value: broken,
    configurable: true,
  });
  try {
    expect(saveRecord(EMPTY_RECORD)).toBe(false);
    expect(loadRecord()).toEqual(EMPTY_RECORD);
  } finally {
    if (real) Object.defineProperty(window, 'localStorage', real);
  }
});
