import type { SystemStep } from './run-types';

/** The most sparks a run carries. */
export const SPARK_SLOTS = 1;

/** Sparks carried, 0 to `SPARK_SLOTS`. Only `sparkCount` makes one, so a run never holds another count. */
export type SparkCount = number & { readonly __sparks: true };

/** Throws a RangeError on anything but a whole number from 0 to `SPARK_SLOTS`. */
export function sparkCount(n: number): SparkCount {
  if (!Number.isSafeInteger(n) || n < 0 || n > SPARK_SLOTS) throw new RangeError(`${n} sparks is not a whole number from 0 to ${SPARK_SLOTS}`);
  return n as SparkCount;
}

export const NO_SPARKS = sparkCount(0);

/**
 * Takes each spark the body touches while a slot is free. It never spends one. `stepLanterns` spends a carried spark
 * on a dormant lantern, as the one system that writes `lit` and the checkpoint. It runs first, so a spark taken on the
 * step the body touches a dormant lantern lights it on the next step. With one spark, two dormant lanterns touched on
 * one step light only the first in index order. A gamer run takes none. For now it returns the run as it is.
 */
export const stepSparks: SystemStep = (run) => run;
