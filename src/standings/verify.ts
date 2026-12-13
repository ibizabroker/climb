import { loadWorld, WORLD_ABOVE, type WorldId } from '../level/worlds.js';
import type { FrameRow } from '../sim/replay-frames.js';
import { respawned, stepRun } from '../sim/run.js';
import { GAMER_START, NEW_CLIMB, startRun, type RunState } from '../sim/run-types.js';
import { DEFAULT_TUNING } from '../sim/tuning.js';
import type { InputFrame } from '../sim/types.js';
import type { World } from '../sim/world.js';
import { clockOutlivesDeath, LADDER } from '../store/climbs.js';
import { arrivalSave, parseSave, saveOf } from '../store/save.js';
import type { PieceLink, RejectReason, RunChain, Score, Verdict } from './contract.js';

/** A replay in progress, so a server can let other requests in between slices of it. */
export interface Verification {
  /** Replays up to `steps` more steps. Null while the chain has steps left, and the verdict from then on. */
  readonly advance: (steps: number) => Verdict | null;
}

/** A verification that also shows the run it has reached, for the determinism check. */
export interface Replaying extends Verification {
  readonly run: () => RunState;
}

const worlds = new Map<WorldId, World>();

/** Each biome is parsed once per process, and only when a chain reaches it. */
function worldFor(id: WorldId): World {
  let world = worlds.get(id);
  if (!world) {
    world = loadWorld(id);
    worlds.set(id, world);
  }
  return world;
}

/** Seeds in the whole climb: the most collectibles a run can hold. */
export const seedsInClimb = (): number => LADDER.reduce((sum, id) => sum + worldFor(id).entities.seeds.length, 0);

const inputOf = ([, move, jumpHeld, jumpPressed, dashHeld, dashPressed]: FrameRow): InputFrame => ({
  move,
  jumpHeld: jumpHeld === 1,
  jumpPressed: jumpPressed === 1,
  dashHeld: dashHeld === 1,
  dashPressed: dashPressed === 1,
});

const takenCount = (run: RunState): number => run.taken.reduce((sum, taken) => sum + (taken ? 1 : 0), 0);

/**
 * Replays a chain in the biomes as they are built, under `DEFAULT_TUNING`, from New Climb at the bottom of Biome 1.
 * It reads the chain's mode, its links and its frames and nothing else, and keeps no step but the last. The same
 * chain gives the same verdict in Node and in every browser. With `claimed`, the replay stops as soon as a biome's clock
 * passes the claimed split, so a chain far longer than its claim costs no more than the claim.
 */
export function verifyRun(chain: RunChain, claimed?: Score): Verification {
  return replayChain(chain, claimed);
}

/** `verifyRun`, with the run it has reached. The clock follows `src/main.ts`: see "The clock and the links" in the lanes brief. */
export function replayChain(chain: RunChain, claimed?: Score): Replaying {
  const { mode } = chain;
  const gamer = mode === 'gamer';
  const splits: number[] = [];
  let deaths = 0;
  let collectibles = 0;

  let worldId: WorldId = 'biome-1';
  let world = worldFor(worldId);
  let run: RunState = startRun(world, gamer ? GAMER_START : NEW_CLIMB);
  /** The claimed split of the biome being replayed: its clock may not pass it. */
  let limit = claimed?.splits[0] ?? Infinity;
  /** Steps of this biome's clock that `run.step` no longer holds: earlier sittings, and Gamer tries lost above Biome 1. */
  let offset = 0;
  let finished = false;
  /** The piece being replayed: 0 is `first`, and `n` is `rest[n - 1]`. */
  let piece = 0;
  let row = 0;
  let stepsInRow = 0;
  let input: InputFrame | null = null;
  let verdict: Verdict | null = null;

  const reject = (reason: RejectReason): Verdict => (verdict = { ok: false, reason });

  /** Starts the next piece's run from the last one, or rejects a link the game could not have made. */
  function follow(link: PieceLink): boolean {
    if (link === 'gate') {
      const above = WORLD_ABOVE[worldId];
      if (!finished || !above) return false;
      worldId = above;
      world = worldFor(above);
      limit = claimed?.splits[LADDER.indexOf(above)] ?? Infinity;
      run = startRun(world, gamer ? GAMER_START : NEW_CLIMB);
      offset = 0;
      finished = false;
      return true;
    }
    // Only a gate leaves a finished biome.
    if (finished) return false;
    if (link === 'restart') {
      if (gamer) {
        if (!clockOutlivesDeath(worldId)) return false;
        offset += run.step;
      }
      run = respawned(run, world);
      return true;
    }
    if (gamer) return false;
    // Above Biome 1, a climb that has lit no lantern in this biome continues from the spawn it arrived at.
    const save =
      saveOf(run, world, worldId, offset) ?? (clockOutlivesDeath(worldId) ? arrivalSave(world, worldId, {}, offset + run.step) : null);
    const resume = save && parseSave(JSON.stringify(save), world, worldId);
    if (!resume) return false;
    run = startRun(world, resume.start);
    offset = resume.steps;
    return true;
  }

  /** One step of the game's clock. False when the step breaks the chain. */
  function step(frame: InputFrame): boolean {
    if (finished) return false;
    const before = run;
    run = stepRun(before, frame, world, DEFAULT_TUNING);
    if (before.player.mode.kind !== 'dead' && run.player.mode.kind === 'dead') {
      if (gamer && !clockOutlivesDeath(worldId)) return false;
      deaths++;
    }
    if (gamer && before.phase.kind === 'dying' && run.phase.kind !== 'dying') offset += before.step;
    if (before.finishedAt === null && run.finishedAt !== null) {
      splits[LADDER.indexOf(worldId)] = offset + run.finishedAt;
      collectibles += takenCount(run);
      finished = true;
    }
    return true;
  }

  function advance(budget: number): Verdict | null {
    let left = budget;
    while (!verdict) {
      const frames = piece === 0 ? chain.first : chain.rest[piece - 1]?.frames;
      if (!frames) break;
      const current = frames[row];
      if (!current) {
        const next = chain.rest[piece++];
        row = 0;
        if (next && !follow(next.link)) reject('broken-chain');
        continue;
      }
      const count = current[0];
      if (!Number.isSafeInteger(count) || count < 1) return reject('broken-chain');
      if (left <= 0) return null;
      input ??= inputOf(current);
      if (!step(input)) return reject('broken-chain');
      if (offset + run.step > limit) return reject('past-claim');
      left--;
      if (++stepsInRow === count) {
        row++;
        stepsInRow = 0;
        input = null;
      }
    }
    if (verdict) return verdict;
    if (!finished || WORLD_ABOVE[worldId]) return reject('unfinished');
    const [biome1 = 0, biome2 = 0, biome3 = 0] = splits;
    return (verdict = { ok: true, score: { splits: [biome1, biome2, biome3], deaths, collectibles } });
  }

  return { advance, run: () => run };
}

/** The whole replay in one call. */
export function verdictOf(chain: RunChain, claimed?: Score): Verdict {
  const verification = verifyRun(chain, claimed);
  for (;;) {
    const verdict = verification.advance(Infinity);
    if (verdict) return verdict;
  }
}
