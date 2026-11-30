import { ARRIVING_STEPS, DYING_STEPS } from '../sim/run';
import type { RunPhase } from '../sim/run-types';

/** How dark the curtain is. It reaches black on the last step of the fade out and is still black on the step that respawns. */
export function fadeOpacity(phase: RunPhase): number {
  switch (phase.kind) {
    case 'playing':
      return 0;
    case 'dying':
      return Math.min(1, (phase.steps + 1) / DYING_STEPS);
    case 'arriving':
      return 1 - phase.steps / ARRIVING_STEPS;
  }
}
