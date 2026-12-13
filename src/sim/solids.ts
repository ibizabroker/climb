import { isCrumblerSolid } from './crumble.js';
import { isHiddenSolid } from './potions.js';
import { stateAt, type RunState } from './run-types.js';
import type { Rect } from './types.js';
import type { World } from './world.js';

interface Active {
  readonly world: World;
  readonly solids: Rect[];
  /** The static solids lead the list and never change. */
  readonly fixed: number;
}

const actives = new WeakMap<World, Active>();

function activeOf(world: World): Active {
  let active = actives.get(world);
  if (!active) {
    const solids = [...world.solids];
    active = { world: { ...world, solids }, solids, fixed: solids.length };
    actives.set(world, active);
  }
  return active;
}

/** Appends to `out` the crumblers that have not fallen and the hidden platforms that are solid in `run`. */
function pushActive(run: RunState, world: World, out: Rect[]): void {
  for (const crumbler of world.entities.crumblers) {
    if (isCrumblerSolid(stateAt(run.crumblers, crumbler.index))) out.push(crumbler.rect);
  }
  for (const platform of world.entities.hidden) {
    if (isHiddenSolid(run, platform)) out.push(platform.rect);
  }
}

/**
 * `world` with the solids the player collides with in `run`: the static ones, each crumbler that has not
 * fallen, and each hidden platform that is solid. One list per world is refilled on every call, so a step
 * allocates nothing and the result holds only until the next call for the same world. Anything that is not
 * the step itself calls `activeWorldCopy`.
 */
export function activeWorld(run: RunState, world: World): World {
  const { crumblers, hidden } = world.entities;
  if (crumblers.length === 0 && hidden.length === 0) return world;
  const active = activeOf(world);
  active.solids.length = active.fixed;
  pushActive(run, world, active.solids);
  return active.world;
}

/** The same solids as `activeWorld`, in a list of their own that no later call touches. */
export function activeWorldCopy(run: RunState, world: World): World {
  const { crumblers, hidden } = world.entities;
  if (crumblers.length === 0 && hidden.length === 0) return world;
  const solids = [...world.solids];
  pushActive(run, world, solids);
  return { ...world, solids };
}
