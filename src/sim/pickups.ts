import { stateAt, withStateAt, type SystemStep } from './run-types.js';
import { touchesTile } from './triggers.js';

/** Takes each seed the player touches. A taken seed stays taken through a death. */
export const stepPickups: SystemStep = (run, { world }) => {
  let taken = run.taken;
  for (const seed of world.entities.seeds) {
    if (!stateAt(taken, seed.index) && touchesTile(run.player, seed.pos)) taken = withStateAt(taken, seed.index, true);
  }
  return taken === run.taken ? run : { ...run, taken };
};
