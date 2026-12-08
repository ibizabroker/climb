import type { Rect, Vec2 } from '../sim/types';
import type { World } from '../sim/world';

/** Pixels per tile in a level map. */
export const MAP_SCALE = 4;
/** Room right of the tiles for lantern and section labels. */
const LABEL_WIDTH = 160;

export interface MapImage {
  readonly width: number;
  readonly height: number;
  /** Row-major RGBA, top row first. */
  readonly rgba: Uint8Array;
}

type Rgb = readonly [number, number, number];

const COLORS = {
  empty: [0x10, 0x13, 0x18],
  solid: [0x5c, 0x60, 0x6a],
  thorns: [0xe0, 0x48, 0x5a],
  crumbler: [0xd9, 0x90, 0x3a],
  hidden: [0x5a, 0x8c, 0xe0],
  lantern: [0x52, 0xff, 0xc6],
  dormant: [0x2a, 0x80, 0x63],
  spark: [0xc8, 0xff, 0xec],
  star: [0xe4, 0xd8, 0xff],
  headwind: [0x1c, 0x24, 0x34],
  tailwind: [0x34, 0x24, 0x1c],
  dash: [0xb0, 0x7c, 0xff],
  glide: [0xff, 0xa8, 0x5c],
  sling: [0x8c, 0x9c, 0xff],
  crown: [0xff, 0xd3, 0x4d],
  feather: [0xb8, 0xc8, 0xff],
  ember: [0xff, 0x6a, 0x2a],
  wisp: [0x6a, 0xe6, 0xff],
  lumen: [0xff, 0xf3, 0x8a],
  seed: [0xff, 0x7a, 0xd9],
  spawn: [0xff, 0xff, 0xff],
  edge: [0x33, 0xaa, 0x88],
  label: [0xc8, 0xcc, 0xd4],
} as const satisfies Record<string, Rgb>;

/** 3 by 5 glyphs, rows top first, one bit per pixel with the left pixel highest. */
const GLYPHS: Readonly<Record<string, readonly number[]>> = {
  a: [2, 5, 7, 5, 5], b: [6, 5, 6, 5, 6], c: [3, 4, 4, 4, 3], d: [6, 5, 5, 5, 6], e: [7, 4, 6, 4, 7],
  f: [7, 4, 6, 4, 4], g: [3, 4, 5, 5, 3], h: [5, 5, 7, 5, 5], i: [7, 2, 2, 2, 7], j: [1, 1, 1, 5, 2],
  k: [5, 5, 6, 5, 5], l: [4, 4, 4, 4, 7], m: [5, 7, 7, 5, 5], n: [6, 5, 5, 5, 5], o: [2, 5, 5, 5, 2],
  p: [6, 5, 6, 4, 4], q: [2, 5, 5, 6, 3], r: [6, 5, 6, 5, 5], s: [3, 4, 2, 1, 6], t: [7, 2, 2, 2, 2],
  u: [5, 5, 5, 5, 7], v: [5, 5, 5, 5, 2], w: [5, 5, 7, 7, 5], x: [5, 5, 2, 5, 5], y: [5, 5, 2, 2, 2],
  z: [7, 1, 2, 4, 7], 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [6, 1, 2, 4, 7], 3: [6, 1, 2, 1, 6],
  4: [5, 5, 7, 1, 1], 5: [7, 4, 6, 1, 6], 6: [3, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7],
  9: [7, 5, 7, 1, 6], ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0],
};
const GLYPH_PIXEL = 2;

/** Every tile of a world and its entities as an image `world.height * MAP_SCALE` pixels tall, with ids labelled right of it. */
export function mapOf(world: World): MapImage {
  const columns = Math.max(...world.solids.filter((s) => s.bottom < world.height).map((s) => s.right));
  const tilesWidth = columns * MAP_SCALE;
  const width = tilesWidth + LABEL_WIDTH;
  const height = world.height * MAP_SCALE;
  const rgba = new Uint8Array(width * height * 4);

  const pixel = (x: number, y: number, [r, g, b]: Rgb) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const i = (y * width + x) * 4;
    rgba.set([r, g, b, 255], i);
  };
  /** Fills a rectangle given in tiles, y up. */
  const fill = (rect: Rect, color: Rgb, inset = 0) => {
    for (let y = Math.round((world.height - rect.top) * MAP_SCALE) + inset; y < (world.height - rect.bottom) * MAP_SCALE - inset; y++) {
      for (let x = Math.round(rect.left * MAP_SCALE) + inset; x < rect.right * MAP_SCALE - inset; x++) pixel(x, y, color);
    }
  };
  const tile = (at: Vec2, color: Rgb, tall = 1) => {
    const left = Math.floor(at.x);
    const bottom = Math.floor(at.y);
    fill({ left, right: left + 1, bottom, top: bottom + tall }, color);
  };
  const text = (label: string, x: number, yUp: number, color: Rgb) => {
    const top = Math.round((world.height - yUp) * MAP_SCALE) - 5 * GLYPH_PIXEL;
    [...label].forEach((char, n) => {
      (GLYPHS[char] ?? []).forEach((bits, row) => {
        for (let col = 0; col < 3; col++) {
          if (!(bits & (4 >> col))) continue;
          for (let d = 0; d < GLYPH_PIXEL * GLYPH_PIXEL; d++) {
            pixel(x + n * 4 * GLYPH_PIXEL + col * GLYPH_PIXEL + (d % GLYPH_PIXEL), top + row * GLYPH_PIXEL + Math.floor(d / GLYPH_PIXEL), color);
          }
        }
      });
    });
  };

  fill({ left: 0, right: width / MAP_SCALE, bottom: 0, top: world.height }, COLORS.empty);
  const { entities: e } = world;
  for (const w of e.winds) fill(w.rect, w.side < 0 ? COLORS.headwind : COLORS.tailwind);
  for (const s of world.solids) fill(s, COLORS.solid);
  for (const h of e.hazards) fill(h.rect, COLORS.thorns);
  for (const c of e.crumblers) fill(c.rect, COLORS.crumbler, 1);
  for (const h of e.hidden) fill(h.rect, COLORS.hidden, 1);
  for (const p of e.potions) tile(p.pos, COLORS[p.kind]);
  for (const s of e.seeds) tile(s.pos, COLORS.seed);
  for (const s of e.sparks) tile(s.pos, COLORS.spark);
  for (const s of e.stars) tile(s.at, COLORS.star);
  for (const s of e.shrines) tile(s.base, s.kind === 'crown' ? COLORS.crown : COLORS[s.power], 2);
  tile(world.spawn, COLORS.spawn);
  for (const section of e.sections) {
    const y = (world.height - section.bottom) * MAP_SCALE - 1;
    for (let x = 0; x < width; x++) pixel(x, y, COLORS.edge);
    text(section.id, tilesWidth + 4, section.bottom + 0.25, COLORS.edge);
  }
  for (const l of e.lanterns) {
    tile(l.base, l.dormant ? COLORS.dormant : COLORS.lantern, 2);
    text(l.id, tilesWidth + 4, l.base.y + 3, COLORS.lantern);
  }
  return { width, height, rgba };
}
