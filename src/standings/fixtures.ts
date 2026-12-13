import biome1 from '../../scripts/replays/biome-1-clear.json';
import crownSecrets from '../../scripts/replays/biome-1-e-crown-secrets.json';
import biome2 from '../../scripts/replays/biome-2-clear.json';
import biome3 from '../../scripts/replays/biome-3-clear.json';
import { encodeFrames, parseFrameRows, type FrameRow } from '../sim/replay-frames';
import type { RunState } from '../sim/run-types';
import type { RunChain, Score, Verdict } from './contract';
import { replayChain } from './verify';

/** The first `steps` steps of `rows`, the last row cut short where it runs past them. */
export function firstSteps(rows: readonly FrameRow[], steps: number): FrameRow[] {
  const cut: FrameRow[] = [];
  let left = steps;
  for (const [count, ...input] of rows) {
    if (left <= 0) break;
    cut.push([Math.min(count, left), ...input]);
    left -= count;
  }
  return cut;
}

const rowsOf = (replay: { readonly frames: unknown }): FrameRow[] => encodeFrames(parseFrameRows(replay.frames));

/**
 * The route replays in `scripts/replays/`, each from its biome's spawn up to the step that finishes the biome under
 * `DEFAULT_TUNING`. Biome 1's and 2's replays stand on after their finish, and a recording ends there.
 */
export const ROUTE = {
  biome1: firstSteps(rowsOf(biome1), 24_546),
  biome2: firstSteps(rowsOf(biome2), 31_175),
  biome3: firstSteps(rowsOf(biome3), 47_376),
};

/** The route lights `a-floor:0` on its 16th step. A Restart before it respawns at the spawn, where the route begins. */
export const RESTART_AT = 12;
/** The route, from the spawn, lights `e-crown:0` on this step, and a save is written there. */
export const E_CROWN_LIT = 15_095;
/** `biome-1-e-crown-secrets` from `e-crown:0` finishes Biome 1 here, with two seeds. */
export const SECRETS_FINISH = 10_608;
/** Biome 2's route lights no lantern this early, so Continue reads the arrival save and starts at the spawn. */
export const BIOME_2_LEFT_AT = 120;

const press = (move: -1 | 0 | 1, steps: number): FrameRow[] => [
  [1, move, 1, 1, 0, 0],
  [steps - 1, move, 1, 0, 0, 0],
];

/** From Biome 1's route at step 1,500, a jump to the left lands in thorns on the 57th step. */
export const BIOME_1_DEATH: readonly FrameRow[] = [...firstSteps(ROUTE.biome1, 1_500), ...press(-1, 30), [27, -1, 0, 0, 0, 0]];

/** From Biome 3's spawn, hopping left meets the shadow on step 152. The fade ends and the run respawns on step 200. */
const BIOME_3_DEATH: readonly FrameRow[] = [
  ...[0, 1, 2].flatMap((): FrameRow[] => [...press(-1, 20), [20, -1, 0, 0, 0, 0]]),
  ...press(-1, 20),
  [12, -1, 0, 0, 0, 0],
  [48, 0, 0, 0, 0, 0],
];

/** The three route replays joined by gates. */
export const normalChain = (): RunChain => ({
  mode: 'normal',
  first: ROUTE.biome1,
  rest: [
    { link: 'gate', frames: ROUTE.biome2 },
    { link: 'gate', frames: ROUTE.biome3 },
  ],
});

/** The same inputs in Gamer: the routes never die, and Gamer starts each biome at its spawn as Normal does. */
export const gamerChain = (): RunChain => ({ ...normalChain(), mode: 'gamer' });

/**
 * A Normal run with every link: a Restart near the bottom, a Continue at `e-crown:0` that takes the secrets route to
 * the gate, a Continue in Biome 2 from the arrival save, and a death in Biome 3.
 */
export const linkedNormalChain = (): RunChain => ({
  mode: 'normal',
  first: firstSteps(ROUTE.biome1, RESTART_AT),
  rest: [
    { link: 'restart', frames: firstSteps(ROUTE.biome1, E_CROWN_LIT) },
    { link: 'continue', frames: firstSteps(rowsOf(crownSecrets), SECRETS_FINISH) },
    { link: 'gate', frames: firstSteps(ROUTE.biome2, BIOME_2_LEFT_AT) },
    { link: 'continue', frames: ROUTE.biome2 },
    { link: 'gate', frames: [...BIOME_3_DEATH, ...ROUTE.biome3] },
  ],
});

/** A Gamer run with a Restart in Biome 2 and a death in Biome 3, both of which keep the clock. */
export const linkedGamerChain = (): RunChain => ({
  mode: 'gamer',
  first: ROUTE.biome1,
  rest: [
    { link: 'gate', frames: firstSteps(ROUTE.biome2, BIOME_2_LEFT_AT) },
    { link: 'restart', frames: ROUTE.biome2 },
    { link: 'gate', frames: [...BIOME_3_DEATH, ...ROUTE.biome3] },
  ],
});

/** Every whole chain above, by name. */
export const WHOLE_CHAINS: Readonly<Record<string, () => RunChain>> = {
  normal: normalChain,
  gamer: gamerChain,
  'linked-normal': linkedNormalChain,
  'linked-gamer': linkedGamerChain,
};

const floatBits = new DataView(new ArrayBuffer(8));

/** The run's step and the bits of the player's position and velocity, so two runs match here only when they end equal to the bit. */
export function runDigest(run: RunState): string {
  const { pos, vel } = run.player;
  const bits = [pos.x, pos.y, vel.x, vel.y].map((value) => {
    floatBits.setFloat64(0, value);
    return floatBits.getBigUint64(0).toString(16).padStart(16, '0');
  });
  return [run.step, ...bits].join(':');
}

/** A chain's verdict and the digest of the run it ends on, replayed in slices of `slice` steps. */
export function replayDigest(chain: RunChain, slice = Infinity, claimed?: Score): { readonly verdict: Verdict; readonly digest: string } {
  const replaying = replayChain(chain, claimed);
  let verdict = replaying.advance(slice);
  while (!verdict) verdict = replaying.advance(slice);
  return { verdict, digest: runDigest(replaying.run()) };
}
