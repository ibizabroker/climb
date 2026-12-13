import type { HiddenPlatform, PotionKind } from '../level/entities.js';
import { isOnTop, moveAcross, moveAndCollide } from './collide.js';
import { glideTuning } from './glide.js';
import { inThorns } from './hazards.js';
import { PLAYER_BODY } from './player.js';
import {
  stateAt,
  withStateAt,
  type ActivePotion,
  type PotionSpotState,
  type RunState,
  type SystemStep,
} from './run-types.js';
import { activeWorld } from './solids.js';
import { touchesTile } from './triggers.js';
import { msToSteps, type Tuning } from './tuning.js';
import { STEP_SECONDS, type InputFrame, type Player, type Rect } from './types.js';
import { WIND_DRIFT, windAt } from './wind.js';
import type { World } from './world.js';

interface PotionRule {
  /** How long the effect lasts. Wisp also ends when its jump is used. */
  readonly steps: number;
  /** The tuning the player moves with while it lasts. Wisp and Lumen act elsewhere and leave it alone. */
  readonly tune?: (tuning: Tuning) => Tuning;
}

export const POTIONS: Readonly<Record<PotionKind, PotionRule>> = {
  feather: {
    steps: msToSteps(8000),
    tune: (t) => ({ ...t, gravity: t.gravity * 0.45, maxFallSpeed: t.maxFallSpeed * 0.5 }),
  },
  ember: { steps: msToSteps(6000), tune: (t) => ({ ...t, wallSlideSpeed: 0 }) },
  wisp: { steps: msToSteps(8000) },
  lumen: { steps: msToSteps(10000) },
};

/** A spot comes back this long after its potion's effect ends. */
export const SPOT_RETURN_STEPS = msToSteps(3000);

export function effectiveTuning(tuning: Tuning, potion: ActivePotion | null): Tuning {
  const tune = potion && POTIONS[potion.kind].tune;
  return tune ? tune(tuning) : tuning;
}

export function isHiddenSolid(run: RunState, platform: HiddenPlatform): boolean {
  if (platform.cracked) return !run.sick || !stateAt(run.sick.woken, platform.index);
  return run.potion?.kind === 'lumen' || stateAt(run.held, platform.index) || (run.sick !== undefined && stateAt(run.sick.woken, platform.index));
}

const READY: PotionSpotState = { kind: 'ready' };
const TAKEN: PotionSpotState = { kind: 'taken' };
const JUST_ENDED: PotionSpotState = { kind: 'returning', steps: 0 };

function mapSpots(run: RunState, world: World, next: (state: PotionSpotState) => PotionSpotState): RunState {
  let spots = run.potionSpots;
  for (const { index } of world.entities.potions) spots = withStateAt(spots, index, next(stateAt(spots, index)));
  return spots === run.potionSpots ? run : { ...run, potionSpots: spots };
}

/** Ends the active potion. Only its spot is taken, and that spot starts coming back. */
function ended(run: RunState, world: World): RunState {
  return { ...mapSpots(run, world, (state) => (state.kind === 'taken' ? JUST_ENDED : state)), potion: null };
}

function returning(run: RunState, world: World): RunState {
  return mapSpots(run, world, (state) => {
    if (state.kind !== 'returning') return state;
    return state.steps + 1 >= SPOT_RETURN_STEPS ? READY : { kind: 'returning', steps: state.steps + 1 };
  });
}

/**
 * Marks each hidden platform that was solid for this step's move and that the player's feet now rest on. It reads
 * contact, not the player's mode, so any mode that keeps the feet on a ledge holds it. Allocates nothing.
 */
function hold(run: RunState, before: RunState, world: World): RunState {
  if (before.potion?.kind !== 'lumen' && !run.held.includes(true)) return run;
  const { pos } = run.player;
  let held = run.held;
  for (const platform of world.entities.hidden) {
    held = withStateAt(held, platform.index, isOnTop(pos, PLAYER_BODY, platform.rect) && isHiddenSolid(before, platform));
  }
  return held === run.held ? run : { ...run, held };
}

/**
 * Whether a fall from where the player is lands within `steps`, so the buffered press becomes a ground jump. It falls
 * as `tuning` lets it, and drifts the body with the wind as `stepWind` does. A fall into thorns
 * does not land, because the thorns kill on the step the jump would fire. It ignores jump cut and steering, which a
 * buffer window this short barely feels.
 */
function landsWithin(steps: number, player: Player, tuning: Tuning, solids: readonly Rect[], world: World): boolean {
  const { winds, hazards } = world.entities;
  let { pos } = player;
  let vy = player.vel.y;
  for (let step = 0; step < steps; step++) {
    vy = Math.max(vy - (vy > 0 ? tuning.gravity : tuning.gravity * tuning.fallGravityMultiplier) * STEP_SECONDS, -tuning.maxFallSpeed);
    const moved = moveAndCollide(pos, PLAYER_BODY, { x: player.vel.x * STEP_SECONDS, y: vy * STEP_SECONDS }, solids, 0);
    const side = windAt(moved.pos, winds);
    pos = side === null ? moved.pos : moveAcross(moved.pos, PLAYER_BODY, side * WIND_DRIFT * STEP_SECONDS, solids);
    if (inThorns(pos, hazards)) return false;
    if (moved.contacts.below) return true;
  }
  return false;
}

/**
 * Whether this step decides the buffered press `age` steps old. Without the glide a hold changes nothing, so the press
 * step decides. With it, the step after the press decides, once a tap and a hold can be told apart. A press made in a
 * dash waits for the dash to end, and decides then only if still held, since the release ended it. A press on the
 * dash's last step decides on the step after, like any other. A press one step before a dash keeps Wisp, since the step
 * after it is a dash step and the buffer runs out before the dash ends.
 */
function decides(age: number, run: RunState, before: RunState, input: InputFrame): boolean {
  if (!run.powers.glide) return age === 0;
  return age === 1 || (age > 1 && before.player.mode.kind === 'dash' && input.jumpHeld);
}

/**
 * A press in the air that found nothing to jump from spends Wisp on a full jump from where the player is. A press
 * just above a floor is left to the jump buffer, so it becomes the ground jump it would be without Wisp and keeps it.
 * The step that decides looks at the steps the buffer has left, falling at glide speed if jump is held into a glide,
 * else at full speed, and the press is never decided again. A press made before Wisp was taken is not spent on it.
 */
function wispJump(run: RunState, before: RunState, input: InputFrame, tuning: Tuning, world: World): RunState {
  const { player } = run;
  const { mode } = player;
  const { potion } = run;
  if (potion?.kind !== 'wisp' || mode.kind !== 'airborne' || mode.bufferedJump === null) return run;
  if (!decides(mode.bufferedJump, run, before, input) || mode.bufferedJump > POTIONS.wisp.steps - potion.stepsLeft) return run;
  const left = msToSteps(tuning.jumpBufferMs) - mode.bufferedJump;
  if (landsWithin(left, player, glideTuning(tuning, run, input), activeWorld(run, world).solids, world)) return run;
  return {
    ...ended(run, world),
    player: {
      pos: player.pos,
      vel: { x: player.vel.x, y: tuning.jumpVelocity },
      mode: { kind: 'airborne', origin: { via: 'jump' }, steps: 0, bufferedJump: null, fallFrom: mode.fallFrom },
    },
  };
}

function countDown(run: RunState, world: World): RunState {
  const { potion } = run;
  if (!potion) return run;
  if (potion.stepsLeft <= 1) return ended(run, world);
  return { ...run, potion: { ...potion, stepsLeft: potion.stepsLeft - 1 } };
}

/** The first ready spot the player touches replaces the active potion. */
function take(run: RunState, world: World): RunState {
  const spot = world.entities.potions.find(
    ({ index, pos }) => stateAt(run.potionSpots, index).kind === 'ready' && touchesTile(run.player, pos),
  );
  if (!spot) return run;
  const replaced = run.potion ? ended(run, world) : run;
  return {
    ...replaced,
    potionSpots: withStateAt(replaced.potionSpots, spot.index, TAKEN),
    potion: { kind: spot.kind, stepsLeft: POTIONS[spot.kind].steps },
  };
}

/**
 * Takes the potion the player touches, counts the active one down, and returns spent spots.
 * Spots already coming back count first, so a spot spent on this step starts its 3 seconds at 0.
 * Wisp's jump comes before the count down, so a press on the potion's last step still jumps.
 */
export const stepPotions: SystemStep = (run, { before, input, tuning, world }) => {
  let next = hold(run, before, world);
  next = returning(next, world);
  next = wispJump(next, before, input, tuning, world);
  next = countDown(next, world);
  return take(next, world);
};
