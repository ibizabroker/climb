import { isCrumblerSolid } from './crumble';
import { isHiddenSolid } from './potions';
import { stateAt, type RunState } from './run-types';
import type { Rect } from './types';
import type { World } from './world';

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

/**
 * `world` with the solids the player collides with in `run`: the static ones, each crumbler that has not
 * fallen, and each hidden platform that is solid. One list per world is refilled on every call, so a step
 * allocates nothing and the result holds only until the next call for the same world.
 */
export function activeWorld(run: RunState, world: World): World {
  const { crumblers, hidden } = world.entities;
  if (crumblers.length === 0 && hidden.length === 0) return world;
  const active = activeOf(world);
  active.solids.length = active.fixed;
  for (const crumbler of crumblers) {
    if (isCrumblerSolid(stateAt(run.crumblers, crumbler.index))) active.solids.push(crumbler.rect);
  }
  for (const platform of hidden) {
    if (isHiddenSolid(run, platform)) active.solids.push(platform.rect);
  }
  return active.world;
}
