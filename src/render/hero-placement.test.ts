import { describe, expect, it } from 'vitest';
import { capSpan, placeHeroes, stacked, type PlacedHero } from './hero-placement';
import { screenHeightAt as screenAt } from './layout';
import { HEROES } from './scenery';

const MARGIN = 120;

describe.each([120, 260, 400])('placeHeroes on a %i-tile climb', (height) => {
  const layers = placeHeroes(HEROES, -MARGIN, height + MARGIN);

  it('frames a good piece of a near cap on every screen of the climb', () => {
    const near = HEROES.at(-1);
    const heroes = layers.at(-1) ?? [];
    const screen = screenAt(near?.z ?? 0);
    for (let camera = 0; camera <= height; camera += 1) {
      const low = camera - screen / 2;
      const high = camera + screen / 2;
      const seen = heroes.reduce((sum, hero) => {
        const [bottom, top] = capSpan(hero);
        return sum + Math.max(0, Math.min(high, top) - Math.max(low, bottom));
      }, 0);
      expect(seen, `near cap tiles on screen at ${camera}`).toBeGreaterThan(8);
    }
  });

  it('never stacks a giant over another of its layer', () => {
    layers.forEach((heroes, layer) => {
      const z = HEROES[layer]?.z ?? 0;
      heroes.forEach((a, i) => heroes.slice(i + 1).forEach((b) => expect(stacked(a, b, z)).toBe(false)));
    });
  });

  it('gives neighbouring giants different species, within a layer and across layers', () => {
    const mid = (hero: PlacedHero): number => (capSpan(hero)[0] + capSpan(hero)[1]) / 2;
    for (const heroes of layers) {
      heroes.slice(1).forEach((hero, i) => expect(hero.card).not.toBe(heroes[i]?.card));
    }
    const near = layers.at(-1) ?? [];
    const mids = layers.at(-2) ?? [];
    const screen = screenAt(HEROES.at(-1)?.z ?? 0);
    for (const hero of near) {
      const beside = mids.filter((other) => Math.abs(mid(other) - mid(hero)) < screen / 2);
      for (const other of beside) expect(other.card).not.toBe(hero.card);
    }
  });
});
