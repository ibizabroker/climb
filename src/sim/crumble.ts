import type { Crumbler } from '../level/entities';
import { contactsAt, overlapsSolid } from './collide';
import { PLAYER_BODY } from './player';
import { stateAt, withStateAt, type CrumblerState, type SystemStep } from './run-types';
import { msToSteps } from './tuning';
import type { Player } from './types';

/** A crumbler holds for this long once the player stands or wall-slides on it, then falls. */
export const SHAKE_STEPS = msToSteps(450);
/** A fallen crumbler returns this long after it fell, once the player is clear of it. */
export const GONE_STEPS = msToSteps(3000);

const STANDING: CrumblerState = { kind: 'standing' };
const SHAKING_FROM_START: CrumblerState = { kind: 'shaking', steps: 0 };

export function isCrumblerSolid(state: CrumblerState): boolean {
  return state.kind !== 'gone';
}

/** Whether the player stands on the crumbler or wall-slides against its side. A player in the air or dashing past it does not count. */
function isBearingOn(player: Player, { rect }: Crumbler): boolean {
  const { mode } = player;
  if (mode.kind !== 'grounded' && mode.kind !== 'wallSlide') return false;
  const contacts = contactsAt(player.pos, PLAYER_BODY, [rect]);
  return mode.kind === 'grounded' ? contacts.below : mode.side === 1 ? contacts.right : contacts.left;
}

function advance(state: CrumblerState, crumbler: Crumbler, player: Player): CrumblerState {
  switch (state.kind) {
    case 'standing':
      return isBearingOn(player, crumbler) ? SHAKING_FROM_START : state;
    case 'shaking':
      return state.steps + 1 < SHAKE_STEPS ? { kind: 'shaking', steps: state.steps + 1 } : { kind: 'gone', steps: 0 };
    case 'gone': {
      if (state.steps + 1 < GONE_STEPS) return { kind: 'gone', steps: state.steps + 1 };
      if (overlapsSolid(player.pos, PLAYER_BODY, [crumbler.rect])) return state.steps === GONE_STEPS ? state : { kind: 'gone', steps: GONE_STEPS };
      return STANDING;
    }
  }
}

/**
 * Shakes, drops, and regrows the crumblers. The player stands on one as the step ends, so the step that lands
 * on it starts the shake, and it falls `SHAKE_STEPS` steps later. A fallen one that the player overlaps stays
 * gone, with its count held, until the player is out of it.
 */
export const stepCrumblers: SystemStep = (run, { world }) => {
  let crumblers = run.crumblers;
  for (const crumbler of world.entities.crumblers) {
    const was = stateAt(crumblers, crumbler.index);
    crumblers = withStateAt(crumblers, crumbler.index, advance(was, crumbler, run.player));
  }
  return crumblers === run.crumblers ? run : { ...run, crumblers };
};
