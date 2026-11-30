import { describe, expect, it } from 'vitest';
import { capSpan, HERO_CARDS, mouthSpan, placeHeroes, stacked, type HeroCard, type PlacedHero } from './hero-placement';
import { COLUMN_BASE_HEIGHT, COLUMN_WIDTH, FOV_DEGREES, screenHeightAt as screenAt } from './layout';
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

  it('shows every dark mouth whole beside the column on a landscape screen', () => {
    const distance = COLUMN_BASE_HEIGHT / 2 / Math.tan((FOV_DEGREES * Math.PI) / 360);
    // Where a point at depth z lands on the column's plane, as seen from the camera on the column's centre line.
    const onColumn = (x: number, z: number): number => ((x - COLUMN_WIDTH / 2) * distance) / (distance - z);
    let mouths = 0;
    layers.forEach((heroes, layer) => {
      const z = HEROES[layer]?.z ?? 0;
      for (const hero of heroes) {
        const span = mouthSpan(hero);
        if (!span) continue;
        mouths++;
        const [left, right] = [onColumn(span[0], z), onColumn(span[1], z)];
        expect(left >= COLUMN_WIDTH / 2 || right <= -COLUMN_WIDTH / 2, `mouth ${left.toFixed(1)} to ${right.toFixed(1)} at z ${z}`).toBe(true);
        expect(Math.max(Math.abs(left), Math.abs(right)), `mouth on a 16:9 screen at z ${z}`).toBeLessThanOrEqual((COLUMN_BASE_HEIGHT * 16) / 9 / 2);
      }
    });
    expect(mouths).toBeGreaterThan(0);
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

  it('runs a layer through most species before it repeats one', () => {
    const run = HERO_CARDS.length - 2;
    for (const heroes of layers) {
      for (let i = 0; i + run <= heroes.length; i++) {
        expect(new Set(heroes.slice(i, i + run).map((hero) => hero.card)).size, `giants ${i} to ${i + run - 1}`).toBe(run);
      }
    }
  });
});

describe.each([260, 400])('a %i-tile climb', (height) => {
  it('shows every species on screen somewhere, in some layer', () => {
    const shown = new Set<number>();
    placeHeroes(HEROES, -MARGIN, height + MARGIN).forEach((heroes, layer) => {
      const half = screenAt(HEROES[layer]?.z ?? 0) / 2;
      for (const hero of heroes) {
        const [bottom, top] = capSpan(hero);
        if (top > -half && bottom < height + half) shown.add(hero.card);
      }
    });
    expect(shown.size).toBe(HERO_CARDS.length);
  });
});

describe('a card with a dark mouth', () => {
  const cards: readonly HeroCard[] = HERO_CARDS.map((card) => ({ ...card, mouth: [0.1, 0.9] }));

  it('stands out beside the column, on both sides, whichever way its card is mirrored', () => {
    const placed = placeHeroes(HEROES, -MARGIN, 260 + MARGIN, cards).flat();
    const sides = new Set(placed.map((hero) => `${Math.sign(hero.x - COLUMN_WIDTH / 2)} ${hero.flip}`));
    expect(sides.size).toBe(4);
    for (const hero of placed) {
      const [left, right] = mouthSpan(hero, cards) ?? [0, 0];
      expect(left > COLUMN_WIDTH || right < 0, `mouth ${left.toFixed(1)} to ${right.toFixed(1)}`).toBe(true);
    }
  });
});
