import { describe, expect, it } from 'vitest';
import { parseSeen } from '../store/films';
import { filmAt, FILM_SLOTS, FILMS, shapeOf, skippable, slotOf, type Film } from './films';

const source = { src: '/a.mp4', type: 'video/mp4' };
const locked: Film = { sources: { tall: source, wide: source }, replacesScene: false, lockedFirstTime: true };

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

  it('holds a tall and a wide MP4 for every slot, each under its own folder', () => {
    for (const slot of FILM_SLOTS) {
      expect(FILMS[slot]?.sources.tall).toMatchObject({ src: `/films/tall/${slot}.mp4`, type: expect.stringMatching(/^video\/mp4/) });
      expect(FILMS[slot]?.sources.wide).toMatchObject({ src: `/films/wide/${slot}.mp4`, type: expect.stringMatching(/^video\/mp4/) });
    }
  });

  it('replaces the gate and the crown scene with a film, and keeps the others', () => {
    const replacing = FILM_SLOTS.filter((slot) => FILMS[slot]?.replacesScene);
    expect(replacing).toEqual(['biome2-end', 'biome3-end']);
  });
});

describe('film shape', () => {
  it('picks wide for a window as wide as it is high, and tall otherwise', () => {
    expect(shapeOf(1440, 900)).toBe('wide');
    expect(shapeOf(2560, 1080)).toBe('wide');
    expect(shapeOf(900, 900)).toBe('wide');
    expect(shapeOf(390, 844)).toBe('tall');
    expect(shapeOf(800, 1200)).toBe('tall');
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
