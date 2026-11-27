import { msToSteps } from '../sim/tuning';

export const FADE_OUT_STEPS = msToSteps(400);
export const FADE_IN_STEPS = msToSteps(200);

/**
 * Where the screen fade stands. After a death the screen fades to black over
 * `FADE_OUT_STEPS`, the player respawns, and the screen fades back in.
 */
export interface Fade {
  readonly phase: 'clear' | 'out' | 'in';
  /** Steps spent in the current phase. */
  readonly steps: number;
}

export const CLEAR: Fade = { phase: 'clear', steps: 0 };

export interface FadeStep {
  readonly fade: Fade;
  /** True on the step the screen is fully black, when the player moves back to spawn. */
  readonly respawn: boolean;
}

export function stepFade(fade: Fade, dead: boolean): FadeStep {
  switch (fade.phase) {
    case 'clear':
      return { fade: dead ? { phase: 'out', steps: 1 } : CLEAR, respawn: false };
    case 'out':
      return fade.steps >= FADE_OUT_STEPS
        ? { fade: { phase: 'in', steps: 0 }, respawn: true }
        : { fade: { phase: 'out', steps: fade.steps + 1 }, respawn: false };
    case 'in':
      return {
        fade: fade.steps + 1 >= FADE_IN_STEPS ? CLEAR : { phase: 'in', steps: fade.steps + 1 },
        respawn: false,
      };
  }
}

/** Black overlay opacity from 0 to 1. */
export function fadeOpacity(fade: Fade): number {
  switch (fade.phase) {
    case 'clear':
      return 0;
    case 'out':
      return Math.min(1, fade.steps / FADE_OUT_STEPS);
    case 'in':
      return 1 - fade.steps / FADE_IN_STEPS;
  }
}
