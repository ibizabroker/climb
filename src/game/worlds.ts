import { loadWorld, worldIdOf } from '../level/worlds';
import type { World } from '../sim/world';

/** The world of the registry that a replay names, or undefined for an id the registry does not have. */
export function worldNamed(id: string): World | undefined {
  const known = worldIdOf(id);
  return known === null ? undefined : loadWorld(known);
}
