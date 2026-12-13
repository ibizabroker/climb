import type { Client } from '@libsql/client';
import { needsReplay, type RunChain, type Score } from '../../src/standings/contract.js';
import type { Verification } from '../../src/standings/verify.js';
import * as store from './store.js';

/** Replays a chain against its claim. The real one is `verifyRun` from `src/standings/verify.ts`, and a test passes a fake. */
export type Verifier = (chain: RunChain, claimed: Score) => Verification;

export interface Checking {
  readonly db: Client;
  readonly verify: Verifier;
  readonly now: () => number;
  /** How long a check may run before another request takes it over. */
  readonly timeoutMs: number;
  /** Steps replayed between two yields to other requests. */
  readonly sliceSteps: number;
  /** A run whose check has failed this many times is rejected, so none stays checking forever. */
  readonly maxAttempts: number;
}

const sameScore = (a: Score, b: Score): boolean =>
  a.deaths === b.deaths && a.collectibles === b.collectibles && a.splits.every((steps, index) => steps === b.splits[index]);

const yieldToOthers = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Replays a run in the background and settles it: confirmed with the verifier's score when the replay matches the
 * claim in every field, and removed otherwise. A claim of `REPLAY_BELOW_STEPS` or more is confirmed unreplayed. Does nothing when another check has the run, or it is already settled.
 * A replay of any length is safe: it runs in slices, it beats while it works so no other request takes the run over,
 * and a run whose checks keep dying, as when the host stops a long one, is removed on the try after `maxAttempts`.
 */
export async function checkRun(checking: Checking, run: number): Promise<void> {
  const { db } = checking;
  const attempts = await store.claimCheck(db, run, checking.now(), checking.timeoutMs);
  if (attempts === null) return;
  if (attempts > checking.maxAttempts) return void (await store.reject(db, run));
  const pending = await store.checking(db, run);
  if (!pending) return;
  try {
    if (!needsReplay(pending.claimed)) return void (await store.confirm(db, run, pending.claimed, false));
    const verification = checking.verify(pending.chain, pending.claimed);
    let verdict = verification.advance(checking.sliceSteps);
    let beat = checking.now();
    while (!verdict) {
      if (checking.now() - beat >= checking.timeoutMs / 3) {
        beat = checking.now();
        await store.heartbeat(db, run, beat);
      }
      await yieldToOthers();
      verdict = verification.advance(checking.sliceSteps);
    }
    if (verdict.ok && sameScore(verdict.score, pending.claimed)) await store.confirm(db, run, verdict.score);
    else await store.reject(db, run);
  } catch (error) {
    if (attempts >= checking.maxAttempts) await store.reject(db, run);
    console.error(`standings: check of run ${run} failed (try ${attempts})`, error);
  }
}

/** Runs swept up by one request: enough to drain a backlog, few enough that one request does not take them all on. */
const SWEEP = 2;

/**
 * Starts again on runs, of any player, that went too long without a verdict: a check the host cut off, or one that never
 * began. Any request sweeps, so no run waits on its owner, and each try counts toward `maxAttempts`.
 */
export async function sweep(checking: Checking): Promise<void> {
  try {
    const ids = await store.stalled(checking.db, checking.now(), checking.timeoutMs, SWEEP);
    await Promise.all(ids.map((id) => checkRun(checking, id)));
  } catch (error) {
    console.error('standings: sweep failed', error);
  }
}
