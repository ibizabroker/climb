import type { RunState } from './run-types';
import type { Tuning } from './tuning';
import type { InputFrame } from './types';

/** What gliding scales `maxFallSpeed` by. */
export const GLIDE_FALL = 0.3;

/**
 * The tuning for a step that begins in `run` with `input`: `maxFallSpeed` scaled by `GLIDE_FALL` while the run holds
 * glide, jump is held, and the body is airborne and not rising. For now it returns `tuning` as it is.
 */
export const glideTuning: (tuning: Tuning, run: RunState, input: InputFrame) => Tuning = (tuning) => tuning;
