import type { EntityIndex, Lantern } from '../level/entities';
import { NO_POWERS, stateAt, withStateAt, type PerEntity, type RunStart, type SystemStep } from './run-types';
import { touchesBase } from './triggers';
import type { World } from './world';

/** The lit lantern with the highest base, the lowest index among equals, or null when none is lit. */
function highestLit(lanterns: readonly Lantern[], lit: PerEntity<'lantern', boolean>): EntityIndex<'lantern'> | null {
  let best: Lantern | null = null;
  for (const lantern of lanterns) {
    if (stateAt(lit, lantern.index) && (best === null || lantern.base.y > best.base.y)) best = lantern;
  }
  return best?.index ?? null;
}

/**
 * Lights each lantern the player's body touches, and makes the highest lit one the checkpoint, so going back
 * down for a seed never costs progress. A hardcore run has no lanterns to light.
 */
export const stepLanterns: SystemStep = (run, { world }) => {
  if (run.mode !== 'normal') return run;
  const { lanterns } = world.entities;
  let { lit } = run;
  for (const lantern of lanterns) {
    if (!stateAt(lit, lantern.index) && touchesBase(run.player, lantern.base)) lit = withStateAt(lit, lantern.index, true);
  }
  return lit === run.lit ? run : { ...run, lit, checkpoint: highestLit(lanterns, lit) };
};

/**
 * Where a run begins when it starts at the lantern named `id`, with every power whose shrine lies below that
 * lantern already unlocked, as if the climb had passed them. Null when no lantern has the id.
 */
export function startAtLantern(world: World, id: string | null): Extract<RunStart, { readonly mode: 'normal' }> | null {
  const lantern = world.entities.lanterns.find((candidate) => candidate.id === id);
  if (!lantern) return null;
  let powers = NO_POWERS;
  for (const shrine of world.entities.shrines) {
    if (shrine.kind === 'power' && shrine.base.y < lantern.base.y) powers = { ...powers, [shrine.power]: true };
  }
  return { mode: 'normal', checkpoint: lantern.index, powers, taken: [] };
}
