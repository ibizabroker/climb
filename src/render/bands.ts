import { columnDrawHeight } from '../game/camera';
import type { WorldId } from '../level/worlds';

/** One colour per height band, as hex, bottom to top. */
export type Bands = readonly [number, number, number, number];

/**
 * `sky` is the far sky, `haze` the light wells, rims, fog and shafts, `glow` the gills, spores, creatures and Umbo's
 * rim, and `mist` the sheets drifting between the stalks.
 */
export type BandRole = 'sky' | 'haze' | 'glow' | 'mist';

interface Handover {
  readonly at: number;
  readonly half: number;
}

/**
 * A biome's colours: four bands, bottom to top. Each band holds its colours through most of its height, so it reads as its own place, and hands over to the next while the
 * player climbs between the screens where a climb rests.
 */
export interface BandSet {
  readonly colors: Readonly<Record<BandRole, Bands>>;
  /** Band 0 to 1, 1 to 2, 2 to 3: each centred at `at` tiles and blending over `half` tiles either side. */
  readonly edges: readonly [Handover, Handover, Handover];
  /** The camera height in tiles the aurora's hem hangs from, or null for a biome whose second band has no aurora. */
  readonly aurora: number | null;
  /** The climb runs inside the last giant's veil (veil.ts) instead of among the giants. */
  readonly veil?: true;
}

/** Deep teal, violet, a muted dusk, then warm amber. The dusk's glow has already turned warm, so violet turns to amber without a loud rose between them. */
const TOWER_COLORS: BandSet['colors'] = {
  sky: [0x071338, 0x17143e, 0x2a1a3a, 0x30151a],
  haze: [0x1c7a6c, 0x5a40a8, 0x8a5072, 0xd88a3e],
  glow: [0x2ee6ea, 0xa877ff, 0xff8a5c, 0xffb43c],
  mist: [0x175260, 0x433889, 0x5e4262, 0x9a5a36],
};

/** The test tower's height in tiles, which the handovers were placed for. */
const TUNED_HEIGHT = 250;
/** The camera height in tiles the test tower's violet aurora hangs from. */
const TUNED_AURORA = 110;

/**
 * The test tower's bands, which every dev world shows. The edges were placed between the tower's resting screens, in
 * tiles of column height: spawn (0 to 35), 113 (91 to 130), 178 (157 to 196), 224 (201 to 241) and the top, the
 * tallest phone view around each. A level no taller than the tower
 * spreads them over its column as fractions; a taller one keeps the tower's handovers under its top, so its teal floor
 * grows instead of every band stretching.
 */
export function towerBands(levelHeight: number): BandSet {
  const span = columnDrawHeight(Math.min(levelHeight, TUNED_HEIGHT));
  const raise = Math.max(0, levelHeight - TUNED_HEIGHT);
  const edge = (at: number, half: number): Handover => ({ at: at * span + raise, half: half * span });
  return {
    colors: TOWER_COLORS,
    edges: [edge(0.223, 0.06), edge(0.507, 0.042), edge(0.704, 0.017)],
    aurora: TUNED_AURORA + raise,
  };
}

/**
 * Biome 1 is teal from floor to crown: violet belongs to Biome 3, dusk and amber to Biome 2. Each band turns its teal
 * at least 8 degrees from the one below, so height reads as four places: a dim green-teal root floor and Hollow, a
 * clear cyan forest from the shrine up, a deep blue-teal night for the gauntlet, and a saturated, brighter jewel teal
 * at the crown. Every glow stays bluer than Umbo's mint and saturated, so none pales toward white. Each handover sits
 * between the resting views of two lanterns, which reach from 27 tiles under a lantern to 15 over it: 196 and 271, 478
 * and 562, 618 and 681. Heights are from the biome's floor.
 */
export const BIOME_1_BANDS: BandSet = {
  colors: {
    sky: [0x07242e, 0x082438, 0x05142e, 0x053840],
    haze: [0x217569, 0x207680, 0x15536b, 0x14a0a9],
    glow: [0x2de0e0, 0x3de0f2, 0x2fb9eb, 0x57f7ff],
    mist: [0x19544f, 0x1f5c66, 0x103a52, 0x0f7680],
  },
  edges: [
    { at: 228, half: 12 },
    { at: 514, half: 14 },
    { at: 639, half: 5 },
  ],
  aurora: null,
};

/**
 * Biome 2, the Canopy, is the climb's one warm biome, and each band turns its haze at least 8 degrees from every other:
 * a plum dusk on the shore, a rose sky over the Cap Sea, honey under the gills of the Vault, then a burnt amber as the
 * light goes. Amber is redder and darker than the test tower's, which sat 3 degrees from honey and read as the same
 * place. The rose to honey handover is the lighting reveal, about one screen tall. Each edge sits in the widest gap
 * between two lanterns' resting views nearest the plan's 150, 350 and 720: dusk gives way under the 152 lantern, honey
 * comes in over the vault's entry at 342, and amber over the 734 socket.
 */
export const BIOME_2_BANDS: BandSet = {
  colors: {
    sky: [0x2a1a3a, 0x3a1828, 0x3a2010, 0x2c1014],
    haze: [0x8a5072, 0xe07a5a, 0xe0a44e, 0xd8702c],
    glow: [0xff8a5c, 0xffb08a, 0xffd476, 0xff9a3c],
    mist: [0x5e4262, 0xa85a5a, 0xa8743a, 0x9a4a2c],
  },
  edges: [
    { at: 113, half: 11 },
    { at: 363.5, half: 6 },
    { at: 758, half: 8 },
  ],
  aurora: null,
};

/** Biome 3, inside the last giant's veil: rose skin, violet folds, the storm's blue, then the thin place, silver under the moon. `at` is each handover in tiles. */
const veilBands = (at: readonly [number, number, number], half: number): BandSet => ({
  colors: {
    sky: [0x4a2c50, 0x352f66, 0x2a3566, 0x34364c],
    haze: [0x9c6499, 0x7b6fcb, 0x5c70ba, 0x74768a],
    glow: [0xf0a0ee, 0xb9a6ff, 0xa9c0ff, 0xfff0d6],
    mist: [0x7a4f80, 0x5a52a0, 0x434f94, 0x5c5e70],
  },
  edges: [
    { at: at[0], half },
    { at: at[1], half },
    { at: at[2], half },
  ],
  aurora: null,
  veil: true,
});

/** The veil's band, 0 to 3, that a room of it shows: a section alone keeps the colour it has in the whole climb. */
const VEIL_ROOMS: Partial<Record<WorldId, number>> = {
  'biome-3-a': 0, 'biome-3-b': 1, 'biome-3-c': 1, 'biome-3-d': 1, 'biome-3-e': 1, 'biome-3-f': 2, 'biome-3-g': 2, 'biome-3-h': 2, 'biome-3-i': 2, 'biome-3-j': 2, 'biome-3-k': 3, 'biome-3-l': 3,
  'proving-crown': 3,
};

/** `proving-canopy` shows Biome 2's bands at rests clear of every handover, while `biome-2`'s scaffold lanterns still sit on them. */
const WORLD_BANDS: Partial<Record<WorldId, BandSet>> = { 'biome-1': BIOME_1_BANDS, 'biome-2': BIOME_2_BANDS, 'proving-canopy': BIOME_2_BANDS };

/** The bands a world shows: its biome's own, the bands a proving column stands in for, or else the test tower's. */
export function bandsFor(id: WorldId, levelHeight: number): BandSet {
  const only = VEIL_ROOMS[id];
  if (only !== undefined) return veilBands([0, 1, 2].map((edge) => (edge < only ? -900 : 9000)) as [number, number, number], 4);
  if (id === 'biome-3') return veilBands([levelHeight * 0.22, levelHeight * 0.53, levelHeight * 0.88], 8);
  return WORLD_BANDS[id] ?? towerBands(levelHeight);
}
