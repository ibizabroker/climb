import type { SystemStep } from './run-types';
import { touchesReach } from './triggers';
import type { Rect } from './types';

/**
 * The crown shrine as `drawnGate` in src/render/gate.ts draws it, in tiles from its base: a gate of two stalks that
 * lean into a pointed arch. A body that touches any of it finishes the biome.
 */
export const GATE_REACH: Rect = { left: -1.14, bottom: 0, right: 1.14, top: 2.85 };

/** The first touch of a crown shrine's gate finishes the biome. The run goes on, and the time stays. */
export const stepCrown: SystemStep = (run, { world }) => {
  if (run.finishedAt !== null) return run;
  const reached = world.entities.shrines.some((shrine) => shrine.kind === 'crown' && touchesReach(run.player, shrine.base, GATE_REACH));
  return reached ? { ...run, finishedAt: run.step } : run;
};
