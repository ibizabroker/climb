import { stateAt, withStateAt, type SystemStep } from './run-types.js';
import { touchesTile } from './triggers.js';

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
 * Takes each spark the body touches while a slot is free, in index order. It never spends one. `stepLanterns` spends a
 * carried spark on a dormant lantern, as the one system that writes `lit` and the checkpoint. It runs first, so a spark
 * taken on the step the body touches a dormant lantern lights it on the next step. With one spark, two dormant lanterns
 * touched on one step light only the first in index order. A gamer run takes none.
 */
export const stepSparks: SystemStep = (run, { world }) => {
  if (run.mode !== 'normal' || run.sparks >= SPARK_SLOTS) return run;
  let { sparks, sparkTaken } = run;
  for (const spark of world.entities.sparks) {
    if (sparks >= SPARK_SLOTS) break;
    if (stateAt(sparkTaken, spark.index) || !touchesTile(run.player, spark.pos)) continue;
    sparkTaken = withStateAt(sparkTaken, spark.index, true);
    sparks = sparkCount(sparks + 1);
  }
  return sparkTaken === run.sparkTaken ? run : { ...run, sparks, sparkTaken };
};
