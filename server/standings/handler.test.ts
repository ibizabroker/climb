import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, REPLAY_BELOW_STEPS, type PlayerKey, type PlayerName, type StandingsView, type SubmitOutcome, type WireReply } from '../../src/standings/contract';
import { DEFAULT_LIMITS } from './limits';
import { addressBlock } from './handler';
import * as store from './store';
import { idOf, testServer, type TestServer } from './test-support';

const ANN = 'UMBO-7QK2-M9XF';
const BEA = 'UMBO-AAAA-BBBB';
const CAL = 'UMBO-CCCC-DDDD';

async function body<T>(response: Response): Promise<WireReply<T, string>> {
  return (await response.json()) as WireReply<T, string>;
}

const value = async <T>(response: Response): Promise<T> => {
  const reply = await body<T>(response);
  if (!reply.ok) throw new Error(`expected ok, got ${reply.error.code}`);
  return reply.value;
};

const code = async (response: Response) => {
  const reply = await body<unknown>(response);
  return reply.ok ? 'ok' : reply.error.code;
};

describe('view and page', () => {
  it('answers an empty board to a caller with no key', async () => {
    const server = await testServer();
    expect(await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }))).toEqual({ board: 'normal', count: 0, top: [], you: null });
  });

  it('refuses a board, an op, a key and an offset that make no sense', async () => {
    const server = await testServer();
    expect(await code(await server.get({ op: 'view', board: 'easy' }))).toBe('malformed');
    expect(await code(await server.get({ op: 'drop', board: 'normal' }))).toBe('malformed');
    expect(await code(await server.get({ op: 'view', board: 'normal' }, 'not-a-key'))).toBe('malformed');
    expect(await code(await server.get({ op: 'page', board: 'normal', from: '-1' }))).toBe('malformed');
    expect(await code(await server.get({ op: 'page', board: 'normal', from: 'x' }))).toBe('malformed');
  });

  it('answers a key that owns no name with no player', async () => {
    const server = await testServer();
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'gamer' }, ANN))).you).toBeNull();
  });

  it('pages the board in batches of 50', async () => {
    const server = await testServer({ limits: { ...DEFAULT_LIMITS, submit: { windowS: 3600, max: 100 }, any: { windowS: 60, max: 1000 } } });
    for (let i = 0; i < 52; i++) await server.submit(`UMBO-${String(1000 + i)}-AAAA`, `Climber ${i}`, server.runOf(1000 + i), `9.9.9.${i}`);
    await server.drain();
    const page = await value<{ count: number; from: number; rows: { rank: number }[] }>(await server.get({ op: 'page', board: 'normal', from: '50' }));
    expect(page).toMatchObject({ count: 52, from: 50 });
    expect(page.rows.map((row) => row.rank)).toEqual([51, 52]);
  });
});

describe('submit', () => {
  it('stores a first run as checking, shows it to its owner only, and confirms it in the background', async () => {
    const server = await testServer();
    const reply = await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(900)));
    expect(reply.kept).toBe(true);
    expect(reply.view.you).toMatchObject({ name: 'Ann', latest: 'checking' });
    expect(reply.view.top[0]).toMatchObject({ rank: 1, name: 'Ann', mine: 'checking' });
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }))).count).toBe(0);

    await server.drain();
    const other = await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }));
    expect(other.top).toMatchObject([{ rank: 1, name: 'Ann', device: 'desktop' }]);
    expect(other.top[0]).not.toHaveProperty('mine');
    const mine = await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN));
    expect(mine.you).toMatchObject({ latest: 'confirmed' });
    expect(mine.top[0]?.mine).toBe('confirmed');
  });

  it('keeps one board for each mode', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900, { mode: 'gamer' }));
    await server.drain();
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'gamer' }))).count).toBe(1);
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }))).count).toBe(0);
  });

  it('takes a gzip body as well as JSON', async () => {
    const server = await testServer();
    const run = server.runOf(900);
    expect(await code(await server.post({ op: 'submit', key: ANN, name: 'Ann', device: 'phone', run }, { zip: true }))).toBe('ok');
  });

  it('claims the name with the first key, and ignores the name sent with a key that already owns one', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900));
    const reply = await value<SubmitOutcome>(await server.submit(ANN, 'Somebody Else', server.runOf(800)));
    expect(reply.view.you?.name).toBe('Ann');
  });

  it('takes two submits from one new key at once as one player, and keeps the key for both', async () => {
    const server = await testServer();
    const replies = await Promise.all([server.submit(ANN, 'Ann', server.runOf(900)), server.submit(ANN, 'Ann', server.runOf(800))]);
    expect(await Promise.all(replies.map(code))).toEqual(['ok', 'ok']);
    expect((await server.db.execute('SELECT COUNT(*) FROM players')).rows[0]?.[0]).toBe(1);
  });

  it.each([['ab'], ['a'.repeat(17)], ['bad!name'], ['  '], ['___'], ['\u0301abc']])('refuses the name %j as invalid', async (name) => {
    const server = await testServer();
    expect(await code(await server.submit(ANN, name, server.runOf(900)))).toBe('name-invalid');
    expect((await server.db.execute('SELECT COUNT(*) FROM players')).rows[0]?.[0]).toBe(0);
  });

  it('refuses a name of a few characters that holds thousands of code units', async () => {
    const server = await testServer();
    expect(await code(await server.submit(ANN, '\u1100'.repeat(5000) + 'ab', server.runOf(900)))).toBe('name-invalid');
  });

  it('refuses a name another player has, ignoring case and width', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Umbo Fan', server.runOf(900));
    expect(await code(await server.submit(BEA, 'UMBO FAN', server.runOf(900)))).toBe('name-taken');
    expect(await code(await server.submit(BEA, 'ＵＭＢＯ　ＦＡＮ', server.runOf(900)))).toBe('name-taken');
    expect(await code(await server.submit(BEA, 'Umbo Fan 2', server.runOf(900)))).toBe('ok');
  });

  it('refuses a name that differs from a taken one only by spaces, - or _', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Mossy Rock', server.runOf(900));
    for (const name of ['MossyRock', 'mossy_rock', 'Mossy-Rock', 'mossy  rock'])
      expect(await code(await server.submit(BEA, name, server.runOf(900)))).toBe('name-taken');
  });

  it('refuses a run from another sim version', async () => {
    const server = await testServer();
    const run = { ...server.runOf(900), sim: 99 };
    expect(await code(await server.submit(ANN, 'Ann', run))).toBe('sim-mismatch');
  });

  it('refuses a body that is malformed, or over the byte limit', async () => {
    const server = await testServer();
    expect(await code(await server.post({ op: 'submit', key: ANN }))).toBe('malformed');
    const padded = { op: 'submit', key: ANN, name: 'Ann', device: 'phone', run: server.runOf(900), pad: 'x'.repeat(MAX_UPLOAD_BYTES) };
    expect(await code(await server.post(padded))).toBe('too-large');
  });

  it('answers other methods as malformed', async () => {
    const server = await testServer();
    const reply = await (await import('./handler')).handleStandings(new Request('http://local/api/standings', { method: 'DELETE' }), server.standings);
    expect(await code(reply)).toBe('malformed');
  });
});

describe('the one-row rule', () => {
  it('stores nothing and replays nothing for a run that does not beat the player\'s best', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900, { deaths: 1 }));
    await server.drain();
    const replays = server.replayed.length;
    for (const slower of [server.runOf(901), server.runOf(900, { deaths: 2 }), server.runOf(900, { deaths: 1 })]) {
      const reply = await value<SubmitOutcome>(await server.submit(ANN, 'Ann', slower));
      expect(reply.kept).toBe(false);
      expect(reply.view.you?.latest).toBe('confirmed');
    }
    await server.drain();
    expect(server.replayed).toHaveLength(replays);
    expect((await server.db.execute('SELECT COUNT(*) FROM runs')).rows[0]?.[0]).toBe(1);
  });

  it('replaces the confirmed row with a better run, so the player keeps one row', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900));
    await server.drain();
    const better = await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(800)));
    expect(better.kept).toBe(true);
    expect(better.view.top).toHaveLength(1);
    expect(better.view.top[0]?.mine).toBe('checking');
    expect((await server.db.execute("SELECT COUNT(*) FROM runs WHERE state = 'confirmed'")).rows[0]?.[0]).toBe(1);
    await server.drain();
    const rows = (await server.db.execute('SELECT state, total FROM runs')).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ state: 'confirmed', total: 800 });
  });

  it('keeps one checking row, and a check that lost its row settles nothing', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900));
    await server.submit(ANN, 'Ann', server.runOf(850));
    expect((await server.db.execute("SELECT COUNT(*) FROM runs WHERE state = 'checking'")).rows[0]?.[0]).toBe(1);
    await server.drain();
    expect((await server.db.execute('SELECT total FROM runs')).rows).toMatchObject([{ total: 850 }]);
  });

  it('weighs a run still being checked, but not one whose check stalled', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(500, { outcome: 'throws' }));
    await server.drain();
    expect((await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(800)))).kept).toBe(false);
    server.advance(61_000);
    expect((await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(800)))).kept).toBe(true);
  });

  it('orders the board by time, deaths, collectibles and then the earlier submission', async () => {
    const server = await testServer();
    const keys = [ANN, BEA, CAL];
    const runs = [server.runOf(900, { deaths: 1, collectibles: 1 }), server.runOf(900, { deaths: 1, collectibles: 5 }), server.runOf(900, { deaths: 1, collectibles: 5 })];
    for (const [i, run] of runs.entries()) {
      await server.submit(keys[i]!, ['Ann', 'Bea', 'Cal'][i]!, run, `2.2.2.${i}`);
      server.advance(1000);
    }
    await server.drain();
    const view = await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }));
    expect(view.top.map((row) => row.name)).toEqual(['Bea', 'Cal', 'Ann']);
  });
});

describe('verification', () => {
  it('removes a first run whose replay differs from the claim, and its player, so the name is free again', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900, { outcome: 'slow-by-one' }));
    await server.drain();
    const view = await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN));
    expect(view).toMatchObject({ count: 0, you: null });
    expect(await code(await server.submit(BEA, 'Ann', server.runOf(900)))).toBe('ok');
  });

  it('keeps a player whose other board still has a run when one run is rejected', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900, { mode: 'gamer' }));
    await server.submit(ANN, 'Ann', server.runOf(900, { outcome: 'slow-by-one' }));
    await server.drain();
    const view = await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN));
    expect(view.you).toMatchObject({ name: 'Ann', latest: 'rejected' });
  });

  it('removes a run the verifier calls unfinished, and keeps the confirmed run it would have replaced', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900));
    await server.drain();
    await server.submit(ANN, 'Ann', server.runOf(800, { outcome: 'unfinished' }));
    await server.drain();
    const view = await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN));
    expect(view.you?.latest).toBe('rejected');
    expect(view.top[0]).toMatchObject({ mine: 'confirmed' });
    expect(view.top[0]?.score.splits.reduce((a, b) => a + b)).toBe(900);
  });

  const verifiedOf = async (server: TestServer): Promise<number[]> => (await server.db.execute("SELECT verified FROM runs WHERE state = 'confirmed'")).rows.map((row) => Number(row.verified));

  it('replays a run that claims just under 4 hours', async () => {
    const server = await testServer();
    const reply = await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(REPLAY_BELOW_STEPS - 1)));
    expect(reply.view.you?.latest).toBe('checking');
    await server.drain();
    expect(server.replayed).toHaveLength(1);
    expect(await verifiedOf(server)).toEqual([1]);
  });

  it('confirms a run that claims 4 hours or more without a replay, marked unverified, and it holds the name', async () => {
    const server = await testServer();
    const reply = await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(REPLAY_BELOW_STEPS, { outcome: 'slow-by-one' })));
    expect(reply.view.you?.latest).toBe('confirmed');
    await server.drain();
    expect(server.replayed).toEqual([]);
    expect(await verifiedOf(server)).toEqual([0]);
    expect(await code(await server.submit(BEA, 'Ann', server.runOf(900), '3.3.3.3'))).toBe('name-taken');
  });

  it('takes a 4-hour claim whose confirm failed, and confirms it on a later sweep', async () => {
    const server = await testServer();
    await server.db.execute("CREATE TRIGGER stuck BEFORE UPDATE OF state ON runs WHEN NEW.state = 'confirmed' BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    const reply = await value<SubmitOutcome>(await server.submit(ANN, 'Ann', server.runOf(REPLAY_BELOW_STEPS)));
    expect(reply.view.you?.latest).toBe('checking');
    await server.db.execute('DROP TRIGGER stuck');
    server.advance(60_000);
    await server.get({ op: 'view', board: 'normal' }, undefined, '7.7.7.7');
    await server.drain();
    expect(server.replayed).toEqual([]);
    expect(await verifiedOf(server)).toEqual([0]);
  });

  it('never replays a 4-hour claim the sweep finds still checking', async () => {
    const server = await testServer();
    const run = server.runOf(REPLAY_BELOW_STEPS);
    await store.addPlayerWithRun(server.db, store.hashKey('test-pepper', ANN as PlayerKey), 'Ann' as PlayerName, 'ann', { board: 'normal', claimed: run.claimed, device: 'desktop', sim: run.sim, chain: run.chain, now: 0 });
    server.advance(60_000);
    const { sweep } = await import('./check');
    await sweep(server.standings);
    expect(server.replayed).toEqual([]);
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN))).you?.latest).toBe('confirmed');
  });

  it("checks a stalled run again on anyone's request, and gives up after the attempts", async () => {
    const server = await testServer();
    const run = server.runOf(900, { outcome: 'throws' });
    await server.submit(ANN, 'Ann', run);
    await server.drain();
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN))).you?.latest).toBe('checking');

    server.advance(30_000);
    await server.get({ op: 'view', board: 'normal' }, undefined, '7.7.7.7');
    await server.drain();
    expect(server.replayed).toHaveLength(1);

    for (let i = 0; i < 2; i++) {
      server.advance(61_000);
      await server.get({ op: 'view', board: 'gamer' }, undefined, '7.7.7.7');
      await server.drain();
    }
    expect(server.replayed).toHaveLength(3);
    expect((await server.db.execute('SELECT COUNT(*) FROM runs')).rows[0]?.[0]).toBe(0);
  });

  it('does not take a long check over while it is still replaying', async () => {
    const held: { server?: TestServer } = {};
    let calls = 0;
    const server = await testServer({
      verify: () => {
        calls++;
        let slices = 0;
        return { advance: () => (slices++ < 6 ? (held.server?.advance(30_000), null) : { ok: true as const, score: ran.claimed }) };
      },
    });
    held.server = server;
    const ran = server.runOf(900);
    await server.submit(ANN, 'Ann', ran);
    const { sweep } = await import('./check');
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await sweep(server.standings);
    }
    await server.drain();
    expect(calls).toBe(1);
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN))).you?.latest).toBe('confirmed');
  });

  it('removes a run whose checks were cut off each time, instead of leaving it checking', async () => {
    const server = await testServer({ waitUntil: () => {} });
    await server.submit(ANN, 'Ann', server.runOf(900));
    const { claimCheck } = await import('./store');
    const { sweep } = await import('./check');
    for (let i = 0; i < 3; i++) {
      server.advance(61_000);
      await claimCheck(server.db, 1, server.standings.now(), 60_000);
    }
    server.advance(61_000);
    await sweep(server.standings);
    expect(server.replayed).toHaveLength(0);
    expect((await server.db.execute('SELECT (SELECT COUNT(*) FROM runs) + (SELECT COUNT(*) FROM players)')).rows[0]?.[0]).toBe(0);
  });

  it('confirms a stalled run on a later try when the verifier recovers', async () => {
    const server = await testServer();
    const run = server.runOf(900, { outcome: 'throws' });
    await server.submit(ANN, 'Ann', run);
    await server.drain();
    const real = server.standings.verify;
    const flaky = { ...server.standings, verify: (chain: typeof run.chain, claimed: typeof run.claimed) => (idOf(chain) === idOf(run.chain) ? { advance: () => ({ ok: true as const, score: run.claimed }) } : real(chain, claimed)) };
    server.advance(61_000);
    const { sweep } = await import('./check');
    await sweep(flaky);
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }))).count).toBe(1);
  });
});

describe('rename', () => {
  it('renames a player, and lets them change only the case of their own name', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900));
    expect(await value(await server.post({ op: 'rename', key: ANN, name: 'ANN' }))).toEqual({ name: 'ANN' });
    expect(await value(await server.post({ op: 'rename', key: ANN, name: 'Annabel' }))).toEqual({ name: 'Annabel' });
    await server.drain();
    expect((await value<StandingsView>(await server.get({ op: 'view', board: 'normal' }, ANN))).you?.name).toBe('Annabel');
    expect(await code(await server.submit(BEA, 'annabel', server.runOf(900)))).toBe('name-taken');
  });

  it('lets a player write their own name in another form', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Mossy Rock', server.runOf(900));
    expect(await value(await server.post({ op: 'rename', key: ANN, name: 'mossy_rock' }))).toEqual({ name: 'mossy_rock' });
  });

  it('refuses an unknown key, a name that is invalid and a name that is taken', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900));
    await server.submit(BEA, 'Bea', server.runOf(900));
    expect(await code(await server.post({ op: 'rename', key: CAL, name: 'Cal' }))).toBe('unknown-player');
    expect(await code(await server.post({ op: 'rename', key: ANN, name: '!' }))).toBe('name-invalid');
    expect(await code(await server.post({ op: 'rename', key: ANN, name: 'bea' }))).toBe('name-taken');
  });
});

describe('abuse limits', () => {
  it('answers rate-limited with the seconds to wait', async () => {
    const server = await testServer({ limits: { ...DEFAULT_LIMITS, any: { windowS: 60, max: 3 } } });
    for (let i = 0; i < 3; i++) await server.get({ op: 'view', board: 'normal' });
    const reply = await server.get({ op: 'view', board: 'normal' });
    expect(reply.status).toBe(429);
    expect(await body(reply)).toEqual({ ok: false, error: { code: 'rate-limited', retryAfterS: expect.any(Number) } });
    expect((await code(await server.get({ op: 'view', board: 'normal' }, undefined, '8.8.8.8')))).toBe('ok');
  });

  it('limits submissions for each caller', async () => {
    const server = await testServer({ limits: { ...DEFAULT_LIMITS, submit: { windowS: 3600, max: 2 } } });
    expect(await code(await server.submit(ANN, 'Ann', server.runOf(900)))).toBe('ok');
    expect(await code(await server.submit(ANN, 'Ann', server.runOf(800)))).toBe('ok');
    expect(await code(await server.submit(ANN, 'Ann', server.runOf(700)))).toBe('rate-limited');
  });

  it('stops a caller who guesses keys, even when a later guess is right', async () => {
    const server = await testServer({ limits: { ...DEFAULT_LIMITS, guess: { windowS: 3600, max: 3 } } });
    await server.submit(ANN, 'Ann', server.runOf(900), '5.5.5.5');
    const guesses = [BEA, CAL, 'UMBO-EEEE-FFFF', 'UMBO-GGGG-HHHH'];
    const answers: string[] = [];
    for (const key of guesses) answers.push(await code(await server.get({ op: 'view', board: 'normal' }, key)));
    expect(answers).toEqual(['ok', 'ok', 'ok', 'rate-limited']);
    expect(await code(await server.get({ op: 'view', board: 'normal' }, ANN))).toBe('rate-limited');
    expect(await code(await server.get({ op: 'view', board: 'normal' }, ANN, '5.5.5.5'))).toBe('ok');
  });

  it('counts a submit with a key the server does not know as a guess', async () => {
    const server = await testServer({ limits: { ...DEFAULT_LIMITS, guess: { windowS: 3600, max: 2 } } });
    await server.submit(ANN, 'Ann', server.runOf(900));
    expect(await code(await server.submit(BEA, 'Ann', server.runOf(900)))).toBe('name-taken');
    expect(await code(await server.submit(ANN, 'Ann', server.runOf(800)))).toBe('rate-limited');
  });

  it('counts an IPv6 caller by its /64, and an IPv4 caller by its address', () => {
    expect(addressBlock('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(addressBlock('2001:0db8:0001:0002:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(addressBlock('2001:db8::7')).toBe('2001:db8:0:0::/64');
    expect(addressBlock('2001::1:2:3:4:5')).toBe(addressBlock('2001:0:0:1:2:3:4:5'));
    expect(addressBlock('2001::1:2:3:4:5')).toBe('2001:0:0:1::/64');
    expect(addressBlock('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(addressBlock('203.0.113.7')).toBe('203.0.113.7');
  });

  it('answers unavailable when the database fails', async () => {
    const server = await testServer();
    await server.db.execute('DROP TABLE runs');
    expect(await code(await server.get({ op: 'view', board: 'normal' }))).toBe('unavailable');
  });
});

describe('what the database keeps', () => {
  it('holds a hash of the key and of the address, never either one', async () => {
    const server = await testServer();
    await server.submit(ANN, 'Ann', server.runOf(900), '203.0.113.7');
    const dump = JSON.stringify([
      (await server.db.execute('SELECT * FROM players')).rows,
      (await server.db.execute('SELECT * FROM hits')).rows,
    ]);
    expect(dump).not.toContain(ANN);
    expect(dump).not.toContain('203.0.113.7');
  });
});
