import type { EntityIndex, Lantern } from '../level/entities.js';
import { stateAt, withStateAt, type PerEntity, type RunStart, type SystemStep } from './run-types.js';
import { sparkCount } from './sparks.js';
import { touchesReach } from './triggers.js';
import type { Rect } from './types.js';
import type { World } from './world.js';

/**
 * The lantern as `drawnLantern` in src/render/lanterns.ts draws it, in tiles from its base: the stalk left of the base,
 * the arch over the top, and the pods hanging right of it. A body that touches any of it lights the lantern.
 */
export const LANTERN_REACH: Rect = { left: -0.95, bottom: 0, right: 1.45, top: 4 };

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
 * down for a seed never costs progress. A dormant lantern lights only while a spark is carried, and spends it, so of two
 * touched on one step with one spark the first in index order lights. A gamer run has no lanterns to light.
 */
export const stepLanterns: SystemStep = (run, { world }) => {
  if (run.mode !== 'normal') return run;
  const { lanterns } = world.entities;
  let { lit, sparks } = run;
  for (const lantern of lanterns) {
    if (stateAt(lit, lantern.index) || (lantern.dormant && sparks === 0)) continue;
    if (!touchesReach(run.player, lantern.base, LANTERN_REACH)) continue;
    lit = withStateAt(lit, lantern.index, true);
    if (lantern.dormant) sparks = sparkCount(sparks - 1);
  }
  return lit === run.lit ? run : { ...run, lit, sparks, checkpoint: highestLit(lanterns, lit) };
};

/**
 * Where a run begins when it starts at the lantern named `id`, with the world's entry powers and every power whose
 * shrine lies below that lantern already unlocked, as if the climb had passed them. Null when no lantern has the id.
 */
export function startAtLantern(world: World, id: string | null): Extract<RunStart, { readonly mode: 'normal' }> | null {
  const lantern = world.entities.lanterns.find((candidate) => candidate.id === id);
  if (!lantern) return null;
  let powers = world.entry;
  for (const shrine of world.entities.shrines) {
    if (shrine.kind === 'power' && shrine.base.y < lantern.base.y) powers = { ...powers, [shrine.power]: true };
  }
  return { mode: 'normal', checkpoint: lantern.index, powers, taken: [] };
}
