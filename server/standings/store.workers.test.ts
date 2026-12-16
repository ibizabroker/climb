import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { NEIGHBOURS, PAGE_SIZE, type PlayerName, type Score } from '../../src/standings/contract.js';
import { pageOf, viewOf } from './board.js';
import { CHUNK_MAX, sortKeyOf } from './rank.js';
import { addPlayerWithRun, ban, playerByKeyHash, removeBest, rename, submitRun, type Player } from './store.js';
import { claimantOf, emptyDatabase, runOf, scoreOf, seeded, tapped } from './workers-support.js';

let db: D1Database;

async function join(name: string, score: Score, tag = 0, board: 'normal' | 'gamer' = 'normal'): Promise<Player> {
  expect(await addPlayerWithRun(db, claimantOf(name), runOf(score, tag, board))).toBe('kept');
  return (await playerByKeyHash(db, `hash-${name}`))!;
}

const namesOf = async (board: 'normal' | 'gamer' = 'normal'): Promise<string[]> => (await pageOf(db, board, 0, 0)).rows.map((row) => `${row.rank} ${row.name}`);
const seqOf = async (player: number): Promise<number> => (await db.prepare("SELECT seq FROM best WHERE player_id = ? AND board = 'normal'").bind(player).first<number>('seq'))!;
const recordingOf = async (player: number): Promise<unknown> => (await db.prepare("SELECT seq, hex(recording) AS bytes FROM recordings WHERE player_id = ? AND board = 'normal'").bind(player).first());

/** The board as a plain sorted list: each player's best key, and the order the bests were taken in. */
class Oracle {
  private readonly bests = new Map<string, { key: number; order: number }>();
  private order = 0;

  submit(name: string, score: Score): boolean {
    const key = sortKeyOf(score)!;
    const old = this.bests.get(name);
    if (old && key >= old.key) return false;
    this.bests.set(name, { key, order: ++this.order });
    return true;
  }

  drop(name: string): void {
    this.bests.delete(name);
  }

  names(): string[] {
    return [...this.bests].sort(([, a], [, b]) => a.key - b.key || a.order - b.order).map(([name]) => name);
  }
}

describe('a board of several hundred players', () => {
  const oracle = new Oracle();
  const players = new Map<string, Player>();
  const random = seeded(20261215);
  let tap: ReturnType<typeof tapped>;
  /** A narrow range, so many players tie on time, deaths and collectibles and only the submission order ranks them. */
  const anyScore = (): Score => scoreOf(5000 + random(60), random(2), random(3));

  beforeAll(async () => {
    db = await emptyDatabase();
    tap = tapped(db);
    for (let n = 0; n < CHUNK_MAX + 140; n++) {
      const name = `p${n}`;
      const score = anyScore();
      players.set(name, await join(name, score, n));
      oracle.submit(name, score);
    }
    for (let n = 0; n < 300; n++) {
      const name = `p${random(players.size)}`;
      const score = anyScore();
      const expected = oracle.submit(name, score) ? 'kept' : 'slower';
      expect(await submitRun(db, players.get(name)!, runOf(score, n))).toBe(expected);
    }
    for (let n = 0; n < 12; n++) {
      const name = `p${random(players.size)}`;
      oracle.drop(name);
      if (n % 2 === 0) expect(await ban(db, players.get(name)!.id, 9)).toBe('banned');
      else {
        const { id } = players.get(name)!;
        expect(await removeBest(db, 'normal', id, await seqOf(id))).toBe('removed');
      }
    }
  }, 120_000);

  it('split its rank index into chunks', async () => {
    const chunks = JSON.parse((await db.prepare("SELECT chunks FROM rank_index WHERE board = 'normal'").first<string>('chunks'))!) as unknown[];
    expect(chunks.length).toBeGreaterThan(1);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM rank_chunk').first('n')).toBe(chunks.length);
  });

  it('pages through every row in the order of the sorted list', async () => {
    const expected = oracle.names();
    const seen: string[] = [];
    for (let from = 0; from < expected.length + PAGE_SIZE; from += PAGE_SIZE) {
      const page = await pageOf(db, 'normal', from, 0);
      expect(page.count).toBe(expected.length);
      expect(page.rows.map((row) => row.rank)).toEqual(page.rows.map((_, at) => from + 1 + at));
      seen.push(...page.rows.map((row) => row.name));
    }
    expect(seen).toEqual(expected);
  });

  it('gives every player their exact rank and the rows beside them', async () => {
    const expected = oracle.names();
    for (const [at, name] of expected.entries()) {
      const view = await viewOf(db, 'normal', players.get(name)!);
      const low = Math.max(0, at - NEIGHBOURS);
      expect(view.you?.around.map((row) => `${row.rank} ${row.name}`)).toEqual(expected.slice(low, at + NEIGHBOURS + 1).map((other, offset) => `${low + offset + 1} ${other}`));
      expect(view.you?.around.filter((row) => row.mine).map((row) => row.name)).toEqual([name]);
    }
  }, 120_000);

  describe('costs, in rows D1 bills', () => {
    const middle = (): Player => players.get(oracle.names()[400]!)!;

    it.each([
      ['a player by key hash', 2, 0, () => playerByKeyHash(tap.db, 'hash-p3')],
      ['the standings for a visitor', 4, 0, () => viewOf(tap.db, 'normal', null)],
      ['the standings with a rank and neighbours', 13, 0, () => viewOf(tap.db, 'normal', middle())],
      ['a board page deep in the board', 53, 0, () => pageOf(tap.db, 'normal', 450, 0)],
      ['a run slower than the best', 2, 0, () => submitRun(tap.db, middle(), runOf(scoreOf(9000)))],
      ['a run that becomes the best', 14, 7, () => submitRun(tap.db, middle(), runOf(scoreOf(4000)))],
      ['a new player with a first run', 13, 10, () => addPlayerWithRun(tap.db, claimantOf('newcomer'), runOf(scoreOf(5030)))],
      ['a rename', 4, 3, () => rename(tap.db, middle().id, 'Renamed' as PlayerName, 'renamed')],
    ] as const)('%s: at most %i read and %i written', async (_what, read, written, work) => {
      const cost = await tap.costOf(work);
      expect(cost.read).toBeLessThanOrEqual(read);
      expect(cost.written).toBeLessThanOrEqual(written);
    });
  });
});

describe('the store', () => {
  beforeEach(async () => {
    db = await emptyDatabase();
  });

  it('ranks by time, then fewer deaths, then more collectibles, then the earlier submission', async () => {
    await join('slow', scoreOf(900), 1);
    await join('dead', scoreOf(500, 3, 9), 2);
    await join('clean', scoreOf(500, 1, 2), 3);
    await join('rich', scoreOf(500, 1, 7), 4);
    await join('rich2', scoreOf(500, 1, 7), 5);
    await join('fast', scoreOf(400, 9, 0), 6);
    expect(await namesOf()).toEqual(['1 fast', '2 rich', '3 rich2', '4 clean', '5 dead', '6 slow']);
  });

  it('keeps a board for each mode', async () => {
    const ann = await join('ann', scoreOf(500), 1, 'gamer');
    expect(await submitRun(db, ann, runOf(scoreOf(900), 2, 'normal'))).toBe('kept');
    await join('bea', scoreOf(700), 3, 'normal');
    expect(await namesOf('gamer')).toEqual(['1 ann']);
    expect(await namesOf('normal')).toEqual(['1 bea', '2 ann']);
  });

  it('replaces the best and its recording only with a faster run', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    await join('bea', scoreOf(450), 2);
    const { db: counted, costOf } = tapped(db);
    for (const score of [scoreOf(500), scoreOf(600), scoreOf(500, 1)]) {
      const cost = await costOf(async () => expect(await submitRun(counted, ann, runOf(score, 7))).toBe('slower'));
      expect(cost.written).toBe(0);
    }
    expect(await recordingOf(ann.id)).toEqual({ seq: 1, bytes: '1F8B01' });
    expect(await submitRun(db, ann, runOf(scoreOf(400), 8))).toBe('kept');
    expect(await recordingOf(ann.id)).toEqual({ seq: 3, bytes: '1F8B08' });
    expect(await namesOf()).toEqual(['1 ann', '2 bea']);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM best').first('n')).toBe(2);
  });

  it('refuses a name another player has, and a key that already owns a name', async () => {
    await join('Ann', scoreOf(500));
    expect(await addPlayerWithRun(db, { ...claimantOf('ann'), keyHash: 'other' }, runOf(scoreOf(300)))).toBe('name-taken');
    expect(await addPlayerWithRun(db, { ...claimantOf('zed'), keyHash: 'hash-Ann' }, runOf(scoreOf(300)))).toBe('key-known');
    expect(await namesOf()).toEqual(['1 Ann']);
    expect(await viewOf(db, 'normal', null)).toMatchObject({ count: 1 });
  });

  it('renames a player on every board, unless another player has the name', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    await submitRun(db, ann, runOf(scoreOf(600), 2, 'gamer'));
    await join('bea', scoreOf(700), 3);
    expect(await rename(db, ann.id, 'Bea' as PlayerName, 'bea')).toBe('name-taken');
    expect(await rename(db, ann.id, 'ANN' as PlayerName, 'ann')).toBe('renamed');
    expect(await rename(db, ann.id, 'Cyd' as PlayerName, 'cyd')).toBe('renamed');
    expect([await namesOf(), await namesOf('gamer')]).toEqual([['1 Cyd', '2 bea'], ['1 Cyd']]);
    expect((await playerByKeyHash(db, 'hash-ann'))?.name).toBe('Cyd');
    expect(await rename(db, 999, 'Nobody' as PlayerName, 'nobody')).toBe('unknown');
  });

  it('bans a player off both boards, frees the name and refuses them from then on', async () => {
    const ann = await join('ann', scoreOf(400), 1);
    await submitRun(db, ann, runOf(scoreOf(600), 2, 'gamer'));
    const bea = await join('bea', scoreOf(500), 3);
    await join('cyd', scoreOf(600), 4);
    expect(await ban(db, ann.id, 77)).toBe('banned');
    expect(await ban(db, ann.id, 88)).toBe('banned');
    expect(await ban(db, 999, 88)).toBe('unknown');
    expect([await namesOf(), await namesOf('gamer')]).toEqual([['1 bea', '2 cyd'], []]);
    expect((await viewOf(db, 'normal', bea)).you?.around.map((row) => row.rank)).toEqual([1, 2]);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM recordings WHERE player_id = ?').bind(ann.id).first('n')).toBe(0);
    expect(await playerByKeyHash(db, 'hash-ann')).toMatchObject({ bannedAt: 77 });
    expect(await submitRun(db, ann, runOf(scoreOf(300), 5))).toBe('banned');
    expect(await rename(db, ann.id, 'Ann2' as PlayerName, 'ann2')).toBe('unknown');
    expect(await namesOf()).toEqual(['1 bea', '2 cyd']);
    await join('Ann', scoreOf(450), 6);
    expect(await namesOf()).toEqual(['1 Ann', '2 bea', '3 cyd']);
  });

  it('takes one run off a board and leaves the player their name', async () => {
    const ann = await join('ann', scoreOf(400), 1);
    await join('bea', scoreOf(500), 2);
    const judged = await seqOf(ann.id);
    expect(await removeBest(db, 'normal', ann.id, judged)).toBe('removed');
    expect(await removeBest(db, 'normal', ann.id, judged)).toBe('none');
    expect(await namesOf()).toEqual(['1 bea']);
    expect(await submitRun(db, ann, runOf(scoreOf(450), 3))).toBe('kept');
    expect(await namesOf()).toEqual(['1 ann', '2 bea']);
  });
});

describe('two writers on one board', () => {
  beforeEach(async () => {
    db = await emptyDatabase();
  });

  /** A database on which `intruder` runs once, just before the first batch whose SQL matches. */
  const interrupted = (matches: RegExp, intruder: () => Promise<unknown>, times = 1) => {
    let left = times;
    let attempts = 0;
    const tap = tapped(db, async (sql) => {
      if (!sql.some((statement) => matches.test(statement))) return;
      attempts++;
      if (left-- > 0) await intruder();
    });
    return { ...tap, attempts: () => attempts };
  };

  it('ranks both runs when one loses the race for the index', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    const bea = await join('bea', scoreOf(600), 2);
    await join('cyd', scoreOf(550), 3);
    const racing = interrupted(/^UPDATE rank_index/, () => submitRun(db, bea, runOf(scoreOf(450), 4)));
    expect(await submitRun(racing.db, ann, runOf(scoreOf(450), 5))).toBe('kept');
    expect(racing.attempts()).toBe(2);
    expect(await namesOf()).toEqual(['1 bea', '2 ann', '3 cyd']);
    expect((await viewOf(db, 'normal', ann)).you?.around.map((row) => `${row.rank} ${row.name}`)).toEqual(['1 bea', '2 ann', '3 cyd']);
    expect([await recordingOf(ann.id), await recordingOf(bea.id)]).toEqual([{ seq: 5, bytes: '1F8B05' }, { seq: 4, bytes: '1F8B04' }]);
    expect(await db.prepare("SELECT total, seq FROM rank_index WHERE board = 'normal'").first()).toEqual({ total: 3, seq: 5 });
  });

  it('answers busy and changes nothing when it loses three times', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    const bea = await join('bea', scoreOf(600), 2);
    let faster = 590;
    const racing = interrupted(/^UPDATE rank_index/, () => submitRun(db, bea, runOf(scoreOf(faster--), 4)), 3);
    expect(await submitRun(racing.db, ann, runOf(scoreOf(450), 5))).toBe('busy');
    expect(racing.attempts()).toBe(3);
    expect(await namesOf()).toEqual(['1 ann', '2 bea']);
    expect(await recordingOf(ann.id)).toEqual({ seq: 1, bytes: '1F8B01' });
    expect(await submitRun(db, ann, runOf(scoreOf(450), 6))).toBe('kept');
    expect(await namesOf()).toEqual(['1 ann', '2 bea']);
  });

  it('reads a rank again when a writer changes the chunk between its two reads', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    await join('bea', scoreOf(600), 2);
    const reading = interrupted(/FROM rank_chunk/, () => join('cyd', scoreOf(400), 3));
    expect((await viewOf(reading.db, 'normal', ann)).you?.around.map((row) => `${row.rank} ${row.name}`)).toEqual(['1 cyd', '2 ann', '3 bea']);
    expect(reading.attempts()).toBe(2);
    const paging = interrupted(/FROM rank_chunk/, () => join('dov', scoreOf(300), 4));
    expect((await pageOf(paging.db, 'normal', 1, 0)).rows.map((row) => `${row.rank} ${row.name}`)).toEqual(['2 cyd', '3 ann', '4 bea']);
  });

  it('reads again when a writer reorders a chunk and keeps its count and first run', async () => {
    await join('ann', scoreOf(400), 1);
    const bea = await join('bea', scoreOf(500), 2);
    const cyd = await join('cyd', scoreOf(600), 3);
    const ranked = ['1 ann', '2 cyd', '3 bea'];
    const reading = interrupted(/FROM rank_chunk/, () => submitRun(db, cyd, runOf(scoreOf(450), 4)));
    const view = await viewOf(reading.db, 'normal', bea);
    expect([view.top.map((row) => `${row.rank} ${row.name}`), view.you?.around.map((row) => `${row.rank} ${row.name}`)]).toEqual([ranked, ranked]);
    expect(reading.attempts()).toBe(2);
    const paging = interrupted(/\(score_key, seq\) >=/, () => submitRun(db, bea, runOf(scoreOf(420), 5)));
    expect((await pageOf(paging.db, 'normal', 1, 0)).rows.map((row) => `${row.rank} ${row.name}`)).toEqual(['2 bea', '3 cyd']);
    expect(paging.attempts()).toBe(2);
  });

  it('leaves a faster run that lands while a judged run is being removed', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    await join('bea', scoreOf(450), 2);
    const judged = await seqOf(ann.id);
    const racing = interrupted(/^UPDATE rank_index/, () => submitRun(db, ann, runOf(scoreOf(400), 3)));
    expect(await removeBest(racing.db, 'normal', ann.id, judged)).toBe('changed');
    expect(racing.attempts()).toBe(1);
    expect(await namesOf()).toEqual(['1 ann', '2 bea']);
    expect(await recordingOf(ann.id)).toEqual({ seq: 3, bytes: '1F8B03' });
  });

  it('refuses a run whose player is banned between its read and its write', async () => {
    const ann = await join('ann', scoreOf(500), 1);
    await join('bea', scoreOf(600), 2);
    const racing = interrupted(/^UPDATE rank_index/, () => ban(db, ann.id, 9));
    expect(await submitRun(racing.db, ann, runOf(scoreOf(400), 3))).toBe('banned');
    expect(racing.attempts()).toBe(1);
    expect(await namesOf()).toEqual(['1 bea']);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM recordings WHERE player_id = ?').bind(ann.id).first('n')).toBe(0);
  });

  it('keeps a first run that races another player for a name off the board', async () => {
    const racing = interrupted(/^UPDATE rank_index/, () => join('Ann', scoreOf(500), 1));
    expect(await addPlayerWithRun(racing.db, { ...claimantOf('ann'), keyHash: 'second' }, runOf(scoreOf(400), 2))).toBe('name-taken');
    expect(await namesOf()).toEqual(['1 Ann']);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM rank_chunk').first('n')).toBe(1);
  });
});
