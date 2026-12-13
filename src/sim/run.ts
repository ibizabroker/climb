import { stepCrown } from './crown.js';
import { stepCrumblers } from './crumble.js';
import { refillOnLaunch, stepDash } from './dash.js';
import { glideTuning } from './glide.js';
import { stepHazards } from './hazards.js';
import { stepLanterns } from './lanterns.js';
import { stepPickups } from './pickups.js';
import { stepPlayer } from './player.js';
import { effectiveTuning, stepPotions } from './potions.js';
import { GAMER_START, startRun, type RunPhase, type RunState, type StepContext, type SystemStep } from './run-types.js';
import { activeWorld } from './solids.js';
import { stepShadow } from './shadow.js';
import { stepSparks } from './sparks.js';
import { msToSteps, type Tuning } from './tuning.js';
import type { InputFrame } from './types.js';
import { stepWind } from './wind.js';
import type { World } from './world.js';

/** The screen fades out for this long after a death, then the player respawns. */
export const DYING_STEPS = msToSteps(400);
/** The screen fades in for this long after a respawn. The player already moves. */
export const ARRIVING_STEPS = msToSteps(200);

const PLAYING: RunPhase = { kind: 'playing' };

/**
 * Each sees what the ones before it did in the same step, and none runs for a dead player.
 * The dash refill is first, so it sees a jump where the move launched it, and never Wisp's jump.
 * Wind is next, so every other system reads where the wind left the player.
 * Lanterns come before hazards, so a lantern touched on a step that a hazard kills is the respawn point.
 * A fall kills inside stepPlayer, before any of these run, so a lantern touched on that step is not.
 * Hazards come before the rest, so a player they kill shakes no crumbler and takes nothing.
 * Lanterns spend a carried spark on a dormant lantern, and sparks only pick one up. Sparks come after hazards, so a
 * player they kill takes no spark, as with a seed. They come after lanterns, so a spark taken on the step a dormant
 * lantern is touched lights it on the next step, and one spark lights only the first, in index order, of two touched on one step.
 * Pickups come before potions, so a potion's first step is the one after it was taken.
 * The crown is last, so the finish holds everything taken on its step.
 */
const SYSTEMS: readonly SystemStep[] = [
  refillOnLaunch,
  stepWind,
  stepLanterns,
  stepHazards,
  stepShadow,
  stepCrumblers,
  stepPickups,
  stepSparks,
  stepPotions,
  stepCrown,
];

/** A respawn is a fresh start from what a death keeps: lit lanterns, the checkpoint, powers, seeds, sparks, and the finish. Pause Restart does the same with no death. */
export function respawned(run: RunState, world: World): RunState {
  const phase: RunPhase = { kind: 'arriving', steps: 0 };
  if (run.mode === 'gamer') return { ...startRun(world, GAMER_START), phase };
  const fresh = startRun(world, { mode: 'normal', checkpoint: run.checkpoint, powers: run.powers, taken: [] });
  const { lit, taken, sparks, sparkTaken, finishedAt } = run;
  return { ...fresh, step: run.step + 1, phase, lit, taken, sparks, sparkTaken, finishedAt };
}

function phaseAfter(phase: Exclude<RunPhase, { kind: 'dying' }>, dead: boolean): RunPhase {
  if (dead) return { kind: 'dying', steps: 0 };
  if (phase.kind === 'playing') return phase;
  return phase.steps + 1 < ARRIVING_STEPS ? { kind: 'arriving', steps: phase.steps + 1 } : PLAYING;
}

/**
 * Advances the run by one fixed step. The result depends only on the four arguments, so a replay, a save,
 * and live play all share this one function.
 *
 * The order inside a step is fixed. The potion changes the tuning first, because every part of the step reads it. The
 * glide changes only this step's move, because it lasts only while jump is held. Wisp, which looks past this step,
 * asks the glide itself whether the look ahead floats.
 * The dash reads the input next, because a dash press changes this step's move. The player then moves
 * against the solids that stand as the step begins. The systems in `SYSTEMS` follow and read where the
 * player ended up. The phase is last, because a death on this step starts the fade on this step.
 *
 * Under the fade out nothing moves. The respawn at its end resets everything a death does not keep.
 */
export function stepRun(run: RunState, input: InputFrame, world: World, tuning: Tuning): RunState {
  const { phase } = run;
  if (phase.kind === 'dying') {
    if (phase.steps + 1 >= DYING_STEPS) return respawned(run, world);
    return { ...run, step: run.step + 1, phase: { kind: 'dying', steps: phase.steps + 1 } };
  }

  const step: StepContext = { before: run, input, world, tuning: effectiveTuning(tuning, run.potion) };
  const dashed = stepDash(run, step);
  const player = stepPlayer(dashed.player, input, activeWorld(dashed, world), glideTuning(step.tuning, run, input));
  let next: RunState = { ...dashed, step: run.step + 1, player };
  for (const system of SYSTEMS) {
    if (next.player.mode.kind === 'dead') break;
    next = system(next, step);
  }
  const after = phaseAfter(phase, next.player.mode.kind === 'dead');
  return after === phase ? next : { ...next, phase: after };
}
