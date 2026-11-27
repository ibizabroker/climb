import { STEP_HZ } from './types';

/** Speeds are tiles/s, accelerations tiles/s^2, and times milliseconds. */
export interface Tuning {
  /** Also the braking rate when the input is neutral or reversed. */
  readonly runAcceleration: number;
  readonly runSpeed: number;
  /** Multiplies `runAcceleration` while not grounded. */
  readonly airControl: number;
  readonly gravity: number;
  /** Multiplies `gravity` while not rising. */
  readonly fallGravityMultiplier: number;
  readonly maxFallSpeed: number;
  readonly jumpVelocity: number;
  /** With jump released, rise speed is capped at the launch speed times this. */
  readonly jumpCutMultiplier: number;
  readonly coyoteMs: number;
  readonly jumpBufferMs: number;
  readonly wallSlideSpeed: number;
  /** Away from the wall. */
  readonly wallJumpVelocityX: number;
  readonly wallJumpVelocityY: number;
  readonly wallJumpLockMs: number;
  /** Widest sideways nudge that slips a rising body past a ledge corner. */
  readonly cornerCorrection: number;
}

export const DEFAULT_TUNING: Tuning = {
  runAcceleration: 80,
  runSpeed: 8,
  airControl: 0.65,
  gravity: 48,
  fallGravityMultiplier: 1.5,
  maxFallSpeed: 20,
  jumpVelocity: 20,
  jumpCutMultiplier: 0.5,
  coyoteMs: 100,
  jumpBufferMs: 125,
  wallSlideSpeed: 3,
  wallJumpVelocityX: 9,
  wallJumpVelocityY: 17,
  wallJumpLockMs: 150,
  cornerCorrection: 0.25,
};

export function msToSteps(ms: number): number {
  return Math.round((ms * STEP_HZ) / 1000);
}
