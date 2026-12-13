import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrate, openDatabase } from './db';
import { exhausted, hit } from './limits';

const limit = { bucket: 'ip:a', windowS: 60, max: 2 };

async function fresh() {
  const db = openDatabase(`file:${join(mkdtempSync(join(tmpdir(), 'umbo-limits-')), 'l.db')}`);
  await migrate(db);
  return db;
}

describe('hit', () => {
  it('lets the first hits through and then says when the next window opens', async () => {
    const db = await fresh();
    const at = 120_000 + 15_000;
    expect(await hit(db, limit, at)).toBeNull();
    expect(await hit(db, limit, at)).toBeNull();
    expect(await hit(db, limit, at)).toBe(45);
  });

  it('opens a new window, counts each bucket on its own and drops windows that ended', async () => {
    const db = await fresh();
    for (let i = 0; i < 3; i++) await hit(db, limit, 120_000);
    expect(await hit(db, limit, 180_000)).toBeNull();
    expect(await hit(db, { ...limit, bucket: 'ip:b' }, 120_000)).toBeNull();
    await hit(db, { ...limit, bucket: 'ip:c' }, 10_000_000);
    expect((await db.execute('SELECT COUNT(*) FROM hits')).rows[0]?.[0]).toBe(1);
  });
});

describe('exhausted', () => {
  it('answers what the next hit would, at every count', async () => {
    const db = await fresh();
    for (let i = 0; i <= limit.max + 1; i++) {
      const before = await exhausted(db, limit, 120_000);
      expect(await hit(db, limit, 120_000)).toBe(before);
    }
  });

  it('reads the count without adding to it', async () => {
    const db = await fresh();
    await hit(db, limit, 120_000);
    expect(await exhausted(db, limit, 120_000)).toBeNull();
    await hit(db, limit, 120_000);
    expect(await exhausted(db, limit, 120_000)).toBe(60);
    expect(await exhausted(db, limit, 120_000)).toBe(60);
  });
});
