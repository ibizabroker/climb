import atlas from '../art/fungi/heroes.json';
import { seeded } from './fungi';
import type { HeroLayer } from './heroes';
import { COLUMN_WIDTH, screenHeightAt } from './layout';

/** A card in the hero atlas, in atlas order, and the band of its height (bottom to top, 0 to 1) its caps cover. */
export interface HeroCard {
  readonly name: string;
  readonly cap: readonly [number, number];
}

/** The atlas is a grid of cards, `columns` across and `rows` down, filled left to right and top to bottom. */
export const HERO_GRID = { columns: atlas.columns, rows: atlas.rows } as const;

export const HERO_CARDS: readonly HeroCard[] = atlas.cards.map(({ name, cap: [low = 0, high = 1] }) => ({ name, cap: [low, high] }));

/** One giant on the climb: its card's centre and foot in tiles, its size, which card it shows, and whether mirrored. */
export interface PlacedHero {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly card: number;
  readonly flip: boolean;
}

/** Each card is 2 wide by 3 tall, the foot on its bottom edge. */
export const CARD_ASPECT = 1.5;

/** The heights, in tiles, that a placed hero's caps span. */
export function capSpan(hero: PlacedHero, cards: readonly HeroCard[] = HERO_CARDS): readonly [number, number] {
  const [low, high] = cards[hero.card]?.cap ?? [0, 1];
  return [hero.y + low * hero.height, hero.y + high * hero.height];
}

const capMid = (hero: PlacedHero, cards: readonly HeroCard[]): number => (capSpan(hero, cards)[0] + capSpan(hero, cards)[1]) / 2;

/** Two giants of a layer at depth z stack when one's cap stands over the other's, less than half a card apart, on one screen. */
export function stacked(a: PlacedHero, b: PlacedHero, z: number, cards: readonly HeroCard[] = HERO_CARDS): boolean {
  return Math.abs(a.x - b.x) < Math.max(a.width, b.width) / 2 && Math.abs(capMid(a, cards) - capMid(b, cards)) < screenHeightAt(z);
}

/**
 * Places every layer's giants, far to near. Each layer steps up the climb cap to cap, alternating sides more often
 * than not, never stacking a giant over another of its layer, and never repeating a species that a neighbour on
 * the same screen, in any layer, already shows. Each giant takes the species its layer has shown least so far, then
 * the one the whole climb has shown least, so a layer runs through every species before it repeats one, and every
 * species shows somewhere on a climb. A layer with `capGap` never leaves more open sky than that between
 * one cap and the next, so every screen frames one of its caps.
 */
export function placeHeroes(layers: readonly HeroLayer[], bottom: number, top: number, cards: readonly HeroCard[] = HERO_CARDS): PlacedHero[][] {
  const placed: PlacedHero[][] = [];
  const uses = cards.map(() => 0);
  for (const layer of layers) placed.push(placeLayer(layer, bottom, top, cards, placed.flat(), uses));
  return placed;
}

function placeLayer(layer: HeroLayer, bottom: number, top: number, cards: readonly HeroCard[], others: readonly PlacedHero[], uses: number[]): PlacedHero[] {
  const random = seeded(layer.seed);
  const heroes: PlacedHero[] = [];
  let side = random() < 0.5 ? -1 : 1;
  let capY = bottom + random() * layer.spacing;
  let climbed = false;
  while (capY < top) {
    const width = layer.width * (0.75 + random() * 0.5);
    // Each giant stretched a little taller or squatter than its card, so few cards read as many mushrooms.
    const height = width * CARD_ASPECT * (0.8 + random() * 0.4);
    const near = (hero: PlacedHero): boolean => Math.abs(capMid(hero, cards) - capY) < screenHeightAt(layer.z);
    const previous = heroes.at(-1);
    const shown = new Set([...heroes.filter(near), ...others.filter(near)].map((hero) => hero.card));
    if (previous) shown.add(previous.card);
    const card = pick(cards.map((_, c) => heroes.filter((hero) => hero.card === c).length * cards.length + (uses[c] ?? 0)), shown, random);
    const [low, high] = cards[card]?.cap ?? [0, 1];
    if (layer.capGap !== undefined && previous && !climbed) {
      capY = Math.min(capY, capSpan(previous, cards)[1] + layer.capGap + ((high - low) * height) / 2);
    }
    const flip = random() < 0.5;
    const at = (s: number): PlacedHero => {
      const [nearest, farthest] = layer.offset;
      const x = COLUMN_WIDTH / 2 + s * (nearest + random() * (farthest - nearest));
      return { x, y: capY - ((low + high) / 2) * height, width, height, card, flip };
    };
    const tries = [side, side, side, -side, -side, -side].map(at);
    const hero = tries.find((candidate) => !heroes.some((other) => stacked(candidate, other, layer.z, cards)));
    if (!hero) {
      // Both sides are taken at this height: climb a little and try again.
      capY += layer.spacing * 0.2;
      climbed = true;
      continue;
    }
    heroes.push(hero);
    uses[card] = (uses[card] ?? 0) + 1;
    climbed = false;
    side = Math.sign(hero.x - COLUMN_WIDTH / 2);
    side = random() < 0.75 ? -side : side;
    capY += layer.spacing * (0.7 + random() * 0.6);
  }
  return heroes;
}

/** A random card among those used least, skipping cards a neighbour already shows when any other is left. */
function pick(uses: readonly number[], shown: ReadonlySet<number>, random: () => number): number {
  const free = uses.map((_, card) => card).filter((card) => !shown.has(card));
  const pool = free.length > 0 ? free : uses.map((_, card) => card);
  const least = Math.min(...pool.map((card) => uses[card] ?? 0));
  const choices = pool.filter((card) => uses[card] === least);
  return choices[Math.floor(random() * choices.length)] ?? 0;
}
