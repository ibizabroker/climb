import type { SystemStep } from './run-types.js';
import { touchesReach } from './triggers.js';
import type { Rect } from './types.js';

/**
 * The gate as `drawnGate` in src/render/gate.ts draws it, in tiles from its base: two stalks that
 * lean into a pointed arch. A body that touches any of it finishes the biome.
 */
export const GATE_REACH: Rect = { left: -1.14, bottom: 0, right: 1.14, top: 2.85 };

/** The crown as `src/render/crown.ts` draws it, in tiles from its base: a ring of points about as tall as Umbo's chest. */
export const CROWN_REACH: Rect = { left: -0.85, bottom: 0, right: 0.85, top: 0.8 };

const REACH = { gate: GATE_REACH, crown: CROWN_REACH } as const;

/** The first touch of a gate or a crown finishes the biome. The run goes on, and the time stays. */
export const stepCrown: SystemStep = (run, { world }) => {
  if (run.finishedAt !== null) return run;
  const reached = world.entities.shrines.some((shrine) => shrine.kind !== 'power' && touchesReach(run.player, shrine.base, REACH[shrine.kind]));
  return reached ? { ...run, finishedAt: run.step } : run;
};
