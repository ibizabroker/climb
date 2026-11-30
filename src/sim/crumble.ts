import type { CrumblerState, SystemStep } from './run-types';

export function isCrumblerSolid(state: CrumblerState): boolean {
  return state.kind !== 'gone';
}

/** Shakes, drops, and regrows the crumblers. None changes yet. */
export const stepCrumblers: SystemStep = (run) => run;
