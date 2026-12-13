import type { Crumbler } from '../level/entities.js';
import { overlapsSolid, touchedAt } from './collide.js';
import { PLAYER_BODY } from './player.js';
import { stateAt, withStateAt, type CrumblerState, type SystemStep } from './run-types.js';
import { msToSteps } from './tuning.js';
import type { Player } from './types.js';

/** A crumbler holds for this long once the player stands or wall-slides on it, then falls. */
export const SHAKE_STEPS = msToSteps(450);
/** A fallen crumbler returns this long after it fell, once the player is clear of it. */
export const GONE_STEPS = msToSteps(3000);

const STANDING: CrumblerState = { kind: 'standing' };
const SHAKING_FROM_START: CrumblerState = { kind: 'shaking', steps: 0 };

export function isCrumblerSolid(state: CrumblerState): boolean {
  return state.kind !== 'gone';
}

/** Whether the player stands or ground-dashes on the crumbler, wall-slides against it, or jumped or wall jumped off it this step. A player in the air or air-dashing past it does not count. */
function isBearingOn(player: Player, { rect }: Crumbler): boolean {
  const { below, left, right } = touchedAt(player, PLAYER_BODY, [rect]);
  return below || left || right;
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
