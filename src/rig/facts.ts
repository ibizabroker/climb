import { isInputLocked } from '../sim/player';
import type { Tuning } from '../sim/tuning';
import type { InputFrame, Player, Side } from '../sim/types';

export type RigMotion =
  | { readonly kind: 'ground' }
  | { readonly kind: 'air'; /** Tiles fallen from the highest point of this fall. */ readonly fallTiles: number }
  | { readonly kind: 'wall' };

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
  readonly event: RigEvent | null;
}

function facingAfter(last: Side, previous: Player, current: Player, input: InputFrame, tuning: Tuning): Side {
  const { mode } = current;
  if (mode.kind === 'wallSlide') return mode.side;
  if (mode.kind === 'airborne' && mode.origin.via === 'wallJump' && mode.steps === 0) {
    return mode.origin.from === 1 ? -1 : 1;
  }
  if (input.move !== 0 && !isInputLocked(previous.mode, tuning)) return input.move;
  return last;
}

function eventOf(previous: Player, current: Player): RigEvent | null {
  const { mode } = current;
  if (mode.kind === 'airborne' && mode.steps === 0) {
    const jumped = mode.origin.via === 'jump' || mode.origin.via === 'wallJump';
    return jumped ? { kind: 'takeoff' } : null;
  }
  const wasOffGround = previous.mode.kind === 'airborne' || previous.mode.kind === 'wallSlide';
  if (mode.kind === 'grounded' && wasOffGround) {
    return { kind: 'land', impact: Math.max(0, -previous.vel.y) };
  }
  return null;
}

/**
 * Reads one step of the simulation for the rig: `current` is `previous` after `input`.
 * `lastFacing` is the facing of the step before, which holds while the input is neutral.
 */
export function readFacts(
  lastFacing: Side,
  previous: Player,
  current: Player,
  input: InputFrame,
  tuning: Tuning,
): RigFacts {
  const facing = facingAfter(lastFacing, previous, current, input, tuning);
  const { mode, pos, vel } = current;
  const event = eventOf(previous, current);
  switch (mode.kind) {
    case 'grounded':
      return { facing, forward: vel.x * facing, rise: 0, motion: { kind: 'ground' }, event };
    case 'airborne':
      return {
        facing,
        forward: vel.x * facing,
        rise: vel.y,
        motion: { kind: 'air', fallTiles: mode.fallFrom - pos.y },
        event,
      };
    case 'wallSlide':
      return { facing, forward: 0, rise: vel.y, motion: { kind: 'wall' }, event };
    case 'dead':
      return {
        facing,
        forward: 0,
        rise: -tuning.maxFallSpeed,
        motion: { kind: 'air', fallTiles: Number.POSITIVE_INFINITY },
        event,
      };
  }
}
