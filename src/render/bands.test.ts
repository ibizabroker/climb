import { describe, expect, it } from 'vitest';
import { loadWorld } from '../level/worlds';
import { bandsFor, towerBands, type Bands } from './bands';

const centres = (height: number) => towerBands(height).edges.map(({ at }) => at);

describe('towerBands', () => {
  it('spreads the bands over the column of a level no taller than the test tower', () => {
    expect(centres(250)).toEqual([0.223 * 283, 0.507 * 283, 0.704 * 283]);
    expect(centres(32)).toEqual([0.223 * 65, 0.507 * 65, 0.704 * 65]);
  });

  it('keeps the test tower handovers under the top of a taller level, so the teal floor grows', () => {
    const tower = towerBands(250);
    for (const height of [700, 750]) {
      const tall = towerBands(height);
      tall.edges.forEach(({ at, half }, k) => {
        expect(at - (height - 250)).toBeCloseTo(tower.edges[k]?.at ?? NaN, 9);
        expect(half).toBe(tower.edges[k]?.half);
      });
      expect(tall.aurora).toBe((tower.aurora ?? NaN) + height - 250);
    }
  });
});

/** Hue in degrees of a hex colour. */
function hue(hex: number): number {
  const [r, g, b] = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => c / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe('Biome 1 bands', () => {
  const world = loadWorld('biome-1');
  const bands = bandsFor('biome-1', world.height);
  const MINT = hue(0x52ffc6);

  it('stay teal: no aurora, and every haze and glow between Umbo\'s mint and violet', () => {
    expect(bands.aurora).toBeNull();
    const lit: Bands[] = [bands.colors.haze, bands.colors.glow];
    for (const color of lit.flat()) {
      expect(hue(color)).toBeGreaterThan(MINT + 10);
      expect(hue(color)).toBeLessThan(200);
    }
  });

  it('hand over between lanterns: no blend reaches the tallest phone view resting around a lantern', () => {
    const feetBelow = 27;
    const feetAbove = 15;
    for (const { at, half } of bands.edges) {
      for (const { base } of world.entities.lanterns) {
        const clear = at - half > base.y + feetAbove || at + half < base.y - feetBelow;
        expect(clear, `edge ${at}±${half} against the lantern at ${base.y}`).toBe(true);
      }
    }
  });

  it('are the biome\'s own, while every dev world keeps the test tower\'s', () => {
    expect(bandsFor('test-tower', 250)).toEqual(towerBands(250));
    expect(bands).not.toEqual(towerBands(world.height));
  });
});
