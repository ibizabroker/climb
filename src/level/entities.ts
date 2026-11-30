import type { Rect, Vec2 } from '../sim/types';

/** The entity lists whose members each carry one state in a run. */
export type EntityKind = 'lantern' | 'crumbler' | 'hidden' | 'potionSpot' | 'seed';

/**
 * A member's place in its world's list of that kind. Only `entitiesOf` makes one, so read it from the
 * entity: `world.entities.lanterns[n]?.index` turns an untrusted number into an index or undefined.
 */
export type EntityIndex<K extends EntityKind> = number & { readonly __entity: K };

/** `<chunkId>:<n>`. Stable while the chunk keeps its lantern order, so a save can name a lantern across level edits. */
export type LanternId = string & { readonly __id: 'lantern' };
export type SeedId = string & { readonly __id: 'seed' };

export interface Lantern {
  readonly id: LanternId;
  readonly index: EntityIndex<'lantern'>;
  /** Bottom-centre of the lantern tile, where the feet stand after a respawn here. */
  readonly base: Vec2;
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

export const POWERS = ['dash'] as const;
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
  /** Bottom to top. */
  readonly sections: readonly Section[];
}
