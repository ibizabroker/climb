import type { SystemStep } from './run-types';
import { touchesBase } from './triggers';

/** The first touch of a crown shrine finishes the biome. The run goes on, and the time stays. */
export const stepCrown: SystemStep = (run, { world }) => {
  if (run.finishedAt !== null) return run;
  const reached = world.entities.shrines.some((shrine) => shrine.kind === 'crown' && touchesBase(run.player, shrine.base));
  return reached ? { ...run, finishedAt: run.step } : run;
};
