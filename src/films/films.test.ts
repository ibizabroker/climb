import { describe, expect, it } from 'vitest';
import { parseSeen } from '../store/films';
import { filmAt, FILM_SLOTS, FILMS, skippable, slotOf, type Film } from './films';

const locked: Film = { sources: [{ src: '/a.mp4', type: 'video/mp4' }], replacesScene: false, lockedFirstTime: true };

describe('film slots', () => {
  it('names the start and the end of each biome, and nothing else', () => {
    expect(slotOf('biome-1', 'start')).toBe('biome1-start');
    expect(slotOf('biome-2', 'end')).toBe('biome2-end');
    expect(slotOf('biome-3', 'end')).toBe('biome3-end');
    expect(slotOf('test-tower', 'start')).toBeNull();
    expect(slotOf('proving-gate', 'end')).toBeNull();
  });

  it('plays nothing for a slot the table does not hold', () => {
    expect(filmAt(null)).toBeNull();
    expect(filmAt('biome2-start', {})).toBeNull();
  });

  it('holds a film with a source for every slot, MP4 first', () => {
    for (const slot of FILM_SLOTS) expect(FILMS[slot]?.sources[0]?.type).toMatch(/^video\/mp4/);
  });
});

describe('repeat policy', () => {
  it('locks the first showing and frees every later one', () => {
    expect(skippable(locked, false)).toBe(false);
    expect(skippable(locked, true)).toBe(true);
    expect(skippable({ ...locked, lockedFirstTime: false }, false)).toBe(true);
  });

  it('reads what was seen and ignores the rest', () => {
    expect([...parseSeen('{"version":1,"seen":["biome2-end","nope"]}')]).toEqual(['biome2-end']);
    expect(parseSeen('garbage').size).toBe(0);
    expect(parseSeen(null).size).toBe(0);
  });
});
