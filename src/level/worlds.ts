import { TEST_ROOM, worldOf, type World } from '../sim/world.js';
import type { ChunkStack } from './biome.js';
import { BIOME_1 } from './biome-1/index.js';
import { BIOME_2 } from './biome-2/index.js';
import { BIOME_3, BIOME_3_SECTIONS } from './biome-3/index.js';
import { STRESS_TALL } from './chunks/stress-tall.js';
import { TEST_TOWER } from './chunks/test-tower.js';
import { PROVING_CRUMBLE } from './proving/crumble.js';
import { PROVING_CANOPY } from './proving/canopy.js';
import { PROVING_CROWN } from './proving/crown.js';
import { PROVING_DASH } from './proving/dash.js';
import { PROVING_GATE } from './proving/gate.js';
import { PROVING_GLIDE } from './proving/glide.js';
import { PROVING_LANTERNS } from './proving/lanterns.js';
import { PROVING_POTIONS } from './proving/potions.js';
import { PROVING_SPARKS } from './proving/sparks.js';
import { PROVING_THORNS } from './proving/thorns.js';
import { PROVING_WIND } from './proving/wind.js';

/**
 * A biome gets every `level-check` rule. A fixture is a dev world that skips the pacing rules, so the test tower needs
 * no lanterns. A built world is hand-made rectangles with no tiles to check.
 */
export type WorldSource =
  | { readonly kind: 'biome'; readonly chunks: ChunkStack }
  | { readonly kind: 'fixture'; readonly chunks: ChunkStack }
  | { readonly kind: 'built'; readonly world: World };

const fixture = (...chunks: ChunkStack): WorldSource => ({ kind: 'fixture', chunks });

/** Every world `?world=<id>` can name. */
export const WORLDS = {
  'test-tower': fixture(TEST_TOWER),
  'test-room': { kind: 'built', world: TEST_ROOM },
  'stress-tall': fixture(STRESS_TALL),
  'biome-1': { kind: 'biome', chunks: BIOME_1 },
  'biome-2': { kind: 'biome', chunks: BIOME_2 },
  'biome-3': { kind: 'biome', chunks: BIOME_3 },
  'biome-3-a': fixture(...BIOME_3_SECTIONS.a),
  'biome-3-b': fixture(...BIOME_3_SECTIONS.b),
  'biome-3-c': fixture(...BIOME_3_SECTIONS.c),
  'biome-3-d': fixture(...BIOME_3_SECTIONS.d),
  'biome-3-e': fixture(...BIOME_3_SECTIONS.e),
  'biome-3-f': fixture(...BIOME_3_SECTIONS.f),
  'biome-3-g': fixture(...BIOME_3_SECTIONS.g),
  'biome-3-h': fixture(...BIOME_3_SECTIONS.h),
  'biome-3-i': fixture(...BIOME_3_SECTIONS.i),
  'biome-3-j': fixture(...BIOME_3_SECTIONS.j),
  'biome-3-k': fixture(...BIOME_3_SECTIONS.k),
  'biome-3-l': fixture(...BIOME_3_SECTIONS.l),
  'proving-lanterns': fixture(PROVING_LANTERNS),
  'proving-thorns': fixture(PROVING_THORNS),
  'proving-crumble': fixture(PROVING_CRUMBLE),
  'proving-dash': fixture(PROVING_DASH),
  'proving-glide': fixture(PROVING_GLIDE),
  'proving-potions': fixture(PROVING_POTIONS),
  'proving-gate': fixture(PROVING_GATE),
  'proving-crown': fixture(PROVING_CROWN),
  'proving-wind': fixture(PROVING_WIND),
  'proving-sparks': fixture(PROVING_SPARKS),
  'proving-canopy': fixture(PROVING_CANOPY),
} as const satisfies Readonly<Record<string, WorldSource>>;

export type WorldId = keyof typeof WORLDS;

/** The test tower stays reachable at `?world=test-tower` as the movement baseline. */
export const DEFAULT_WORLD: WorldId = 'biome-1';

/** The world a biome's gate leads into. A world with none above ends the climb on its end card. */
export const WORLD_ABOVE: Partial<Record<WorldId, WorldId>> = { 'biome-1': 'biome-2', 'biome-2': 'biome-3' };

export function worldIdOf(id: string | null): WorldId | null {
  return id !== null && Object.hasOwn(WORLDS, id) ? (id as WorldId) : null;
}

/** Parses on each call, so importing the registry parses nothing. */
export function loadWorld(id: WorldId): World {
  const source: WorldSource = WORLDS[id];
  return source.kind === 'built' ? source.world : worldOf(...source.chunks);
}
