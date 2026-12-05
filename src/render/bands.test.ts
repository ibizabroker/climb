import { describe, expect, it } from 'vitest';
import { loadWorld } from '../level/worlds';
import { CANOPY_HEIGHT, CANOPY_RESTS } from '../level/proving/canopy';
import { bandsFor, BIOME_2_BANDS, towerBands, type Bands, type BandSet } from './bands';
import { TERRAIN_COLOR } from './terrain';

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

const channels = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => c / 255) as [number, number, number];

/** Hue in degrees of a hex colour. */
function hue(hex: number): number {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** WCAG relative luminance of a hex colour, 0 to 1. */
function luminance(hex: number): number {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two hex colours, 1 or more. */
function contrast(a: number, b: number): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** HSV saturation of a hex colour, 0 to 1. */
function saturation(hex: number): number {
  const max = Math.max(...channels(hex));
  return max === 0 ? 0 : 1 - Math.min(...channels(hex)) / max;
}

/** Every band's haze differs from every other band's by 8 degrees of hue or a 1.5 contrast. */
function expectDistinctPlaces({ colors: { haze } }: BandSet): void {
  haze.forEach((a, i) =>
    haze.slice(i + 1).forEach((b, j) => {
      const turn = Math.abs(hue(a) - hue(b));
      const apart = Math.min(turn, 360 - turn) >= 8 || contrast(a, b) >= 1.5;
      expect(apart, `band ${i} against band ${i + j + 1}`).toBe(true);
    }),
  );
}

/** The tallest phone view resting on a ledge reaches this far under the feet and over them, in tiles. */
const FEET_BELOW = 27;
const FEET_ABOVE = 15;
/** Whether no blend of `bands` reaches the view resting at `feet`. */
const restsClear = (bands: BandSet, feet: number) => bands.edges.every(({ at, half }) => at - half > feet + FEET_ABOVE || at + half < feet - FEET_BELOW);

describe('Biome 1 bands', () => {
  const world = loadWorld('biome-1');
  const bands = bandsFor('biome-1', world.height);
  const MINT = hue(0x52ffc6);

  it('stay teal: no aurora, every haze and glow between Umbo\'s mint and violet, and no sky or mist as green as mint', () => {
    expect(bands.aurora).toBeNull();
    const lit: Bands[] = [bands.colors.haze, bands.colors.glow];
    for (const color of lit.flat()) {
      expect(hue(color)).toBeGreaterThan(MINT + 10);
      expect(hue(color)).toBeLessThan(200);
    }
    for (const color of [...bands.colors.sky, ...bands.colors.mist]) expect(hue(color), color.toString(16)).toBeGreaterThan(MINT + 10);
  });

  it('read as distinct places: every band\'s haze differs from every other band\'s by 8 degrees of hue or a 1.5 contrast', () => {
    expectDistinctPlaces(bands);
  });

  it('haze stays rich: no band\'s haze greys out, as the old pale crown\'s 3a9a9e did', () => {
    for (const color of bands.colors.haze) expect(saturation(color), color.toString(16)).toBeGreaterThan(0.7);
  });

  it('glow rich to the crown: no band\'s glow pales toward white', () => {
    for (const color of bands.colors.glow) expect(saturation(color), color.toString(16)).toBeGreaterThan(0.6);
  });

  it('hand over between lanterns: no blend reaches the tallest phone view resting around a lantern', () => {
    for (const { base } of world.entities.lanterns) expect(restsClear(bands, base.y), `the lantern at ${base.y}`).toBe(true);
  });

  it('are the biome\'s own, while a dev world with no biome of its own keeps the test tower\'s', () => {
    expect(bandsFor('test-tower', 250)).toEqual(towerBands(250));
    expect(bands).not.toEqual(towerBands(world.height));
  });
});

describe('Biome 2 bands', () => {
  const bands = BIOME_2_BANDS;
  const all = Object.values(bands.colors).flat();

  it('stay warm: no colour within 100 degrees of Umbo\'s mint, so his spots are the only mint on screen', () => {
    for (const color of all) expect(Math.abs(hue(color) - hue(0x52ffc6)), color.toString(16)).toBeGreaterThan(100);
    expect(bands.aurora).toBeNull();
  });

  it('read as distinct places, honey and amber among them', () => {
    expectDistinctPlaces(bands);
  });

  it('leave the ledges the darkest thing: every colour is lighter than the terrain\'s fill by a contrast of 1.1 or more', () => {
    for (const color of all) {
      expect(luminance(color), color.toString(16)).toBeGreaterThan(luminance(TERRAIN_COLOR));
      expect(contrast(color, TERRAIN_COLOR), color.toString(16)).toBeGreaterThanOrEqual(1.1);
    }
  });

  it('are the biome-2 world\'s own', () => {
    expect(bandsFor('biome-2', loadWorld('biome-2').height)).toBe(bands);
  });

  it('hand over between the biome-2 world\'s lanterns but the scaffold\'s at 152, 342 and 722 and the 2e-ember socket at 740, until the section lanes settle their heights', () => {
    const blended = loadWorld('biome-2').entities.lanterns.filter(({ base }) => !restsClear(bands, base.y));
    expect(blended.map(({ base }) => base.y)).toEqual([152, 342, 722, 740]);
  });

  it('show in the proving column, which reaches every band and rests clear of every handover', () => {
    const world = loadWorld('proving-canopy');
    expect(CANOPY_HEIGHT).toBeGreaterThan(bands.edges[2].at + bands.edges[2].half + FEET_BELOW + FEET_ABOVE);
    expect(world.height).toBe(CANOPY_HEIGHT);
    expect(bandsFor('proving-canopy', world.height)).toBe(bands);
    expect(world.entities.lanterns.map(({ base }) => base.y)).toEqual([1, ...CANOPY_RESTS]);
    for (const feet of CANOPY_RESTS) expect(restsClear(bands, feet), `the rest at ${feet}`).toBe(true);
  });
});
