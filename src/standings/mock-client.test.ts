import { describe, expect, it } from 'vitest';
import { compareScores, SIM_VERSION, type PlayerName, type RunUpload, type Score } from './contract';
import { newPlayerKey, parseName } from './identity';
import { createMockClient, type SeedRow } from './mock-client';

const named = (raw: string): PlayerName => {
  const name = parseName(raw);
  if (!name) throw new Error(`${raw} is not a name`);
  return name;
};

const score = (steps: number, deaths = 0, collectibles = 0): Score => ({ splits: [steps, 0, 0], deaths, collectibles });
const run = (claimed: Score): RunUpload => ({ v: 1, sim: SIM_VERSION, claimed, chain: { mode: 'normal', first: [], rest: [] } });
const seed = (name: string, steps: number, at = '2026-12-01T00:00:00.000Z'): SeedRow => ({
  board: 'normal',
  name: named(name),
  score: score(steps),
  device: 'desktop',
  at,
});

const SEVEN = ['Ada', 'Bea', 'Cal', 'Dov', 'Eli', 'Fay', 'Gus'].map((name, index) => seed(name, 1000 * (index + 1)));

async function valueOf<T>(reply: Promise<{ ok: true; value: T } | { ok: false; error: { code: string } }>): Promise<T> {
  const settled = await reply;
  if (!settled.ok) throw new Error(settled.error.code);
  return settled.value;
}

describe('the rank order', () => {
  it('puts less time first, then fewer deaths, then more collectibles', () => {
    const rows = [score(200), score(100, 2), score(100, 1, 3), score(100, 1, 5)];
    expect([...rows].sort(compareScores)).toEqual([score(100, 1, 5), score(100, 1, 3), score(100, 2), score(200)]);
  });
});

describe('the mock server', () => {
  it('shows a new run on the board at once, with two rows on each side of it', async () => {
    const client = createMockClient(SEVEN);
    const key = newPlayerKey();
    const { kept, view } = await valueOf(client.submit({ key, name: named('Umbo'), device: 'phone', run: run(score(4500)) }));
    expect(kept).toBe(true);
    expect(view.count).toBe(8);
    expect(view.top.map((row) => row.name)).toEqual(['Ada', 'Bea', 'Cal']);
    expect(view.you?.around.map((row) => [row.rank, row.name, row.mine])).toEqual([
      [3, 'Cal', undefined],
      [4, 'Dov', undefined],
      [5, 'Umbo', true],
      [6, 'Eli', undefined],
      [7, 'Fay', undefined],
    ]);
    expect((await valueOf(client.view('normal', null))).count).toBe(8);
  });

  it('puts a run that beats the board first for everyone', async () => {
    const client = createMockClient(SEVEN);
    await client.submit({ key: newPlayerKey(), name: named('Umbo'), device: 'phone', run: run(score(500)) });
    expect((await valueOf(client.view('normal', null))).top[0]?.name).toBe('Umbo');
  });

  it('drops the rows of a removed player and keeps the player', async () => {
    const client = createMockClient(SEVEN);
    const key = newPlayerKey();
    await client.submit({ key, name: named('Umbo'), device: 'phone', run: run(score(500)) });
    client.remove(named('Umbo'));
    const view = await valueOf(client.view('normal', key));
    expect(view.count).toBe(7);
    expect(view.you).toEqual({ name: 'Umbo', around: [] });
  });

  it('refuses a banned player and frees the name', async () => {
    const client = createMockClient(SEVEN);
    const key = newPlayerKey();
    await client.submit({ key, name: named('Umbo'), device: 'phone', run: run(score(500)) });
    client.ban(named('Umbo'));
    expect(await client.submit({ key, name: named('Umbo'), device: 'phone', run: run(score(400)) })).toEqual({ ok: false, error: { code: 'banned' } });
    expect((await client.submit({ key: newPlayerKey(), name: named('Umbo'), device: 'phone', run: run(score(400)) })).ok).toBe(true);
  });

  it('keeps a player to one row, their best', async () => {
    const client = createMockClient(SEVEN);
    const key = newPlayerKey();
    const send = (steps: number) => valueOf(client.submit({ key, name: named('Umbo'), device: 'phone', run: run(score(steps)) }));
    await send(4500);
    expect((await send(6000)).kept).toBe(false);
    expect((await send(1500)).kept).toBe(true);
    const view = await valueOf(client.view('normal', key));
    expect(view.count).toBe(8);
    expect(view.you?.around.find((row) => row.mine)).toMatchObject({ rank: 2, mine: true });
  });

  it('refuses a name another player holds, in any case', async () => {
    const client = createMockClient(SEVEN);
    const reply = await client.submit({ key: newPlayerKey(), name: named('ADA'), device: 'phone', run: run(score(500)) });
    expect(reply).toEqual({ ok: false, error: { code: 'name-taken' } });
  });

  it('renames a player on every row', async () => {
    const client = createMockClient(SEVEN);
    const key = newPlayerKey();
    await client.submit({ key, name: named('Umbo'), device: 'phone', run: run(score(500)) });
    expect(await client.rename(key, named('ada'))).toEqual({ ok: false, error: { code: 'name-taken' } });
    expect(await client.rename(newPlayerKey(), named('Stipe'))).toEqual({ ok: false, error: { code: 'unknown-player' } });
    await valueOf(client.rename(key, named('Stipe')));
    expect((await valueOf(client.view('normal', key))).top[0]?.name).toBe('Stipe');
  });

  it('serves the full board in batches', async () => {
    const many = Array.from({ length: 120 }, (_, index) => seed(`P${String(index).padStart(3, '0')}`, index + 1));
    const page = await valueOf(createMockClient(many).page('normal', 100, null));
    expect([page.count, page.from, page.rows.length, page.rows[0]?.rank]).toEqual([120, 100, 20, 101]);
  });

  it('fails every call while it is told to', async () => {
    const client = createMockClient(SEVEN);
    client.fail('offline');
    expect(await client.view('normal', null)).toEqual({ ok: false, error: { code: 'offline' } });
    client.fail(null);
    expect((await client.view('normal', null)).ok).toBe(true);
  });
});
