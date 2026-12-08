import type { Rect, Side, Vec2 } from '../sim/types';

/** The entity lists whose members each carry one state in a run. */
export type EntityKind = 'lantern' | 'crumbler' | 'hidden' | 'potionSpot' | 'seed' | 'spark';

/**
 * A member's place in its world's list of that kind. Only `entitiesOf` makes one, so read it from the
 * entity: `world.entities.lanterns[n]?.index` turns an untrusted number into an index or undefined.
 */
export type EntityIndex<K extends EntityKind> = number & { readonly __entity: K };

/** `<chunkId>:<n>`. Stable while the chunk keeps its lantern order, so a save can name a lantern across level edits. */
export type LanternId = string & { readonly __id: 'lantern' };
export type SeedId = string & { readonly __id: 'seed' };
export type SparkId = string & { readonly __id: 'spark' };

export interface Lantern {
  readonly id: LanternId;
  readonly index: EntityIndex<'lantern'>;
  /** Bottom-centre of the lantern tile, where the feet stand after a respawn here. */
  readonly base: Vec2;
  /** A socket: only a carried spark lights it. */
  readonly dormant: boolean;
}

export type HazardKind = 'thorns';

export interface Hazard {
  readonly kind: HazardKind;
  readonly rect: Rect;
}

export interface Crumbler {
  readonly index: EntityIndex<'crumbler'>;
  readonly rect: Rect;
}

/** Solid only while Lumen is active. */
export interface HiddenPlatform {
  readonly index: EntityIndex<'hidden'>;
  readonly rect: Rect;
}

export const POTION_KINDS = ['feather', 'ember', 'wisp', 'lumen'] as const;
export type PotionKind = (typeof POTION_KINDS)[number];

export interface PotionSpot {
  readonly index: EntityIndex<'potionSpot'>;
  readonly kind: PotionKind;
  /** Centre of the tile. */
  readonly pos: Vec2;
}

export const POWERS = ['dash', 'glide', 'sling'] as const;
export type Power = (typeof POWERS)[number];

/** `base` is the bottom-centre of the shrine tile. The crown shrine ends the biome. */
export type Shrine =
  | { readonly kind: 'power'; readonly base: Vec2; readonly power: Power }
  | { readonly kind: 'crown'; readonly base: Vec2 };

export interface Seed {
  readonly id: SeedId;
  readonly index: EntityIndex<'seed'>;
  /** Centre of the tile. */
  readonly pos: Vec2;
}

/** Steady sideways wind with no state. `side` is the way it blows. */
export interface Wind {
  readonly rect: Rect;
  readonly side: Side;
}

/** A save carried to a dormant lantern. */
export interface Spark {
  readonly id: SparkId;
  readonly index: EntityIndex<'spark'>;
  /** Centre of the tile. */
  readonly pos: Vec2;
}

/** What a sling aims at. It has no state. `at` is the centre of the tile. */
export interface Star {
  readonly at: Vec2;
}

/** One per chunk of a biome. `top` is the next section's `bottom`. */
export interface Section {
  /** The chunk's id. */
  readonly id: string;
  readonly bottom: number;
  readonly top: number;
}

export interface Entities {
  readonly lanterns: readonly Lantern[];
  readonly hazards: readonly Hazard[];
  readonly crumblers: readonly Crumbler[];
  readonly hidden: readonly HiddenPlatform[];
  readonly potions: readonly PotionSpot[];
  readonly shrines: readonly Shrine[];
  readonly seeds: readonly Seed[];
  readonly winds: readonly Wind[];
  readonly sparks: readonly Spark[];
  readonly stars: readonly Star[];
  /** Bottom to top. */
  readonly sections: readonly Section[];
}

type Draft<T> = Omit<T, 'index'>;
type NamedDraft<T> = Omit<T, 'index' | 'id'> & { readonly id: string };

/** The lists as a level parser finds them, in level order, before `entitiesOf` numbers them. */
export interface EntityDrafts {
  readonly lanterns: readonly NamedDraft<Lantern>[];
  readonly hazards: readonly Hazard[];
  readonly crumblers: readonly Draft<Crumbler>[];
  readonly hidden: readonly Draft<HiddenPlatform>[];
  readonly potions: readonly Draft<PotionSpot>[];
  readonly shrines: readonly Shrine[];
  readonly seeds: readonly NamedDraft<Seed>[];
  readonly winds: readonly Wind[];
  readonly sparks: readonly NamedDraft<Spark>[];
  readonly stars: readonly Star[];
  readonly sections: readonly Section[];
}

function numbered<K extends EntityKind, D>(drafts: readonly D[] = []): (D & { readonly index: EntityIndex<K> })[] {
  return drafts.map((draft, index) => ({ ...draft, index: index as EntityIndex<K> }));
}

function named<Id extends string, D extends { readonly id: string }>(kind: string, drafts: readonly D[] = []): (D & { readonly id: Id })[] {
  const seen = new Set<string>();
  return drafts.map((draft) => {
    if (seen.has(draft.id)) throw new Error(`two ${kind}s share the id '${draft.id}'`);
    seen.add(draft.id);
    return { ...draft, id: draft.id as Id };
  });
}

/** Numbers each stateful list by position and checks that ids are unique. A list left out is empty. */
export function entitiesOf(drafts: Partial<EntityDrafts>): Entities {
  return {
    lanterns: numbered(named<LanternId, NamedDraft<Lantern>>('lantern', drafts.lanterns)),
    hazards: drafts.hazards ?? [],
    crumblers: numbered(drafts.crumblers),
    hidden: numbered(drafts.hidden),
    potions: numbered(drafts.potions),
    shrines: drafts.shrines ?? [],
    seeds: numbered(named<SeedId, NamedDraft<Seed>>('seed', drafts.seeds)),
    winds: drafts.winds ?? [],
    sparks: numbered(named<SparkId, NamedDraft<Spark>>('spark', drafts.sparks)),
    stars: drafts.stars ?? [],
    sections: drafts.sections ?? [],
  };
}

export const NO_ENTITIES: Entities = entitiesOf({});

/** The section at height `y`. Below the first it is the first and above the last it is the last, so only a world without sections gives null. */
export function sectionAt(sections: readonly Section[], y: number): Section | null {
  let found = sections[0] ?? null;
  for (const section of sections) if (y >= section.bottom) found = section;
  return found;
}
