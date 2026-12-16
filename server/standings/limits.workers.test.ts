import { beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { exhausted, hit } from './limits.js';
import { emptyDatabase, tapped } from './workers-support.js';

const limit = { bucket: 'submit:a', windowS: 3600, max: 2 };
const HOUR = 3_600_000;
let db: D1Database;

beforeEach(async () => {
  db = await emptyDatabase();
});

describe('hit', () => {
  it('lets the first hits through and then says when the next window opens', async () => {
    const at = 2 * HOUR + 900_000;
    expect(await hit(db, limit, at)).toBeNull();
    expect(await hit(db, limit, at)).toBeNull();
    expect(await hit(db, limit, at)).toBe(2700);
  });

  it('opens a new window, counts each bucket on its own and drops windows that ended', async () => {
    for (let i = 0; i < 3; i++) await hit(db, limit, 2 * HOUR);
    expect(await hit(db, limit, 3 * HOUR)).toBeNull();
    expect(await hit(db, { ...limit, bucket: 'submit:b' }, 3 * HOUR)).toBeNull();
    await hit(db, { ...limit, bucket: 'submit:c' }, 9 * HOUR);
    expect((await db.prepare('SELECT bucket FROM hits').all()).results).toEqual([{ bucket: 'submit:c' }]);
  });

  it('costs the same however many live windows the table holds', async () => {
    for (let i = 0; i < 40; i++) await hit(db, { ...limit, bucket: `submit:${i}` }, 2 * HOUR);
    const { db: counted, costOf } = tapped(db);
    const counting = await costOf(() => hit(counted, limit, 2 * HOUR + 1));
    expect(counting.read).toBeLessThanOrEqual(2);
    expect(counting.written).toBeLessThanOrEqual(1);
    const asking = await costOf(() => exhausted(counted, limit, 2 * HOUR + 1));
    expect(asking.read).toBeLessThanOrEqual(1);
    expect(asking.written).toBe(0);
  });
});

describe('exhausted', () => {
  it('answers what the next hit would, at every count', async () => {
    for (let i = 0; i <= limit.max + 1; i++) {
      const before = await exhausted(db, limit, 2 * HOUR);
      expect(await hit(db, limit, 2 * HOUR)).toBe(before);
    }
  });

  it('reads the count without adding to it', async () => {
    await hit(db, limit, 2 * HOUR);
    expect(await exhausted(db, limit, 2 * HOUR)).toBeNull();
    await hit(db, limit, 2 * HOUR);
    expect(await exhausted(db, limit, 2 * HOUR)).toBe(3600);
    expect(await exhausted(db, limit, 2 * HOUR)).toBe(3600);
  });
});
