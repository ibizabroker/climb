import type { SystemStep } from './run-types';

/** Tiles per second that a zone of wind moves an airborne body the way it blows. */
export const WIND_DRIFT = 5;

/**
 * Moves an airborne body whose centre is inside a zone of `world.entities.winds` by `side * WIND_DRIFT * dt`, against
 * the solids. A grounded, wall-sliding or dashing body stays where it is, so the dash answers a headwind. For now it
 * returns the run as it is.
 */
export const stepWind: SystemStep = (run) => run;
