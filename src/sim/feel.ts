import type { Tuning } from './tuning';

export interface DerivedFeel {
  /** Height of a full held jump above the launch point, in tiles. */
  readonly apexTiles: number;
  readonly timeToApexSeconds: number;
  /** Horizontal distance of a full jump from launch to the launch height, at full run speed, in tiles. */
  readonly runningJumpReachTiles: number;
}

function timeToFall(height: number, tuning: Tuning): number {
  const fallGravity = tuning.gravity * tuning.fallGravityMultiplier;
  const capDistance = (tuning.maxFallSpeed * tuning.maxFallSpeed) / (2 * fallGravity);
  if (height <= capDistance) return Math.sqrt((2 * height) / fallGravity);
  return tuning.maxFallSpeed / fallGravity + (height - capDistance) / tuning.maxFallSpeed;
}

export function deriveFeel(tuning: Tuning): DerivedFeel {
  const apexTiles = (tuning.jumpVelocity * tuning.jumpVelocity) / (2 * tuning.gravity);
  const timeToApexSeconds = tuning.jumpVelocity / tuning.gravity;
  const airSeconds = timeToApexSeconds + timeToFall(apexTiles, tuning);
  return {
    apexTiles,
    timeToApexSeconds,
    runningJumpReachTiles: tuning.runSpeed * airSeconds,
  };
}
