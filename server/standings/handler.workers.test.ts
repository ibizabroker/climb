import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLAIM_HEADER, MAX_CLAIM_CHARS, MAX_RECORDING_BYTES, SIM_VERSION, type Board, type PlayerKey, type Score, type StandingsView, type SubmitOutcome, type WireReply } from '../../src/standings/contract.js';
import { claimHeader, createFetchClient } from '../../src/standings/client.js';
import type { D1Database } from '@cloudflare/workers-types';
import { viewOf } from './board.js';
import { BIOME_FLOORS, SEEDS_IN_CLIMB } from './claim.js';
import { handleStandings, type Standings } from './handler.js';
import { DEFAULT_LIMITS, type Limits } from './limits.js';
import * as store from './store.js';
import { emptyDatabase, tapped } from './workers-support.js';

const ANN = 'UMBO-7QK2-M9XF' as PlayerKey;
const BEA = 'UMBO-AAAA-BBBB' as PlayerKey;
const CAL = 'UMBO-CCCC-DDDD' as PlayerKey;
const PEPPER = 'test-pepper';
const ENDPOINT = 'http://umbo.test/api/standings';
const GZIP = new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3]);

let db: D1Database;
let clock: number;
let limits: Limits;
let server: Standings;

beforeEach(async () => {
  db = await emptyDatabase();
  clock = 1_700_000_000_000;
  limits = DEFAULT_LIMITS;
  server = makeServer();
});

function makeServer(database: Pick<D1Database, 'prepare' | 'batch'> = db): Standings {
  return { db: database, pepper: PEPPER, limits, now: () => clock, visitorView: (board) => viewOf(database, board, null) };
}

/** A score whose Biome 1 takes `extra` steps over its floor, so a larger `extra` is a slower run. */
const scoreOf = (extra = 0, deaths = 0, collectibles = 0): Score => ({ splits: [BIOME_FLOORS[0] + extra, BIOME_FLOORS[1], BIOME_FLOORS[2]], deaths, collectibles });

interface Sent {
  readonly key?: PlayerKey | string;
  readonly name?: string;
  readonly board?: Board;
  readonly score?: Score;
  readonly sim?: number;
  readonly body?: BodyInit;
  readonly ip?: string;
  readonly claim?: string | null;
  readonly authorization?: string | null;
}

/** The header as the real client writes it, so a change to either side of the wire fails here. */
const headerOf = (name: string, board: Board, score: Score, sim: number): string =>
  claimHeader({ key: ANN, name: name as never, device: 'desktop', run: { v: 1, sim, claimed: score, chain: { mode: board, first: [], rest: [] } } });

function submitRequest(sent: Sent): Request {
  const key = sent.key ?? ANN;
  const claim = sent.claim === undefined ? headerOf(sent.name ?? 'Ann', sent.board ?? 'normal', sent.score ?? scoreOf(), sent.sim ?? SIM_VERSION) : sent.claim;
  const authorization = sent.authorization === undefined ? `Bearer ${key}` : sent.authorization;
  const headers = new Headers({ 'cf-connecting-ip': sent.ip ?? '1.1.1.1', 'content-type': 'application/octet-stream' });
  if (claim !== null) headers.set(CLAIM_HEADER, claim);
  if (authorization !== null) headers.set('authorization', authorization);
  return new Request(ENDPOINT, { method: 'POST', headers, body: sent.body ?? GZIP });
}

const send = (request: Request, standings: Standings = server) => handleStandings(request, standings);
const submit = (sent: Sent = {}, standings?: Standings) => send(submitRequest(sent), standings);
const get = (query: Record<string, string>, key?: string, ip = '1.1.1.1') =>
  send(new Request(`${ENDPOINT}?${new URLSearchParams(query)}`, { headers: { ...(key ? { 'x-umbo-key': key } : {}), 'cf-connecting-ip': ip } }));
const view = (board: Board = 'normal', key?: string) => get({ op: 'view', board }, key);
const rename = (body: unknown, ip = '1.1.1.1') =>
  send(new Request(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

const value = async <T>(response: Response): Promise<T> => {
  const reply = (await response.json()) as WireReply<T, string>;
  if (!reply.ok) throw new Error(`expected ok, got ${reply.error.code}`);
  return reply.value;
};
const code = async (response: Response): Promise<string> => {
  const reply = (await response.json()) as WireReply<unknown, string>;
  return reply.ok ? 'ok' : reply.error.code;
};
const count = async (table: string): Promise<number> => Number(await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first('n'));

describe('view and page', () => {
  it('answers an empty board to a caller with no key', async () => {
    expect(await value<StandingsView>(await view())).toEqual({ board: 'normal', count: 0, top: [], you: null });
  });

  it('refuses a board, an op, a key and an offset that make no sense', async () => {
    expect(await code(await get({ op: 'view', board: 'easy' }))).toBe('malformed');
    expect(await code(await get({ op: 'drop', board: 'normal' }))).toBe('malformed');
    expect(await code(await get({ op: 'view', board: 'normal' }, 'not-a-key'))).toBe('malformed');
    expect(await code(await get({ op: 'page', board: 'normal', from: '-1' }))).toBe('malformed');
    expect(await code(await get({ op: 'page', board: 'normal', from: 'x' }))).toBe('malformed');
    expect(await code(await send(new Request(ENDPOINT, { method: 'DELETE' })))).toBe('malformed');
  });

  it('answers a key that owns no name with no player, and stops a caller who keeps guessing', async () => {
    expect((await value<StandingsView>(await view('gamer', ANN))).you).toBeNull();
    for (let i = 1; i < DEFAULT_LIMITS.guess.max; i++) await view('normal', `UMBO-${1000 + i}-AAAA`);
    const stopped = await view('normal', BEA);
    expect(stopped.status).toBe(429);
    const body = (await stopped.json()) as WireReply<never, string>;
    expect(body).toMatchObject({ ok: false, error: { code: 'rate-limited', retryAfterS: expect.any(Number) } });
    expect(await code(await view('normal'))).toBe('ok');
  });

  it('serves a known key behind an address that is out of guesses', async () => {
    await submit({ key: ANN, name: 'Ann', ip: '5.5.5.5' });
    for (let i = 0; i < DEFAULT_LIMITS.guess.max; i++) await get({ op: 'view', board: 'normal' }, `UMBO-${1000 + i}-AAAA`);
    expect(await code(await get({ op: 'view', board: 'normal' }, BEA))).toBe('rate-limited');
    expect((await value<StandingsView>(await get({ op: 'view', board: 'normal' }, ANN))).you?.name).toBe('Ann');
    expect(await code(await rename({ op: 'rename', key: ANN, name: 'Annie' }))).toBe('ok');
  });

  it('counts a key that owns a name as no guess', async () => {
    await submit();
    for (let i = 0; i < DEFAULT_LIMITS.guess.max + 5; i++) expect(await code(await view('normal', ANN))).toBe('ok');
  });

  it('pages the board in batches of 50 with each row at its own rank', async () => {
    for (let i = 0; i < 52; i++) {
      const key = `UMBO-${String(1000 + i)}-AAAA`;
      expect(await code(await submit({ key, name: `Climber ${i}`, score: scoreOf(i), ip: `9.9.9.${i}` }))).toBe('ok');
    }
    const page = await value<{ count: number; from: number; rows: { rank: number; name: string }[] }>(await get({ op: 'page', board: 'normal', from: '50' }));
    expect(page).toMatchObject({ count: 52, from: 50 });
    expect(page.rows.map((row) => [row.rank, row.name])).toEqual([[51, 'Climber 50'], [52, 'Climber 51']]);
  });
});

describe('submit', () => {
  it('puts a run on the board at once with its exact rank, and stores the recording unread', async () => {
    const recording = new Uint8Array([0x1f, 0x8b, 9, 9, 9]);
    const first = await value<SubmitOutcome>(await submit({ key: ANN, name: 'Ann', score: scoreOf(30), body: recording }));
    expect(first.kept).toBe(true);
    expect(first.view.you?.around).toMatchObject([{ rank: 1, name: 'Ann', mine: true }]);
    await submit({ key: BEA, name: 'Bea', score: scoreOf(10), ip: '2.2.2.2' });
    await submit({ key: CAL, name: 'Cal', score: scoreOf(20), ip: '3.3.3.3' });
    const mine = await value<StandingsView>(await view('normal', ANN));
    expect(mine.count).toBe(3);
    expect(mine.top.map((row) => [row.rank, row.name])).toEqual([[1, 'Bea'], [2, 'Cal'], [3, 'Ann']]);
    expect(mine.you?.around.map((row) => [row.rank, row.name])).toEqual([[1, 'Bea'], [2, 'Cal'], [3, 'Ann']]);
    const stored = await db.prepare('SELECT recording FROM recordings r JOIN players p ON p.id = r.player_id WHERE p.name = ?').bind('Ann').first<{ recording: ArrayBuffer }>();
    expect([...new Uint8Array(stored!.recording)]).toEqual([...recording]);
    expect(await count('best')).toBe(3);
  });

  it('keeps one board for each mode', async () => {
    await submit({ board: 'gamer' });
    expect((await value<StandingsView>(await view('gamer'))).count).toBe(1);
    expect((await value<StandingsView>(await view('normal'))).count).toBe(0);
  });

  it('keeps the best only: a slower run changes nothing and a faster one replaces the run and its recording', async () => {
    await submit({ score: scoreOf(50, 1), body: new Uint8Array([0x1f, 0x8b, 1]) });
    for (const slower of [scoreOf(51), scoreOf(50, 2), scoreOf(50, 1), scoreOf(50, 1, 0)]) {
      const reply = await value<SubmitOutcome>(await submit({ score: slower, body: new Uint8Array([0x1f, 0x8b, 2]) }));
      expect(reply.kept).toBe(false);
      expect(reply.view.you?.around).toMatchObject([{ rank: 1, score: { deaths: 1 } }]);
    }
    expect([...new Uint8Array((await db.prepare('SELECT recording FROM recordings').first<{ recording: ArrayBuffer }>())!.recording)]).toEqual([0x1f, 0x8b, 1]);
    const better = await value<SubmitOutcome>(await submit({ score: scoreOf(40), body: new Uint8Array([0x1f, 0x8b, 3]) }));
    expect(better.kept).toBe(true);
    expect(await count('best')).toBe(1);
    expect([...new Uint8Array((await db.prepare('SELECT recording FROM recordings').first<{ recording: ArrayBuffer }>())!.recording)]).toEqual([0x1f, 0x8b, 3]);
  });

  it('claims the name with the first key, and ignores the name sent with a key that already owns one', async () => {
    await submit({ name: 'Ann' });
    const reply = await value<SubmitOutcome>(await submit({ name: 'Somebody Else', score: scoreOf() }));
    expect(reply.view.you?.name).toBe('Ann');
    expect(await count('players')).toBe(1);
  });

  it('writes a name with marks and non-ASCII letters through the escaped header', async () => {
    const reply = await value<SubmitOutcome>(await submit({ name: 'Zoë 世界' }));
    expect(reply.view.you?.name).toBe('Zoë 世界');
  });

  it.each([['ab'], ['a'.repeat(17)], ['bad!name'], ['  '], ['___'], ['\u0301abc']])('refuses the name %j as invalid and makes no player', async (name) => {
    expect(await code(await submit({ name }))).toBe('name-invalid');
    expect(await count('players')).toBe(0);
    expect(await count('best')).toBe(0);
    expect(await count('hits')).toBe(0);
  });

  it('refuses a name another player has, ignoring case and width', async () => {
    await submit({ key: ANN, name: 'Umbo Fan' });
    expect(await code(await submit({ key: BEA, name: 'UMBO FAN', ip: '2.2.2.2' }))).toBe('name-taken');
    expect(await code(await submit({ key: BEA, name: 'ＵＭＢＯ　ＦＡＮ', ip: '2.2.2.2' }))).toBe('name-taken');
    expect(await count('best')).toBe(1);
    expect(await code(await submit({ key: BEA, name: 'Umbo Fan 2', ip: '2.2.2.2' }))).toBe('ok');
  });

  it('refuses a name that differs from a taken one only by spaces, - or _', async () => {
    await submit({ key: ANN, name: 'Mossy Rock' });
    for (const name of ['MossyRock', 'mossy_rock', 'Mossy-Rock', 'mossy  rock']) expect(await code(await submit({ key: BEA, name, ip: '2.2.2.2' }))).toBe('name-taken');
  });

  it('takes two submits from one new key at once as one player', async () => {
    const replies = await Promise.all([submit({ score: scoreOf(20) }), submit({ score: scoreOf(10) })]);
    expect(await Promise.all(replies.map(code))).toEqual(['ok', 'ok']);
    expect(await count('players')).toBe(1);
    expect((await value<StandingsView>(await view('normal', ANN))).you?.around).toMatchObject([{ rank: 1, score: { splits: [BIOME_FLOORS[0] + 10, BIOME_FLOORS[1], BIOME_FLOORS[2]] } }]);
  });

  it.each([
    ['faster than the run that claimed the key', 5, true],
    ['slower than the run that claimed the key', 50, false],
  ])('settles a new key another submit claimed in between, with a run %s', async (_label, extra, kept) => {
    const hash = store.hashKey(PEPPER, ANN);
    let raced = false;
    const { db: racing } = tapped(db, async (sql) => {
      if (raced || !sql.some((statement) => statement.startsWith('INSERT INTO players'))) return;
      raced = true;
      const first = await store.addPlayerWithRun(db, { keyHash: hash, name: 'Ann' as never, nameKey: 'ann' }, { board: 'normal', score: scoreOf(20), device: 'desktop', sim: SIM_VERSION, recording: GZIP, now: clock });
      expect(first).toBe('kept');
    });
    const reply = await value<SubmitOutcome>(await submit({ score: scoreOf(extra) }, makeServer(racing)));
    expect(raced).toBe(true);
    expect(reply.kept).toBe(kept);
    expect(await count('players')).toBe(1);
    expect(reply.view.you?.around).toMatchObject([{ rank: 1, name: 'Ann' }]);
  });

  it('answers a stored run as kept when its rows cannot be read back, with the visitor view and the name', async () => {
    let stored = false;
    const { db: failing } = tapped(db, async (sql) => {
      if (stored && sql.some((statement) => statement.includes('ORDER BY score_key'))) throw new Error('d1 down');
      stored ||= sql.some((statement) => statement.startsWith('INSERT INTO best'));
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reply = await value<SubmitOutcome>(await submit({}, { ...makeServer(failing), visitorView: (board) => viewOf(db, board, null) }));
    quiet.mockRestore();
    expect(reply).toMatchObject({ kept: true, view: { count: 1, top: [{ name: 'Ann' }], you: { name: 'Ann', around: [] } } });
  });

  it('stays under the rows the plan budgets for a first run and a slower one', async () => {
    const { db: counted, costOf } = tapped(db);
    const first = await costOf(() => submit({}, makeServer(counted)));
    const slower = await costOf(async () => submit({ score: scoreOf(1) }, makeServer(counted)));
    expect(first.written).toBeLessThanOrEqual(16);
    expect(first.read).toBeLessThanOrEqual(30);
    expect(slower.written).toBeLessThanOrEqual(2);
  });
});

describe('refusals', () => {
  it('refuses a banned player at once, keeps their name in view and lets them take no other name', async () => {
    await submit({ name: 'Ann' });
    const player = (await store.playerByKeyHash(db, store.hashKey(PEPPER, ANN)))!;
    await store.ban(db, player.id, clock);

    const refused = await submit({ score: scoreOf() });
    expect(refused.status).toBe(403);
    expect(await code(refused)).toBe('banned');
    expect(await code(await submit({ name: 'Brand New' }))).toBe('banned');
    expect(await count('best')).toBe(0);

    const seen = await value<StandingsView>(await view('normal', ANN));
    expect(seen.you).toEqual({ name: 'Ann', around: [] });
    expect(await code(await rename({ op: 'rename', key: ANN, name: 'Brand New' }))).toBe('banned');
    expect(await code(await submit({ key: ANN, name: 'Ann Again' }))).toBe('banned');
  });

  it('frees a banned name for another player', async () => {
    await submit({ name: 'Ann' });
    await store.ban(db, (await store.playerByKeyHash(db, store.hashKey(PEPPER, ANN)))!.id, clock);
    expect(await code(await submit({ key: BEA, name: 'Ann', ip: '2.2.2.2' }))).toBe('ok');
  });

  it('stops a caller past the hourly submit limit, for a key and for an address, until the next hour', async () => {
    limits = { ...DEFAULT_LIMITS, submit: { windowS: 3600, max: 2 } };
    server = makeServer();
    expect(await code(await submit({ score: scoreOf(30) }))).toBe('ok');
    expect(await code(await submit({ score: scoreOf(20) }))).toBe('ok');
    const stopped = await submit({ score: scoreOf(10) });
    expect(stopped.status).toBe(429);
    expect(Number(stopped.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await stopped.json()).toMatchObject({ ok: false, error: { code: 'rate-limited', retryAfterS: expect.any(Number) } });
    expect((await value<SubmitOutcome>(await submit({ key: BEA, name: 'Bea', ip: '2.2.2.2' }))).kept).toBe(true);
    expect(await code(await submit({ key: ANN, ip: '8.8.8.8', score: scoreOf(10) }))).toBe('rate-limited');
    expect(await code(await submit({ key: BEA, ip: '1.1.1.1', score: scoreOf(5) }))).toBe('rate-limited');
    clock += 3_600_000;
    expect(await code(await submit({ score: scoreOf(10) }))).toBe('ok');
  });

  it('counts the callers of one IPv6 /64 as one', async () => {
    limits = { ...DEFAULT_LIMITS, submit: { windowS: 3600, max: 1 } };
    server = makeServer();
    expect(await code(await submit({ key: ANN, name: 'Ann', ip: '2001:db8:1:2:aaaa::1' }))).toBe('ok');
    expect(await code(await submit({ key: BEA, name: 'Bea', ip: '2001:db8:1:2:bbbb::2' }))).toBe('rate-limited');
  });

  it('refuses a recording that does not start with the gzip bytes, and one that is empty', async () => {
    expect(await code(await submit({ body: new Uint8Array([0x7b, 0x7d]) }))).toBe('malformed');
    expect(await code(await submit({ body: new Uint8Array([0x1f]) }))).toBe('malformed');
    expect(await code(await submit({ body: '' }))).toBe('malformed');
    expect(await count('players')).toBe(0);
  });

  it('refuses a recording over the limit however it is sent, and takes one at the limit', async () => {
    const full = new Uint8Array(MAX_RECORDING_BYTES);
    full.set(GZIP);
    const over = new Uint8Array(MAX_RECORDING_BYTES + 1);
    over.set(GZIP);
    expect(await code(await submit({ body: over }))).toBe('too-large');
    const streamed = new Request(ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${ANN}`, [CLAIM_HEADER]: headerOf('Ann', 'normal', scoreOf(), SIM_VERSION), 'cf-connecting-ip': '1.1.1.1' },
      body: new ReadableStream({ start: (controller) => (controller.enqueue(over), controller.close()) }),
      duplex: 'half',
    } as RequestInit);
    expect(await code(await send(streamed))).toBe('too-large');
    expect(await count('players')).toBe(0);
    expect(await code(await submit({ body: full }))).toBe('ok');
  });

  it.each<[string, Score]>([
    ['Biome 1 under its floor', { ...scoreOf(), splits: [BIOME_FLOORS[0] - 1, BIOME_FLOORS[1], BIOME_FLOORS[2]] }],
    ['Biome 2 under its floor', { ...scoreOf(), splits: [BIOME_FLOORS[0], BIOME_FLOORS[1] - 1, BIOME_FLOORS[2]] }],
    ['Biome 3 under its floor', { ...scoreOf(), splits: [BIOME_FLOORS[0], BIOME_FLOORS[1], BIOME_FLOORS[2] - 1] }],
    ['a zero split', { ...scoreOf(), splits: [0, BIOME_FLOORS[1], BIOME_FLOORS[2]] }],
    ['a total of 310 hours', { ...scoreOf(), splits: [2 ** 27 - BIOME_FLOORS[1] - BIOME_FLOORS[2], BIOME_FLOORS[1], BIOME_FLOORS[2]] }],
    ['a total past 310 hours', { ...scoreOf(), splits: [Number.MAX_SAFE_INTEGER, BIOME_FLOORS[1], BIOME_FLOORS[2]] }],
    ['a negative death count', scoreOf(0, -1)],
    ['a fractional death count', scoreOf(0, 0.5)],
    ['more seeds than the climb has', scoreOf(0, 0, SEEDS_IN_CLIMB + 1)],
    ['a negative seed count', scoreOf(0, 0, -1)],
    ['a fractional split', { ...scoreOf(), splits: [BIOME_FLOORS[0] + 0.5, BIOME_FLOORS[1], BIOME_FLOORS[2]] }],
  ])('refuses a claim with %s as malformed and stores nothing', async (_label, score) => {
    const reply = await submit({ score });
    expect(reply.status).toBe(400);
    expect(await code(reply)).toBe('malformed');
    expect(await count('players')).toBe(0);
    expect(await count('recordings')).toBe(0);
  });

  it('takes a claim exactly at every floor, with every seed, and one just under 310 hours', async () => {
    expect(await code(await submit({ key: ANN, name: 'Ann', score: scoreOf(0, 0, SEEDS_IN_CLIMB) }))).toBe('ok');
    const longest = { ...scoreOf(), splits: [2 ** 27 - 1 - BIOME_FLOORS[1] - BIOME_FLOORS[2], BIOME_FLOORS[1], BIOME_FLOORS[2]] as Score['splits'] };
    expect(await code(await submit({ key: BEA, name: 'Bea', score: longest, ip: '2.2.2.2' }))).toBe('ok');
  });

  it('refuses a rules version and a board the server does not know', async () => {
    expect(await code(await submit({ sim: SIM_VERSION + 1 }))).toBe('malformed');
    expect(await code(await submit({ sim: 0 }))).toBe('malformed');
    expect(await code(await submit({ claim: headerOf('Ann', 'normal', scoreOf(), SIM_VERSION).replace('"normal"', '"easy"') }))).toBe('malformed');
    expect(await count('players')).toBe(0);
  });

  it('refuses a missing, empty, oversize, non-JSON, non-ASCII or wrongly shaped claim header', async () => {
    const good = headerOf('Ann', 'normal', scoreOf(), SIM_VERSION);
    const padded = JSON.stringify({ ...JSON.parse(good), pad: 'x'.repeat(MAX_CLAIM_CHARS) });
    const cases = ['', '{nope', 'null', '[]', '"text"', padded, good.replace('"Ann"', '"Anné"'), good.replace('"v":1', '"v":2'), good.replace('"device":"desktop"', '"device":"watch"'), good.replace(/"splits":\[[^\]]*\]/, '"splits":[1,2]')];
    for (const claim of cases) expect(await code(await submit({ claim })), claim.slice(0, 40)).toBe('malformed');
    expect(await count('players')).toBe(0);
  });

  it('answers a submit with no claim header as a rename, which a gzip body is not', async () => {
    expect(await code(await submit({ claim: null }))).toBe('malformed');
    expect(await count('players')).toBe(0);
  });

  it('refuses a key that is missing, not a Bearer or not canonical', async () => {
    for (const authorization of [null, '', ANN, `Basic ${ANN}`, 'Bearer ', `Bearer ${ANN.toLowerCase()}`, 'Bearer UMBO-XXXX']) {
      expect(await code(await submit({ authorization })), String(authorization)).toBe('malformed');
    }
    expect(await count('players')).toBe(0);
  });

  it('answers unavailable when the database fails, and never throws', async () => {
    const broken = makeServer({ prepare: () => { throw new Error('d1 down'); }, batch: () => Promise.reject(new Error('d1 down')) } as never);
    expect(await code(await submit({}, broken))).toBe('unavailable');
    expect(await code(await send(new Request(`${ENDPOINT}?op=page&board=normal`), broken))).toBe('unavailable');
  });
});

describe('rename', () => {
  it('renames a player, and the board shows the new name on their row', async () => {
    await submit({ name: 'Ann' });
    expect(await value<{ name: string }>(await rename({ op: 'rename', key: ANN, name: '  Annie   B ' }))).toEqual({ name: 'Annie B' });
    expect((await value<StandingsView>(await view('normal'))).top[0]?.name).toBe('Annie B');
  });

  it('lets a player write their own name in another form', async () => {
    await submit({ name: 'Mossy Rock' });
    expect(await value<{ name: string }>(await rename({ op: 'rename', key: ANN, name: 'mossy_rock' }))).toEqual({ name: 'mossy_rock' });
  });

  it('refuses a name another player has, an invalid name and a key no one owns', async () => {
    await submit({ key: ANN, name: 'Ann' });
    await submit({ key: BEA, name: 'Bea', ip: '2.2.2.2' });
    expect(await code(await rename({ op: 'rename', key: BEA, name: 'ANN' }))).toBe('name-taken');
    expect(await code(await rename({ op: 'rename', key: BEA, name: 'x' }))).toBe('name-invalid');
    expect(await code(await rename({ op: 'rename', key: CAL, name: 'Cal' }))).toBe('unknown-player');
  });

  it('refuses a body that is not a rename, is not JSON or is too big', async () => {
    expect(await code(await rename('{nope'))).toBe('malformed');
    expect(await code(await rename({ op: 'drop', key: ANN, name: 'Ann' }))).toBe('malformed');
    expect(await code(await rename({ op: 'rename', key: 'nope', name: 'Ann' }))).toBe('malformed');
    expect(await code(await rename({ op: 'rename', key: ANN, name: 'x'.repeat(5000) }))).toBe('malformed');
  });

  it('answers banned when a ban lands between the lookup and the rename', async () => {
    await submit({ name: 'Ann' });
    const player = (await store.playerByKeyHash(db, store.hashKey(PEPPER, ANN)))!;
    const { db: racing } = tapped(db, async (sql) => {
      if (sql.some((statement) => statement.startsWith('UPDATE players SET name'))) await store.ban(db, player.id, clock);
    });
    const request = new Request(ENDPOINT, { method: 'POST', headers: { 'cf-connecting-ip': '1.1.1.1' }, body: JSON.stringify({ op: 'rename', key: ANN, name: 'Annie' }) });
    const reply = await send(request, makeServer(racing));
    expect(reply.status).toBe(403);
    expect(await code(reply)).toBe('banned');
    expect((await store.playerByKeyHash(db, store.hashKey(PEPPER, ANN)))?.name).toBe('Ann');
  });
});

describe('the real client against the handler', () => {
  it('sends a run and reads the board back through the wire the game uses', async () => {
    const client = createFetchClient(ENDPOINT, async (url, init) => {
      const request = new Request(url as string, init);
      request.headers.set('cf-connecting-ip', '4.4.4.4');
      return handleStandings(request, server);
    });
    const run = { v: 1 as const, sim: SIM_VERSION, claimed: scoreOf(12, 1, 3), chain: { mode: 'normal' as const, first: [[5, 1, 0, 0, 0, 0] as const], rest: [] } };
    const sent = await client.submit({ key: ANN, name: 'Zoë' as never, device: 'phone', run: run as never });
    expect(sent).toMatchObject({ ok: true, value: { kept: true, view: { count: 1, you: { name: 'Zoë', around: [{ rank: 1, device: 'phone', mine: true }] } } } });
    expect(await client.view('normal', ANN)).toMatchObject({ ok: true, value: { count: 1 } });
    expect(await client.page('normal', 0, null)).toMatchObject({ ok: true, value: { rows: [{ rank: 1, name: 'Zoë' }] } });
    expect(await client.rename(ANN, 'Zoe B' as never)).toEqual({ ok: true, value: { name: 'Zoe B' } });
  });
});
