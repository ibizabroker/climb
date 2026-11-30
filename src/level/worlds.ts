import { TEST_ROOM, worldOf, type World } from '../sim/world';
import type { ChunkStack } from './biome';
import { BIOME_1 } from './biome-1';
import { TEST_TOWER } from './chunks/test-tower';

/**
 * A biome gets every `level-check` rule. A fixture is a dev world that skips the pacing rules, so the test tower needs
 * no lanterns. A built world is hand-made rectangles with no tiles to check.
 */
export type WorldSource =
  | { readonly kind: 'biome'; readonly chunks: ChunkStack }
  | { readonly kind: 'fixture'; readonly chunks: ChunkStack }
  | { readonly kind: 'built'; readonly world: World };

const fixture = (...chunks: ChunkStack): WorldSource => ({ kind: 'fixture', chunks });

/** Every world `?world=<id>` and a replay can name. */
export const WORLDS = {
  'test-tower': fixture(TEST_TOWER),
  'test-room': { kind: 'built', world: TEST_ROOM },
  'biome-1': { kind: 'biome', chunks: BIOME_1 },
} as const satisfies Readonly<Record<string, WorldSource>>;

export type WorldId = keyof typeof WORLDS;

/** M3-15 moves it to `biome-1`. */
export const DEFAULT_WORLD: WorldId = 'test-tower';

export function worldIdOf(id: string | null): WorldId | null {
  return id !== null && Object.hasOwn(WORLDS, id) ? (id as WorldId) : null;
}

/** Parses on each call, so importing the registry parses nothing. */
export function loadWorld(id: WorldId): World {
  const source: WorldSource = WORLDS[id];
  return source.kind === 'built' ? source.world : worldOf(...source.chunks);
}
