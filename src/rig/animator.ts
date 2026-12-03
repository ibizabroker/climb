import type { Tuning } from '../sim/tuning';
import { IDLE_FRAME, type InputFrame, type Player, type Side } from '../sim/types';
import { readFacts } from './facts';
import type { Pose } from './pose';
import { createRig } from './rig';

export interface Animator {
  /** The pose of the latest step. */
  readonly pose: () => Pose;
  /** Follows one simulation step: `current` is `previous` after `input`, and `gliding` is whether that step glided. */
  readonly step: (previous: Player, current: Player, input: InputFrame, tuning: Tuning, gliding?: boolean) => void;
}

/**
 * Animates Umbo from `start`, facing right. It only reads players, so it cannot change a run.
 * Start a new one on every spawn: the same seed and the same steps then give the same poses.
 */
export function createAnimator(blinkSeed: number, start: Player, tuning: Tuning): Animator {
  const rig = createRig(blinkSeed);
  let facing: Side = 1;
  let pose = rig.step(readFacts(facing, start, start, IDLE_FRAME, tuning), tuning);
  return {
    pose: () => pose,
    step(previous, current, input, tuning, gliding) {
      const facts = readFacts(facing, previous, current, input, tuning, gliding);
      facing = facts.facing;
      pose = rig.step(facts, tuning);
    },
  };
}
