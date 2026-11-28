import { spawnPlayer } from '../sim/player';
import { script, simulate, type Segment } from '../sim/testkit';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { Player } from '../sim/types';
import { TEST_ROOM, type World } from '../sim/world';
import { createAnimator } from './animator';
import type { Pose } from './pose';

export interface AnimatedStep {
  readonly player: Player;
  readonly pose: Pose;
}

/** Plays the segments from the world's spawn and animates every step. */
export function animate(segments: readonly Segment[], world: World = TEST_ROOM, blinkSeed = 1): AnimatedStep[] {
  const start = spawnPlayer(world);
  const frames = script(...segments);
  const trace = simulate(start, frames, world);
  const animator = createAnimator(blinkSeed, start, DEFAULT_TUNING);
  return trace.map((player, i) => {
    animator.step(trace[i - 1] ?? start, player, frames[i]!, DEFAULT_TUNING);
    return { player, pose: animator.pose() };
  });
}
