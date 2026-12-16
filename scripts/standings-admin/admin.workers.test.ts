import { beforeAll, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { gzipChain } from '../../src/standings/client.js';
import { PAGE_SIZE, type Board, type Score } from '../../src/standings/contract.js';
import { normalChain } from '../../src/standings/fixtures.js';
import { verdictOf } from '../../src/standings/verify.js';
import { pageOf } from '../../server/standings/board.js';
import { CHUNK_MAX } from '../../server/standings/rank.js';
import { addPlayerWithRun, playerByKeyHash, submitRun } from '../../server/standings/store.js';
import { claimantOf, emptyDatabase, runOf, scoreOf } from '../../server/standings/workers-support.js';
import { localDb, scriptedIo } from './admin-support.js';
import { ban } from './ban.js';
import { check, MAX_REPLAY_STEPS, type Judge, type LastCheck } from './check.js';
import { removeRun } from './boards.js';
import { metered, type AdminDb } from './db.js';
import { prune } from './prune.js';
import { rebuildBoards } from './rebuild.js';
import { removeFailures } from './remove.js';
import { judgeRecording } from './replay.js';
import { status } from './status.js';
import { run } from './cli.js';

let d1: D1Database;
const admin = () => localDb(d1);

const PASS = 0;
const FAKE = 1;
/** A stand-in recording of three bytes whose last byte says whether the filler run is honest. Only the real chain is replayed. */
const judge: Judge = (recording, claimed, board) => (recording.length === 3 ? Promise.resolve(recording[2] === PASS ? { ok: true } : { ok: false, reason: 'stand-in fake' }) : judgeRecording(recording, claimed, board));

const FILLERS = CHUNK_MAX + 90;
const fillerName = (n: number): string => `filler${n}`;
const isFake = (n: number): boolean => n % 7 === 3;
const bytesOf = (tag: number) => new Uint8Array([0x1f, 0x8b, tag]);

async function join(name: string, score: Score, recording: Uint8Array, n: number, board: Board = 'normal'): Promise<void> {
  const run = { ...runOf(score, n, board), recording };
  expect(await addPlayerWithRun(d1, claimantOf(name), run)).toBe('kept');
}

const bestNames = async (board: Board): Promise<string[]> => (await d1.prepare('SELECT name FROM best WHERE board = ? ORDER BY score_key, seq').bind(board).all<{ name: string }>()).results.map((row) => row.name);
const count = async (sql: string, ...params: unknown[]): Promise<number> => Number(await d1.prepare(sql).bind(...params).first('n'));

/** The index and the stored runs agree: every page lists the runs in order, with the ranks they hold. */
async function ranksAreExact(board: Board): Promise<void> {
  const expected = await bestNames(board);
  const seen: string[] = [];
  for (let from = 0; from < expected.length; from += PAGE_SIZE) {
    const page = await pageOf(d1, board, from, 0);
    expect(page.count).toBe(expected.length);
    expect(page.rows.map((row) => row.rank)).toEqual(page.rows.map((_, at) => from + 1 + at));
    seen.push(...page.rows.map((row) => row.name));
  }
  expect(seen).toEqual(expected);
  const chunkRows = await count('SELECT COUNT(*) AS n FROM rank_chunk WHERE board = ?', board);
  expect(chunkRows).toBe(JSON.parse((await d1.prepare('SELECT chunks FROM rank_index WHERE board = ?').bind(board).first<string>('chunks'))!).length);
}

/** Each chunk the index names has its row, so a reader finds the whole board. */
async function everyNamedChunkIsStored(board: Board): Promise<void> {
  const refs = JSON.parse((await d1.prepare('SELECT chunks FROM rank_index WHERE board = ?').bind(board).first<string>('chunks'))!) as number[][];
  expect(await count('SELECT COUNT(*) AS n FROM rank_chunk WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(refs.map((ref) => ref[3])))).toBe(refs.length);
}

describe('the admin commands on a local database', () => {
  let last: LastCheck;
  const real = verdictOf(normalChain());
  if (!real.ok) throw new Error('the fixture chain must replay');

  beforeAll(async () => {
    d1 = await emptyDatabase();
    const recording = new Uint8Array(await (await gzipChain(normalChain()))!.arrayBuffer());
    for (let n = 0; n < FILLERS; n++) await join(fillerName(n), scoreOf(5000 + ((n * 37) % 400), n % 3), bytesOf(isFake(n) ? FAKE : PASS), n);
    await join('realrun', real.score, recording, 900);
    await join('liar', { ...real.score, splits: [real.score.splits[0] - 5, real.score.splits[1], real.score.splits[2]] }, recording, 901);
    await join('gamerfake', scoreOf(6000), bytesOf(FAKE), 902, 'gamer');
  }, 120_000);

  it('check marks the real run and lists the fakes with a reason', async () => {
    const io = scriptedIo(true);
    last = await check(admin(), io, () => {}, judge);
    const fakes = Array.from({ length: FILLERS }, (_, n) => n).filter(isFake).map(fillerName);
    expect(last.failures.map((failure) => failure.name).sort()).toEqual([...fakes, 'gamerfake', 'liar'].sort());
    expect(last.failures.find((failure) => failure.name === 'liar')?.reason).toContain('more than the');
    expect(last.passed).toBe(FILLERS - fakes.length + 1);
    expect(await count("SELECT COUNT(*) AS n FROM best WHERE name = 'realrun' AND checked = 1")).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM best WHERE checked = 0')).toBe(fakes.length + 2);
  }, 60_000);

  it('check run again passes nothing new and finds the same fakes', async () => {
    const again = await check(admin(), scriptedIo(true), () => {}, judge);
    expect(again.passed).toBe(0);
    expect(again.failures.map((failure) => failure.name)).toEqual(last.failures.map((failure) => failure.name));
  });

  it('status counts rows, unchecked runs and the database size', async () => {
    const meter = metered(admin());
    const io = scriptedIo(true);
    await status(meter.db, io, () => meter.total().size);
    expect(io.lines.join('\n')).toContain(`normal         ${FILLERS + 2} runs, ${last.failures.length - 1} unchecked`);
    expect(io.lines.join('\n')).toContain('of 500 MB');
    expect(io.lines.join('\n')).not.toContain('run rebuild');
  });

  it('remove, after a no, changes nothing', async () => {
    const io = scriptedIo(false);
    await removeFailures(admin(), io, last);
    expect(io.lines.at(-1)).toBe('nothing removed.');
    expect(await bestNames('normal')).toHaveLength(FILLERS + 2);
  });

  it('remove leaves a run its player has beaten since the check, and takes the rest with ranks exact', async () => {
    const player = (await playerByKeyHash(d1, 'hash-filler3'))!;
    expect(await submitRun(d1, player, { ...runOf(scoreOf(4000), 5000), recording: bytesOf(FAKE) })).toBe('kept');
    const io = scriptedIo(true);
    await removeFailures(admin(), io, last);
    expect(io.lines.join('\n')).toContain('left filler3 (normal, player');
    const removed = last.failures.length - 1;
    expect(await bestNames('normal')).toHaveLength(FILLERS + 2 - (removed - 1));
    expect(await bestNames('normal')).toContain('filler3');
    expect(await bestNames('normal')).not.toContain('liar');
    expect(await bestNames('gamer')).toEqual([]);
    expect(await count('SELECT COUNT(*) AS n FROM recordings')).toBe(await count('SELECT COUNT(*) AS n FROM best'));
    await ranksAreExact('normal');
    await ranksAreExact('gamer');
  }, 60_000);

  it('remove run again finds nothing left to take', async () => {
    const before = await bestNames('normal');
    const io = scriptedIo(true);
    await removeFailures(admin(), io, last);
    expect(await bestNames('normal')).toEqual(before);
    await ranksAreExact('normal');
  });

  it('ban frees the name, and removes the runs, and refuses the player after', async () => {
    const io = scriptedIo(true);
    await ban(admin(), io, 'FILLER10', () => 1234);
    const row = await d1.prepare("SELECT id, name_key, banned_at FROM players WHERE name = 'filler10'").first<{ id: number; name_key: string; banned_at: number }>();
    expect(row).toMatchObject({ name_key: `banned:${row!.id}`, banned_at: 1234 });
    expect(await bestNames('normal')).not.toContain('filler10');
    expect(await addPlayerWithRun(d1, { ...claimantOf('filler10'), keyHash: 'hash-returning' }, runOf(scoreOf(5100), 7000))).toBe('kept');
    expect(await count('SELECT COUNT(*) AS n FROM players WHERE banned_at IS NOT NULL')).toBe(1);
    await ranksAreExact('normal');
  });

  it('ban run again by id finds the banned player and changes nothing more', async () => {
    const id = Number(await d1.prepare("SELECT id AS n FROM players WHERE name = 'filler12'").first('n'));
    expect(await ban(admin(), scriptedIo(true), 'filler12', () => 1)).toBe(true);
    const once = await count('SELECT COUNT(*) AS n FROM best');
    const byName = scriptedIo(true);
    expect(await ban(admin(), byName, 'filler12', () => 2)).toBe(false);
    expect(byName.lines).toEqual(['no player holds the name filler12. A ban frees the name, so name a banned player by id: ban #<id>.']);
    const io = scriptedIo(true);
    expect(await ban(admin(), io, `#${id}`, () => 2)).toBe(true);
    expect(io.lines[0]).toBe(`filler12 (player ${id}), already banned`);
    expect(await count('SELECT COUNT(*) AS n FROM best')).toBe(once);
    expect(await count('SELECT banned_at AS n FROM players WHERE name = ?', 'filler12')).toBe(1);
    await ranksAreExact('normal');
  });

  it('ban of an unknown name, or after a no, changes nothing', async () => {
    const io = scriptedIo(true);
    expect(await ban(admin(), io, 'nobody')).toBe(false);
    expect(await ban(admin(), io, '#999999')).toBe(false);
    expect(io.lines).toEqual(['no player holds the name nobody. A ban frees the name, so name a banned player by id: ban #<id>.', 'no player has id 999999.']);
    const names = await bestNames('normal');
    await ban(admin(), scriptedIo(false), 'filler11');
    expect(await bestNames('normal')).toEqual(names);
  });

  it('prune deletes the recordings of checked runs below the top and keeps the rest', async () => {
    const unchecked = await count('SELECT COUNT(*) AS n FROM recordings r JOIN best b ON b.player_id = r.player_id AND b.board = r.board WHERE b.checked = 0');
    const total = await count('SELECT COUNT(*) AS n FROM recordings');
    const io = scriptedIo(true);
    await prune(admin(), io, 100);
    const left = await count('SELECT COUNT(*) AS n FROM recordings');
    expect(left).toBeLessThan(total);
    expect(await count('SELECT COUNT(*) AS n FROM recordings r JOIN best b ON b.player_id = r.player_id AND b.board = r.board WHERE b.checked = 0')).toBe(unchecked);
    const outside = (await bestNames('normal')).length - 100;
    expect(await count("SELECT COUNT(*) AS n FROM recordings r JOIN best b ON b.player_id = r.player_id AND b.board = r.board WHERE b.checked = 1 AND r.board = 'normal'")).toBeLessThanOrEqual(100);
    expect(outside).toBeGreaterThan(0);
    await prune(admin(), scriptedIo(true), 100);
    expect(await count('SELECT COUNT(*) AS n FROM recordings')).toBe(left);
  });

  it('rebuild repairs a hand edit, keeps every run, and clears chunk rows no index names', async () => {
    const seq = Number(await d1.prepare("SELECT seq AS n FROM rank_index WHERE board = 'normal'").first('n'));
    await d1.batch([
      d1.prepare("UPDATE rank_index SET total = 0, chunks = '[]' WHERE board = 'normal'"),
      d1.prepare("INSERT INTO rank_chunk (id, board, keys) VALUES (77, 'normal', '[1,1]')"),
    ]);
    const before = scriptedIo(true);
    await status(admin(), before, () => null, true);
    expect(before.lines.join('\n')).toContain('run rebuild');
    const io = scriptedIo(true);
    await rebuildBoards(admin(), io);
    expect(io.lines.find((line) => line.startsWith('normal'))).toContain(`${(await bestNames('normal')).length} runs stored`);
    await ranksAreExact('normal');
    expect(await count('SELECT COUNT(*) AS n FROM rank_chunk WHERE id = 77')).toBe(0);
    expect(Number(await d1.prepare("SELECT seq AS n FROM rank_index WHERE board = 'normal'").first('n'))).toBeGreaterThanOrEqual(Math.max(seq, await count("SELECT MAX(seq) AS n FROM best WHERE board = 'normal'")));
    const after = scriptedIo(true);
    await status(admin(), after, () => null, true);
    expect(after.lines.join('\n')).not.toContain('run rebuild');
  });

  it('a removal that loses the index to a submission reads again, and leaves no stray chunk rows', async () => {
    const target = (await d1.prepare("SELECT player_id AS id, score_key AS key, seq FROM best WHERE board = 'normal' ORDER BY score_key, seq LIMIT 1 OFFSET 200").first<{ id: number; key: number; seq: number }>())!;
    const rival = (await playerByKeyHash(d1, 'hash-filler20'))!;
    let raced = false;
    const racing: AdminDb = {
      async run(sql, params) {
        if (!raced && sql.startsWith('UPDATE rank_index')) {
          raced = true;
          expect(await submitRun(d1, rival, { ...runOf(scoreOf(4500), 6000), recording: bytesOf(PASS) })).toBe('kept');
        }
        return admin().run(sql, params);
      },
    };
    expect(await removeRun(racing, { board: 'normal', playerId: target.id, key: target.key, seq: target.seq })).toBe('removed');
    expect(raced).toBe(true);
    expect(await count('SELECT COUNT(*) AS n FROM best WHERE player_id = ? AND board = ? AND seq = ?', target.id, 'normal', target.seq)).toBe(0);
    await ranksAreExact('normal');
  });

  /**
   * A database whose first index swap applies but answers 0 rows changed, and a player submits before the script reads
   * again. From then on, every chunk the index names must have its row before each statement the script sends.
   */
  const lostReplyThenSubmit = (rivalHash: string, tag: number): AdminDb => {
    let lost = false;
    return {
      async run(sql, params) {
        if (lost) await everyNamedChunkIsStored('normal');
        const result = await admin().run(sql, params);
        if (lost || !sql.startsWith('UPDATE rank_index')) return result;
        lost = true;
        const rival = (await playerByKeyHash(d1, rivalHash))!;
        expect(await submitRun(d1, rival, { ...runOf(scoreOf(4400 - tag), 6100 + tag), recording: bytesOf(PASS) })).toBe('kept');
        return { ...result, changes: 0 };
      },
    };
  };

  it('a removal whose reply is lost, with a submission after it, keeps every chunk the index names', async () => {
    const target = (await d1.prepare("SELECT player_id AS id, score_key AS key, seq FROM best WHERE board = 'normal' ORDER BY score_key, seq LIMIT 1 OFFSET 150").first<{ id: number; key: number; seq: number }>())!;
    expect(await removeRun(lostReplyThenSubmit('hash-filler21', 1), { board: 'normal', playerId: target.id, key: target.key, seq: target.seq })).toBe('removed');
    expect(await count('SELECT COUNT(*) AS n FROM best WHERE player_id = ? AND board = ? AND seq = ?', target.id, 'normal', target.seq)).toBe(0);
    await ranksAreExact('normal');
  });

  it('a rebuild whose reply is lost, with a submission after it, keeps every chunk the index names', async () => {
    await rebuildBoards(lostReplyThenSubmit('hash-filler22', 2), scriptedIo(true));
    expect(await bestNames('normal')).toContain('filler22');
    await ranksAreExact('normal');
  });

  it('check skips a claim longer than one replay may take, without fetching its recording', async () => {
    await join('slowpoke', scoreOf(MAX_REPLAY_STEPS + 1), bytesOf(PASS), 7100, 'gamer');
    const id = Number(await d1.prepare("SELECT id AS n FROM players WHERE name = 'slowpoke'").first('n'));
    const fetched: unknown[] = [];
    const watching: AdminDb = { run: (sql, params) => (sql.includes('substr(recording') && fetched.push(params?.[2]), admin().run(sql, params)) };
    const found = await check(watching, scriptedIo(true), () => {}, judge);
    expect(found.skipped).toEqual([{ board: 'gamer', playerId: id, name: 'slowpoke', reason: expect.stringContaining('longer than the 2 hours') }]);
    expect(fetched).not.toContain(id);
    expect(await count("SELECT checked AS n FROM best WHERE name = 'slowpoke'")).toBe(0);
  });

  it('check stopped by an API error has saved the failures it found', async () => {
    await join('cheat1', scoreOf(3000), bytesOf(FAKE), 7101, 'gamer');
    await join('cheat2', scoreOf(3001), bytesOf(FAKE), 7102, 'gamer');
    const saves: LastCheck[] = [];
    const failing: AdminDb = {
      run: (sql, params) => (sql.includes('substr(recording') && saves.at(-1)?.failures.length ? Promise.reject(new Error('D1 answered 500')) : admin().run(sql, params)),
    };
    await expect(check(failing, scriptedIo(true), (found) => void saves.push(found), judge)).rejects.toThrow('D1 answered 500');
    expect(saves.at(-1)?.failures.map((failure) => failure.name)).toEqual(['cheat1']);
  });

  it('an unknown command prints the usage without connecting, and a ban a board keeps refusing exits 1 naming the id', async () => {
    const noKeys = (): AdminDb => {
      throw new Error('missing in .env');
    };
    const usage = scriptedIo(true);
    expect(await run(['nonsense'], noKeys, usage, { load: () => null, save: () => {} })).toBe(1);
    expect(usage.lines[0]).toMatch(/^usage:/);
    const id = Number(await d1.prepare("SELECT id AS n FROM players WHERE name = 'filler14'").first('n'));
    const alwaysRaced: AdminDb = { run: async (sql, params) => (sql.startsWith('UPDATE rank_index') ? { rows: [], changes: 0, read: 0, written: 0, size: null } : admin().run(sql, params)) };
    const io = scriptedIo(true);
    expect(await run(['ban', 'filler14'], () => alwaysRaced, io, { load: () => null, save: () => {} })).toBe(1);
    expect(io.lines.join('\n')).toContain(`run ban #${id} again to finish`);
    expect(await run(['ban', `#${id}`], admin, scriptedIo(true), { load: () => null, save: () => {} })).toBe(0);
    await ranksAreExact('normal');
  });

  describe('rows D1 bills, for a board of about 600 runs', () => {
    const costOf = async (...argv: string[]): Promise<{ read: number; written: number }> => {
      const io = scriptedIo(true);
      await run(argv, admin, io, { load: () => null, save: () => {} });
      const [, read = 0, written = 0] = /rows read (\d+), rows written (\d+)/.exec(io.lines.at(-1)!)?.map(Number) ?? [];
      return { read, written };
    };

    it('a check reads each unchecked run twice and its recording once', async () => {
      const unchecked = await count('SELECT COUNT(*) AS n FROM best WHERE checked = 0');
      expect((await costOf('check')).read).toBeLessThanOrEqual(unchecked * 3 + 2);
    });

    it('a ban of a player with one run reads 14 rows and writes 8 at most, whatever the board holds', async () => {
      const cost = await costOf('ban', 'filler13');
      expect(cost.read).toBeLessThanOrEqual(14);
      expect(cost.written).toBeLessThanOrEqual(8);
    });

    it('a prune reads the index and one chunk of each board', async () => {
      expect((await costOf('prune')).read).toBeLessThanOrEqual(4);
    });

    it('a rebuild reads each run twice, a dozen rows more a board, and writes the chunks again', async () => {
      const cost = await costOf('rebuild');
      expect(cost.read).toBeLessThanOrEqual(2 * (await count('SELECT COUNT(*) AS n FROM best')) + 24);
      expect(cost.written).toBeLessThanOrEqual(12);
    });
  });
});
