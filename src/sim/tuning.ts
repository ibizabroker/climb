import { STEP_HZ } from './types.js';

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
  readonly dashSpeed: number;
  readonly dashMs: number;
  /** From the start of one dash to the earliest start of the next. */
  readonly dashCooldownMs: number;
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
  // The Umbo spec's dash, which src/rig/facts.test.ts holds these to.
  dashSpeed: 22,
  dashMs: 180,
  dashCooldownMs: 250,
};

interface TuningRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const TUNING_RANGES: Readonly<Record<keyof Tuning, TuningRange>> = {
  runAcceleration: { min: 10, max: 300, step: 1 },
  runSpeed: { min: 2, max: 20, step: 0.1 },
  airControl: { min: 0, max: 1.5, step: 0.01 },
  gravity: { min: 10, max: 150, step: 0.5 },
  fallGravityMultiplier: { min: 0.5, max: 4, step: 0.05 },
  maxFallSpeed: { min: 5, max: 60, step: 0.5 },
  jumpVelocity: { min: 5, max: 40, step: 0.1 },
  jumpCutMultiplier: { min: 0, max: 1, step: 0.01 },
  coyoteMs: { min: 0, max: 300, step: 1 },
  jumpBufferMs: { min: 0, max: 300, step: 1 },
  wallSlideSpeed: { min: 0.5, max: 15, step: 0.1 },
  wallJumpVelocityX: { min: 0, max: 25, step: 0.1 },
  wallJumpVelocityY: { min: 0, max: 40, step: 0.1 },
  wallJumpLockMs: { min: 0, max: 500, step: 1 },
  cornerCorrection: { min: 0, max: 0.5, step: 0.01 },
  dashSpeed: { min: 5, max: 60, step: 0.5 },
  dashMs: { min: 20, max: 500, step: 1 },
  // At least one step, so every dash raises the cooldown and reports itself.
  dashCooldownMs: { min: 10, max: 1000, step: 1 },
};

/** False for NaN and infinities too. */
export function inTuningRange(key: keyof Tuning, value: unknown): value is number {
  const { min, max } = TUNING_RANGES[key];
  return typeof value === 'number' && value >= min && value <= max;
}

export function msToSteps(ms: number): number {
  return Math.round((ms * STEP_HZ) / 1000);
}
