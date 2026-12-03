import type { Powers } from '../sim/run-types';
import { TEST_ROOM, worldOf, type World } from '../sim/world';
import type { ChunkStack } from './biome';
import { BIOME_1 } from './biome-1';
import { BIOME_2 } from './biome-2';
import { STRESS_TALL } from './chunks/stress-tall';
import { TEST_TOWER } from './chunks/test-tower';
import { PROVING_CRUMBLE } from './proving/crumble';
import { PROVING_CROWN } from './proving/crown';
import { PROVING_DASH } from './proving/dash';
import { PROVING_LANTERNS } from './proving/lanterns';
import { PROVING_POTIONS } from './proving/potions';
import { PROVING_THORNS } from './proving/thorns';

/**
 * A biome gets every `level-check` rule. A fixture is a dev world that skips the pacing rules, so the test tower needs
 * no lanterns. A built world is hand-made rectangles with no tiles to check. `entry` is the powers every run of the
 * world starts with, none when absent.
 */
export type WorldSource =
  | { readonly kind: 'biome'; readonly chunks: ChunkStack; readonly entry?: Powers }
  | { readonly kind: 'fixture'; readonly chunks: ChunkStack; readonly entry?: Powers }
  | { readonly kind: 'built'; readonly world: World };

const fixture = (...chunks: ChunkStack): WorldSource => ({ kind: 'fixture', chunks });

/** Every world `?world=<id>` can name. */
export const WORLDS = {
  'test-tower': fixture(TEST_TOWER),
  'test-room': { kind: 'built', world: TEST_ROOM },
  'stress-tall': fixture(STRESS_TALL),
  'biome-1': { kind: 'biome', chunks: BIOME_1 },
  'biome-2': { kind: 'biome', chunks: BIOME_2, entry: { dash: true, glide: false } },
  'proving-lanterns': fixture(PROVING_LANTERNS),
  'proving-thorns': fixture(PROVING_THORNS),
  'proving-crumble': fixture(PROVING_CRUMBLE),
  'proving-dash': fixture(PROVING_DASH),
  'proving-potions': fixture(PROVING_POTIONS),
  'proving-crown': fixture(PROVING_CROWN),
} as const satisfies Readonly<Record<string, WorldSource>>;

export type WorldId = keyof typeof WORLDS;

/** The test tower stays reachable at `?world=test-tower` as the movement baseline. */
export const DEFAULT_WORLD: WorldId = 'biome-1';

export function worldIdOf(id: string | null): WorldId | null {
  return id !== null && Object.hasOwn(WORLDS, id) ? (id as WorldId) : null;
}

/** Parses on each call, so importing the registry parses nothing. */
export function loadWorld(id: WorldId): World {
  const source: WorldSource = WORLDS[id];
  if (source.kind === 'built') return source.world;
  const world = worldOf(...source.chunks);
  return source.entry ? { ...world, entry: source.entry } : world;
}
