import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SIM_VERSION, type Board, type RunChain, type RunUpload, type Score, type Verdict } from '../../src/standings/contract.js';
import type { FrameRow } from '../../src/sim/replay-frames.js';
import { migrate, openDatabase } from './db.js';
import { handleStandings, type Standings } from './handler.js';
import { DEFAULT_LIMITS } from './limits.js';

export type Outcome = 'match' | 'slow-by-one' | 'unfinished' | 'throws';

/** A run's id in the moves of one-step rows, its bits, so the chain stays far shorter than any claim a test makes. */
const rowsOf = (id: number): FrameRow[] => [...id.toString(2)].map((bit) => [1, bit === '1' ? 1 : 0, 0, 0, 0, 0]);
export const idOf = (chain: RunChain): number => parseInt(chain.first.map((row) => (row[1] === 1 ? '1' : '0')).join(''), 2);

/**
 * A server on a temporary database, with a fake verifier. Each run built by `runOf` has a first row of its own, and the
 * fake finds the run's outcome by that row's step count, so a test says what the replay will answer.
 */
export async function testServer(overrides: Partial<Standings> = {}) {
  const db = openDatabase(`file:${join(mkdtempSync(join(tmpdir(), 'umbo-srv-')), 's.db')}`);
  await migrate(db);
  const plans = new Map<number, { score: Score; outcome: Outcome }>();
  const replayed: number[] = [];
  const work: Promise<unknown>[] = [];
  let clock = 1_000_000;
  let nonce = 1000;

  const standings: Standings = {
    db,
    pepper: 'test-pepper',
    limits: DEFAULT_LIMITS,
    now: () => clock,
    waitUntil: (promise) => void work.push(promise),
    timeoutMs: 60_000,
    sliceSteps: 2,
    maxAttempts: 3,
    verify: (chain: RunChain) => {
      const id = idOf(chain);
      const plan = plans.get(id);
      let slices = 0;
      return {
        advance: () => {
          if (!plan) throw new Error('unplanned chain');
          if (slices++ < 2) return null;
          replayed.push(id);
          if (plan.outcome === 'throws') throw new Error('verifier broke');
          const verdict: Verdict =
            plan.outcome === 'unfinished'
              ? { ok: false, reason: 'unfinished' }
              : { ok: true, score: plan.outcome === 'match' ? plan.score : { ...plan.score, splits: [plan.score.splits[0] + 1, plan.score.splits[1], plan.score.splits[2]] } };
          return verdict;
        },
      };
    },
    ...overrides,
  };

  const runOf = (total: number, options: { deaths?: number; collectibles?: number; mode?: Board; outcome?: Outcome } = {}): RunUpload => {
    const score: Score = { splits: [total - 2, 1, 1], deaths: options.deaths ?? 0, collectibles: options.collectibles ?? 0 };
    const id = nonce++;
    plans.set(id, { score, outcome: options.outcome ?? 'match' });
    return { v: 1, sim: SIM_VERSION, claimed: score, chain: { mode: options.mode ?? 'normal', first: rowsOf(id), rest: [] } };
  };

  const url = (query: Record<string, string>) => `http://local/api/standings?${new URLSearchParams(query)}`;
  const send = (request: Request) => handleStandings(request, standings);

  return {
    db,
    standings,
    runOf,
    replayed,
    advance: (ms: number) => void (clock += ms),
    /** Waits for every background check so far. */
    drain: async () => void (await Promise.all(work.splice(0))),
    get: (query: Record<string, string>, key?: string, ip = '1.1.1.1') =>
      send(new Request(url(query), { headers: { ...(key ? { 'x-umbo-key': key } : {}), 'x-forwarded-for': ip } })),
    post: (body: unknown, options: { zip?: boolean; ip?: string } = {}) =>
      send(
        new Request('http://local/api/standings', {
          method: 'POST',
          headers: { 'x-forwarded-for': options.ip ?? '1.1.1.1' },
          body: options.zip ? gzipSync(JSON.stringify(body)) : JSON.stringify(body),
        }),
      ),
    submit: (key: string, name: string, run: RunUpload, ip?: string) => send(new Request('http://local/api/standings', { method: 'POST', headers: { 'x-forwarded-for': ip ?? '1.1.1.1' }, body: JSON.stringify({ op: 'submit', key, name, device: 'desktop', run }) })),
  };
}

export type TestServer = Awaited<ReturnType<typeof testServer>>;
