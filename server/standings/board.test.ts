import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareScores, scoreSteps, type Score } from '../../src/standings/contract';
import { pageOf, viewOf } from './board';
import { migrate, openDatabase } from './db';

async function seeded() {
  const db = openDatabase(`file:${join(mkdtempSync(join(tmpdir(), 'umbo-board-')), 'b.db')}`);
  await migrate(db);
  let next = 0;
  const add = async (name: string, score: Score, state = 'confirmed', at = 1000 + next) => {
    const id = ++next;
    await db.execute({ sql: 'INSERT INTO players (id, name, name_key, key_hash, created_at) VALUES (?, ?, ?, ?, 1)', args: [id, name, name.toLowerCase(), `h${id}`] });
    await db.execute({
      sql: `INSERT INTO runs (player_id, board, state, split1, split2, split3, total, deaths, collectibles, device, sim, submitted_at, check_started_at, recording)
            VALUES (?, 'normal', ?, ?, ?, ?, ?, ?, ?, 'desktop', 1, ?, 1, '{}')`,
      args: [id, state, score.splits[0], score.splits[1], score.splits[2], scoreSteps(score), score.deaths, score.collectibles, at],
    });
    return id;
  };
  return { db, add };
}

const score = (total: number, deaths = 0, collectibles = 0): Score => ({ splits: [total - 2, 1, 1], deaths, collectibles });

describe('the board order', () => {
  it('ranks like compareScores, then by the earlier submission', async () => {
    const { db, add } = await seeded();
    const entries: [string, Score, number][] = [
      ['slow', score(900), 1],
      ['dead', score(500, 3, 9), 2],
      ['clean', score(500, 1, 2), 3],
      ['rich', score(500, 1, 7), 4],
      ['rich2', score(500, 1, 7), 5],
      ['fast', score(400, 9, 0), 6],
    ];
    for (const [name, s, at] of entries) await add(name, s, 'confirmed', at);
    const names = (await pageOf(db, 'normal', 0, 0)).rows.map((row) => row.name);
    expect(names).toEqual(['fast', 'rich', 'rich2', 'clean', 'dead', 'slow']);
    const expected = [...entries].sort((a, b) => compareScores(a[1], b[1]) || a[2] - b[2]).map(([name]) => name);
    expect(names).toEqual(expected);
  });
});

describe('what a viewer sees', () => {
  it('hides other players\' checking rows and shows the viewer their own in place of their confirmed one', async () => {
    const { db, add } = await seeded();
    const me = await add('me', score(700));
    await add('rival', score(300), 'checking');
    await add('other', score(800));
    await db.execute({
      sql: `INSERT INTO runs (player_id, board, state, split1, split2, split3, total, deaths, collectibles, device, sim, submitted_at, check_started_at, recording)
            VALUES (?, 'normal', 'checking', 1, 1, 1, 600, 0, 0, 'desktop', 1, 9, 1, '{}')`,
      args: [me],
    });
    const asMe = await pageOf(db, 'normal', 0, me);
    expect(asMe.rows.map((row) => [row.name, row.mine])).toEqual([['me', 'checking'], ['other', undefined]]);
    expect((await pageOf(db, 'normal', 0, 0)).rows.map((row) => row.name)).toEqual(['me', 'other']);
    expect((await pageOf(db, 'normal', 0, 0)).rows[0]?.score.splits.reduce((a, b) => a + b)).toBe(700);
  });

  it('gives the top three, and the player with two neighbours each side', async () => {
    const { db, add } = await seeded();
    const ids: number[] = [];
    for (let i = 1; i <= 9; i++) ids.push(await add(`p${i}`, score(100 + i)));
    const view = await viewOf(db, 'normal', { id: ids[5]!, name: 'p6' as never });
    expect(view.count).toBe(9);
    expect(view.top.map((row) => row.name)).toEqual(['p1', 'p2', 'p3']);
    expect(view.you?.around.map((row) => row.rank)).toEqual([4, 5, 6, 7, 8]);
    expect(view.you?.around[2]?.mine).toBe('confirmed');
    expect(view.you?.latest).toBe('none');
  });

  it('cuts the neighbours at the ends and shows no row for a player with none on the board', async () => {
    const { db, add } = await seeded();
    const first = await add('first', score(100));
    await add('second', score(200));
    expect((await viewOf(db, 'normal', { id: first, name: 'first' as never })).you?.around.map((row) => row.rank)).toEqual([1, 2]);
    expect((await viewOf(db, 'gamer', { id: first, name: 'first' as never })).you?.around).toEqual([]);
    expect((await viewOf(db, 'normal', null)).you).toBeNull();
  });

  it('pages in batches of 50 from the offset', async () => {
    const { db, add } = await seeded();
    for (let i = 1; i <= 60; i++) await add(`p${i}`, score(100 + i));
    const page = await pageOf(db, 'normal', 50, 0);
    expect(page).toMatchObject({ count: 60, from: 50 });
    expect(page.rows.map((row) => row.rank)).toEqual([51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
    expect((await pageOf(db, 'normal', 0, 0)).rows).toHaveLength(50);
  });
});
