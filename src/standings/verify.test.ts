import { describe, expect, it } from 'vitest';
import type { FrameRow } from '../sim/replay-frames';
import { chainFits, SIM_VERSION, type RunChain, type Score } from './contract';
import { BIOME_1_DEATH, firstSteps, linkedGamerChain, linkedNormalChain, replayDigest, ROUTE } from './fixtures';
import { verdictOf, verifyRun } from './verify';

const IDLE: FrameRow = [1, 0, 0, 0, 0, 0];
const broken = { ok: false, reason: 'broken-chain' };
const unfinished = { ok: false, reason: 'unfinished' };
const chain = (mode: RunChain['mode'], first: readonly FrameRow[], ...rest: RunChain['rest']): RunChain => ({ mode, first, rest });

const NORMAL_SCORE: Score = { splits: [12 + 1 + 15_095 + 10_608, 120 + 31_175, 200 + 47_376], deaths: 1, collectibles: 2 };
const GAMER_SCORE: Score = { splits: [24_546, 120 + 31_175, 199 + 47_376], deaths: 1, collectibles: 0 };

/** A whole run replays about 100,000 steps, which a busy CI runner takes past the default 5 s over. */
const WHOLE_RUN_MS = 20_000;

describe('a whole run', () => {
  it('scores a Normal run across a Restart, two Continues, two gates and a death, as the game counts it and claims it', () => {
    // Biome 1: 12 steps, the Restart's own step, the route to e-crown:0, then the secrets route from that save.
    // Biome 2: 120 steps before leaving, then the route from the arrival save. Biome 3: 200 steps to die and respawn.
    const { verdict, digest } = replayDigest(linkedNormalChain(), Infinity, NORMAL_SCORE);
    expect(verdict).toEqual({ ok: true, score: NORMAL_SCORE });
    expect({ sim: SIM_VERSION, digest }, 'the replay changed: the coordinator raises SIM_VERSION, then pin the new digest here').toEqual({
      sim: 1,
      digest: '47576:4024920fedcba986:4086a00000000000:4020000000000000:0000000000000000',
    });
  }, WHOLE_RUN_MS);

  it("scores a Gamer run in slices, keeping the steps of the try a Restart or a death ended above Biome 1", () => {
    // The respawn step itself starts the new try at 0, so a death keeps 199 of its 200 steps.
    const { verdict } = replayDigest(linkedGamerChain(), 997, GAMER_SCORE);
    expect(verdict).toEqual({ ok: true, score: GAMER_SCORE });
  }, WHOLE_RUN_MS);
});

describe('advance', () => {
  const part = chain('normal', firstSteps(ROUTE.biome1, 3_000), { link: 'restart', frames: firstSteps(ROUTE.biome1, 500) });

  it('ends a replay in one-step slices on the same verdict and the same run, to the bit, as in one call', () => {
    expect(replayDigest(part, 1)).toEqual(replayDigest(part));
  });

  it('answers null until the last step, and the same verdict from then on', () => {
    const verification = verifyRun(part);
    expect(verification.advance(0)).toBeNull();
    expect(verification.advance(3_499)).toBeNull();
    const verdict = verification.advance(1);
    expect(verdict).toEqual(unfinished);
    expect(verification.advance(5)).toBe(verdict);
  });
});

describe('a chain the game could not have recorded', () => {
  it('is broken when a frame follows the finish, or anything but a gate does', () => {
    expect(verdictOf(chain('normal', [...ROUTE.biome1, IDLE]))).toEqual(broken);
    expect(verdictOf(chain('normal', ROUTE.biome1, { link: 'restart', frames: [] }))).toEqual(broken);
  });

  it('is broken at a gate before the finish', () => {
    expect(verdictOf(chain('normal', firstSteps(ROUTE.biome1, 100), { link: 'gate', frames: ROUTE.biome2 }))).toEqual(broken);
  });

  it('continues in Biome 1 only from a lit lantern, and never in Gamer', () => {
    const continued = (mode: RunChain['mode'], steps: number) => verdictOf(chain(mode, firstSteps(ROUTE.biome1, steps), { link: 'continue', frames: [IDLE] }));
    expect(continued('normal', 15)).toEqual(broken);
    expect(continued('normal', 16)).toEqual(unfinished);
    expect(continued('gamer', 16)).toEqual(broken);
  });

  it('is broken by a Gamer death or Restart in Biome 1, which begin the climb again', () => {
    expect(verdictOf(chain('normal', BIOME_1_DEATH))).toEqual(unfinished);
    expect(verdictOf(chain('gamer', BIOME_1_DEATH))).toEqual(broken);
    expect(verdictOf(chain('gamer', [IDLE], { link: 'restart', frames: [IDLE] }))).toEqual(broken);
  });

  it('is broken by a row of no whole steps, and never throws', () => {
    for (const steps of [0, -1, 1.5, Number.NaN, Infinity]) expect(verdictOf(chain('normal', [[steps, 0, 0, 0, 0, 0]]))).toEqual(broken);
  });
});

it('is unfinished when the chain ends before the crown', () => {
  expect(verdictOf(chain('normal', []))).toEqual(unfinished);
  expect(verdictOf(chain('gamer', firstSteps(ROUTE.biome1, 100)))).toEqual(unfinished);
});

describe('a chain held to its claim', () => {
  it('fits an honest chain: a Normal Restart counts a step the chain lacks, and a Gamer respawn holds one the clock skips', () => {
    expect(chainFits(linkedNormalChain(), NORMAL_SCORE)).toBe(true);
    expect(chainFits(linkedGamerChain(), GAMER_SCORE)).toBe(true);
    expect(chainFits(linkedGamerChain(), { ...GAMER_SCORE, deaths: 0 })).toBe(false);
  });

  it('does not fit a chain longer than its claim, and stops a replay that passes a claimed split', () => {
    const endless = chain('normal', [[Number.MAX_SAFE_INTEGER, 0, 0, 0, 0, 0]]);
    const claimed = { splits: [1, 1, 1] as const, deaths: 0, collectibles: 0 };
    expect(chainFits(endless, claimed)).toBe(false);
    expect(verifyRun(endless, claimed).advance(10)).toEqual({ ok: false, reason: 'past-claim' });
  });
});
