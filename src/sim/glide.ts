import type { RunState } from './run-types.js';
import type { Tuning } from './tuning.js';
import type { InputFrame } from './types.js';

/** What gliding scales `maxFallSpeed` by. */
export const GLIDE_FALL = 0.3;

/**
 * Whether the step that begins in `run` with `input` glides: the run holds glide, jump is held, and the body is
 * airborne and not rising. A wall slide and a dash are not glides.
 */
export function isGliding(run: RunState, input: InputFrame): boolean {
  const { mode, vel } = run.player;
  return run.powers.glide && input.jumpHeld && mode.kind === 'airborne' && vel.y <= 0;
}

/**
 * The tuning for a step that begins in `run` with `input`: `maxFallSpeed` scaled by `GLIDE_FALL` on a step that
 * glides, and `tuning` itself on every other, so a step that does not glide allocates nothing. Only the fall is
 * slowed. A glide adds no height.
 */
export function glideTuning(tuning: Tuning, run: RunState, input: InputFrame): Tuning {
  return isGliding(run, input) ? { ...tuning, maxFallSpeed: tuning.maxFallSpeed * GLIDE_FALL } : tuning;
}
