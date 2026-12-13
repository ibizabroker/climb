import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrate, openDatabase } from './db';

describe('migrate', () => {
  it('builds the schema once and leaves a current database alone', async () => {
    const db = openDatabase(`file:${join(mkdtempSync(join(tmpdir(), 'umbo-db-')), 'a.db')}`);
    await migrate(db);
    await db.execute("INSERT INTO players (name, name_key, key_hash, created_at) VALUES ('Ann', 'ann', 'h', 1)");
    await migrate(db);
    expect((await db.execute('SELECT COUNT(*) FROM players')).rows[0]?.[0]).toBe(1);
  });

  it('never gives a new player the id of one that was deleted', async () => {
    const db = openDatabase(`file:${join(mkdtempSync(join(tmpdir(), 'umbo-db-')), 'c.db')}`);
    await migrate(db);
    const add = async (name: string) =>
      Number((await db.execute({ sql: 'INSERT INTO players (name, name_key, key_hash, created_at) VALUES (?, ?, ?, 1) RETURNING id', args: [name, name, name] })).rows[0]?.[0]);
    const first = await add('ann');
    await db.execute({ sql: 'DELETE FROM players WHERE id = ?', args: [first] });
    expect(await add('bea')).not.toBe(first);
  });

  it('keeps one confirmed and one checking row for each player and board', async () => {
    const db = openDatabase(`file:${join(mkdtempSync(join(tmpdir(), 'umbo-db-')), 'b.db')}`);
    await migrate(db);
    await db.execute("INSERT INTO players (name, name_key, key_hash, created_at) VALUES ('Ann', 'ann', 'h', 1)");
    const insert = (state: string) =>
      db.execute({
        sql: `INSERT INTO runs (player_id, board, state, split1, split2, split3, total, deaths, collectibles, device, sim, submitted_at, check_started_at, recording)
              VALUES (1, 'normal', ?, 1, 1, 1, 3, 0, 0, 'desktop', 1, 1, 1, '{}')`,
        args: [state],
      });
    await insert('confirmed');
    await insert('checking');
    await expect(insert('confirmed')).rejects.toThrow();
    await expect(insert('checking')).rejects.toThrow();
  });
});
