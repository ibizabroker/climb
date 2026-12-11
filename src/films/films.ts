import { LADDER } from '../store/climbs';
import type { WorldId } from '../level/worlds';

/** Where a film can play: the start or the end of a biome, never between. */
export const FILM_SLOTS = ['biome1-start', 'biome1-end', 'biome2-start', 'biome2-end', 'biome3-start', 'biome3-end'] as const;
export type FilmSlot = (typeof FILM_SLOTS)[number];

export type Edge = 'start' | 'end';

/** One encoding of a film. The browser plays the first source it can decode, so list MP4 first. */
export interface FilmSource {
  readonly src: string;
  /** The MIME type with its codecs, which `canPlayType` needs to tell a decoder that has H.264 from one that has not. */
  readonly type: string;
}

export interface Film {
  readonly sources: readonly FilmSource[];
  /** Whether the film stands in for the in-engine scene that ends the biome. Otherwise the scene plays first and the film after it. */
  readonly replacesScene: boolean;
  /** Whether the first showing in a save must play through. Every later showing can be skipped. */
  readonly lockedFirstTime: boolean;
}

const mp4 = (slot: FilmSlot): FilmSource => ({ src: `/films/${slot}.mp4`, type: 'video/mp4; codecs="avc1.64002A, mp4a.40.2"' });
const webm = (slot: FilmSlot): FilmSource => ({ src: `/films/${slot}.webm`, type: 'video/webm; codecs="vp9, opus"' });
const film = (slot: FilmSlot, replacesScene = false): Film => ({ sources: [mp4(slot), webm(slot)], replacesScene, lockedFirstTime: true });

/**
 * Every film the game knows, by slot. A slot with no entry plays nothing. The files stand in `public/films/`, outside the JS
 * bundle, so a film that is not there yet is skipped silently.
 */
export const FILMS: Readonly<Partial<Record<FilmSlot, Film>>> = {
  'biome1-start': film('biome1-start'),
  'biome1-end': film('biome1-end'),
  'biome2-start': film('biome2-start'),
  'biome2-end': film('biome2-end'),
  'biome3-start': film('biome3-start'),
  'biome3-end': film('biome3-end'),
};

/** The slot at one edge of a biome, or none for a world outside the climb. */
export function slotOf(world: WorldId, edge: Edge): FilmSlot | null {
  const index = LADDER.indexOf(world);
  const slot = `biome${index + 1}-${edge}`;
  return index >= 0 && (FILM_SLOTS as readonly string[]).includes(slot) ? (slot as FilmSlot) : null;
}

export const filmAt = (slot: FilmSlot | null, table: Readonly<Partial<Record<FilmSlot, Film>>> = FILMS): Film | null =>
  (slot === null ? null : table[slot]) ?? null;

/** Whether a press may skip the film. The first showing in a save may be locked, and the director sets that per film. */
export const skippable = (film: Film, seen: boolean): boolean => !film.lockedFirstTime || seen;
