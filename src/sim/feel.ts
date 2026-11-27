import type { Tuning } from './tuning';
import { STEP_SECONDS } from './types';

export interface DerivedFeel {
  /** Height of a full held jump above the launch point, in tiles. */
  readonly apexTiles: number;
  readonly timeToApexSeconds: number;
  /** Distance from launch to landing on the launch height, at full run speed, in tiles. */
  readonly runningJumpReachTiles: number;
}

const MAX_AIR_STEPS = 100_000;

export function deriveFeel(tuning: Tuning): DerivedFeel {
  let vy = tuning.jumpVelocity;
  let y = 0;
  let apexTiles = 0;
  let apexStep = 0;
  let step = 0;
  while (step < MAX_AIR_STEPS) {
    const gravity = vy > 0 ? tuning.gravity : tuning.gravity * tuning.fallGravityMultiplier;
    vy = Math.max(vy - gravity * STEP_SECONDS, -tuning.maxFallSpeed);
    y += vy * STEP_SECONDS;
    step++;
    if (y > apexTiles) {
      apexTiles = y;
      apexStep = step;
    }
    if (y <= 0) break;
  }
  return {
    apexTiles,
    timeToApexSeconds: apexStep * STEP_SECONDS,
    runningJumpReachTiles: tuning.runSpeed * step * STEP_SECONDS,
  };
}
