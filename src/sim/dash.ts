import type { SystemStep } from './run-types';

/**
 * Runs before the player moves, so a dash press changes this step's move. It owns `facing`, `dash`, and
 * the dash shrine. Nothing dashes yet.
 */
export const stepDash: SystemStep = (run) => run;
