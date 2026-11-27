import { PLAYER_BODY } from './player';
import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from './tuning';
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

const SKY_MARGIN_TILES = 0.5;

/**
 * Open column a player standing on the top row needs above it to keep the
 * whole body in the column: a full jump, then a wall jump off the column wall
 * at its apex, plus the body and a margin.
 */
export function skyAboveTop(tuning: Tuning): number {
  const jump = deriveFeel(tuning).apexTiles;
  const wallJump = deriveFeel({ ...tuning, jumpVelocity: tuning.wallJumpVelocityY }).apexTiles;
  return jump + wallJump + PLAYER_BODY.height + SKY_MARGIN_TILES;
}

/** The in-range tuning that jumps highest: the fastest launches under the weakest gravity. */
export const TALLEST_TUNING: Tuning = {
  ...DEFAULT_TUNING,
  jumpVelocity: TUNING_RANGES.jumpVelocity.max,
  wallJumpVelocityY: TUNING_RANGES.wallJumpVelocityY.max,
  gravity: TUNING_RANGES.gravity.min,
};

/** The sky TALLEST_TUNING needs, so the column walls close it for any tuning. */
export const TALLEST_SKY_TILES = skyAboveTop(TALLEST_TUNING);
