import type { Chunk, TileChar } from '../chunk';

const WIDTH = 18;
const LEDGE_EVERY = 3;
const LANTERN_EVERY = 60;
const LEFT = { from: 1, to: 7, stand: 3 };
const RIGHT = { from: 10, to: 16, stand: 13 };

/** Ledges alternate sides every 3 tiles of biome height, so stacked placeholders meet at any seam. */
const ledgeAt = (y: number) => (y > 0 && y % LEDGE_EVERY === 0 ? ((y / LEDGE_EVERY) % 2 === 1 ? RIGHT : LEFT) : null);

export interface PlaceholderSpec {
  readonly id: string;
  /** Biome height of the section's bottom row. */
  readonly bottom: number;
  readonly height: number;
  /** Tiles to stand on the highest ledge at or below a biome height. */
  readonly marks?: readonly { readonly y: number; readonly tile: TileChar }[];
}

/**
 * A stand-in for a Biome 1 section: a zigzag of ledges with a lantern every 60 tiles, from the first ledge of the
 * section, or from 60 in the first section, which adds the floor and the spawn as its entry.
 */
export function placeholderSection({ id, bottom, height, marks = [] }: PlaceholderSpec): Chunk {
  const rows = Array.from({ length: height }, (_, row) => {
    const y = bottom + row;
    const tiles = Array.from({ length: WIDTH }, (_, x): TileChar => (x === 0 || x === WIDTH - 1 || y === 0 ? '#' : '.'));
    const ledge = ledgeAt(y);
    if (ledge) tiles.fill('#', ledge.from, ledge.to + 1);
    return tiles;
  });
  const standOn = (y: number, tile: TileChar) => {
    let ledgeY = y;
    while (ledgeY > bottom && !ledgeAt(ledgeY)) ledgeY--;
    const ledge = ledgeAt(ledgeY) ?? LEFT;
    rows[ledgeY + 1 - bottom]![ledge.stand] = tile;
  };
  if (bottom === 0) rows[1]![LEFT.stand] = 'S';
  const first = bottom === 0 ? LANTERN_EVERY : bottom + (LEDGE_EVERY - (bottom % LEDGE_EVERY)) % LEDGE_EVERY;
  for (let y = first; y + 2 < bottom + height; y += LANTERN_EVERY) standOn(y, 'L');
  for (const { y, tile } of marks) standOn(y, tile);
  return { id, width: WIDTH, rows: rows.map((tiles) => tiles.join('')).reverse() };
}
