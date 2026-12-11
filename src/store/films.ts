import { FILM_SLOTS, type FilmSlot } from '../films/films';

export const FILMS_STORAGE_KEY = 'climb.films.v1';

/** The slots whose film has played through or been skipped. It outlives a climb, so a later climb can skip. */
export type Seen = ReadonlySet<FilmSlot>;

export function parseSeen(raw: string | null): Seen {
  try {
    const stored: unknown = JSON.parse(raw ?? 'null');
    const seen = typeof stored === 'object' && stored !== null && 'seen' in stored ? stored.seen : null;
    return new Set(Array.isArray(seen) ? FILM_SLOTS.filter((slot) => seen.includes(slot)) : []);
  } catch {
    return new Set();
  }
}

export function loadSeen(): Seen {
  try {
    return parseSeen(localStorage.getItem(FILMS_STORAGE_KEY));
  } catch {
    return new Set();
  }
}

/** Marks a slot seen and returns the new set. A full or blocked store still counts it for this page. */
export function markSeen(seen: Seen, slot: FilmSlot): Seen {
  const next = new Set(seen).add(slot);
  try {
    localStorage.setItem(FILMS_STORAGE_KEY, JSON.stringify({ version: 1, seen: [...next] }));
  } catch {
    // The page still knows it this session.
  }
  return next;
}
