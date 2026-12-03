import type { SystemStep } from './run-types';

/** The most sparks a run carries. */
export const SPARK_SLOTS = 1;

/**
 * Takes each spark the body touches while a slot is free. Spending a spark on a dormant lantern belongs to
 * `stepLanterns`, the one system that writes `lit` and the checkpoint. A gamer run takes none. For now it returns the
 * run as it is.
 */
export const stepSparks: SystemStep = (run) => run;
