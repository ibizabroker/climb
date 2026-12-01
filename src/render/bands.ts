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
 * A biome's colours: four bands, bottom to top, each holding a dark sky, a lit haze and one glowing accent. Each band
 * holds its colours through most of its height, so it reads as its own place, and hands over to the next while the
 * player climbs between the screens where a climb rests.
 */
export interface BandSet {
  readonly colors: Readonly<Record<BandRole, Bands>>;
  /** Band 0 to 1, 1 to 2, 2 to 3: each centred at `at` tiles and blending over `half` tiles either side. */
  readonly edges: readonly [Handover, Handover, Handover];
  /** The camera height in tiles the aurora's hem hangs from, or null for a biome whose second band has no aurora. */
  readonly aurora: number | null;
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
 * The test tower's bands, which every dev world shows. The edges were measured around the tower's resting screens:
 * spawn (column height 0 to 35), about 113 m (91 to 130), about 178 m (157 to 196), 224 m (201 to 241) and the top,
 * the tallest phone view around each, so each of those screens shows one band. A level no taller than the tower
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
 * Biome 1 is teal from floor to crown: violet belongs to Biome 3, dusk and amber to Biome 2. Height still reads in
 * three teals: the green-teal root floor and Hollow, a bluer teal from the shrine up, dimmed for the gauntlet, and a
 * pale, calm teal at the crown. Every glow stays bluer than Umbo's mint. Each handover sits between two lanterns, the
 * screens where a climb rests: 196 and 271, 478 and 562, 618 and 672. Heights are from the biome's floor.
 */
export const BIOME_1_BANDS: BandSet = {
  colors: {
    sky: [0x071338, 0x061a3c, 0x040f28, 0x0c2446],
    haze: [0x1c7a6c, 0x1a6a82, 0x135260, 0x3a9a9e],
    glow: [0x2ee6ea, 0x3ad2f2, 0x24bed8, 0x9aeeff],
    mist: [0x175260, 0x145068, 0x0e3a48, 0x2a6a7c],
  },
  edges: [
    { at: 235, half: 16 },
    { at: 540, half: 15 },
    { at: 648, half: 8 },
  ],
  aurora: null,
};

const WORLD_BANDS: Partial<Record<WorldId, BandSet>> = { 'biome-1': BIOME_1_BANDS };

/** The bands a world shows: its biome's own, or the test tower's for a dev world. */
export const bandsFor = (id: WorldId, levelHeight: number): BandSet => WORLD_BANDS[id] ?? towerBands(levelHeight);
