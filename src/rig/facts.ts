import { isInputLocked } from '../sim/player';
import { msToSteps, type Tuning } from '../sim/tuning';
import type { InputFrame, Player, Side } from '../sim/types';

export type RigMotion =
  | { readonly kind: 'ground' }
  | { readonly kind: 'air'; /** Tiles fallen from the highest point of this fall. */ readonly fallTiles: number }
  | { readonly kind: 'glide' }
  | { readonly kind: 'wall' }
  | { readonly kind: 'dash' };

export type RigEvent =
  | { readonly kind: 'takeoff' }
  | { readonly kind: 'land'; /** Downward tiles per second on contact. */ readonly impact: number };

/** What the rig may know about one simulation step. Speeds are tiles per second. */
export interface RigFacts {
  readonly facing: Side;
  /** Horizontal speed toward `facing`. */
  readonly forward: number;
  /** Vertical speed, up positive. */
  readonly rise: number;
  readonly motion: RigMotion;
  /** In the order they happened. A jump buffered before a landing fires on the landing step: land, then takeoff. */
  readonly events: readonly RigEvent[];
}

/** The upright part of a sling's aim past which it is steep: 30 degrees off level. */
const STEEP_AIM = 0.5;

function facingAfter(last: Side, previous: Player, current: Player, input: InputFrame, tuning: Tuning): Side {
  const { mode } = current;
  if (mode.kind === 'wallSlide' || mode.kind === 'dash') return mode.side;
  if (mode.kind === 'airborne' && mode.origin.via === 'wallJump' && mode.steps === 0) {
    return mode.origin.from === 1 ? -1 : 1;
  }
  if (input.move !== 0 && !isInputLocked(previous.mode, tuning)) return input.move;
  return last;
}

/**
 * True when the body came down on ground this step. A jump launched off the air is a landing too, because the
 * simulation fires a buffered jump on the step that lands, unless it is the coyote jump from a ledge just left.
 */
function landed(previous: Player, current: Player, tuning: Tuning): boolean {
  const before = previous.mode;
  const { mode } = current;
  if (before.kind !== 'airborne' && before.kind !== 'wallSlide') return false;
  if (mode.kind === 'grounded') return true;
  if (mode.kind !== 'airborne' || mode.steps !== 0 || mode.origin.via !== 'jump') return false;
  const coyote = before.kind === 'airborne' && before.origin.via === 'ledge';
  return !(coyote && before.steps + 1 <= msToSteps(tuning.coyoteMs));
}

function eventsOf(previous: Player, current: Player, tuning: Tuning): RigEvent[] {
  const events: RigEvent[] = [];
  if (landed(previous, current, tuning)) events.push({ kind: 'land', impact: Math.max(0, -previous.vel.y) });
  const { mode } = current;
  if (mode.kind === 'airborne' && mode.steps === 0 && (mode.origin.via === 'jump' || mode.origin.via === 'wallJump')) {
    events.push({ kind: 'takeoff' });
  }
  return events;
}

/**
 * Reads one step of the simulation for the rig: `current` is `previous` after `input`.
 * `lastFacing` is the facing of the step before, which holds while the input is neutral. `gliding` is whether the
 * step glided, which two players cannot say because the power belongs to the run.
 */
export function readFacts(
  lastFacing: Side,
  previous: Player,
  current: Player,
  input: InputFrame,
  tuning: Tuning,
  gliding = false,
): RigFacts {
  const facing = facingAfter(lastFacing, previous, current, input, tuning);
  const { mode, pos, vel } = current;
  const events = eventsOf(previous, current, tuning);
  switch (mode.kind) {
    case 'grounded':
      return { facing, forward: vel.x * facing, rise: 0, motion: { kind: 'ground' }, events };
    case 'airborne':
      return {
        facing,
        forward: vel.x * facing,
        rise: vel.y,
        // A jump out of a glide rises on the step it fires, and that step is a takeoff, not a glide.
        motion: gliding && vel.y <= 0 ? { kind: 'glide' } : { kind: 'air', fallTiles: mode.fallFrom - pos.y },
        events,
      };
    case 'wallSlide':
      return { facing, forward: 0, rise: vel.y, motion: { kind: 'wall' }, events };
    case 'dash':
      // A steep sling takes the pose of a rise or a fall, because the dash pose leans into a level line.
      if (mode.aim && Math.abs(mode.aim.y) > STEEP_AIM) {
        return { facing, forward: vel.x * facing, rise: vel.y, motion: { kind: 'air', fallTiles: 0 }, events };
      }
      return { facing, forward: vel.x * facing, rise: 0, motion: { kind: 'dash' }, events };
    case 'dead':
      return {
        facing,
        forward: 0,
        rise: -tuning.maxFallSpeed,
        motion: { kind: 'air', fallTiles: Number.POSITIVE_INFINITY },
        events,
      };
  }
}
