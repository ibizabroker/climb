import type { Powers } from '../sim/run-types.js';
import type { Rect, Side, Vec2 } from '../sim/types.js';
import type { EntityDrafts, PotionKind, Power } from './entities.js';

export interface Chunk {
  readonly id: string;
  readonly width: number;
  /** Top row first, one character per tile from `TILES`. */
  readonly rows: readonly string[];
  /**
   * The powers every run of the world starts with, as Umbo arrives from the biome below. Only the bottom chunk, the
   * one with the spawn, may name them. None when absent.
   */
  readonly entry?: Powers;
  /** Every run of the world starts sick, with the shadow loose behind Umbo. Read from the bottom chunk only. */
  readonly sick?: true;
}

export type Tile =
  | { readonly kind: 'solid' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'spawn' }
  | { readonly kind: 'lantern'; readonly dormant: boolean }
  | { readonly kind: 'thorns' }
  | { readonly kind: 'crumbler' }
  | { readonly kind: 'hidden' }
  | { readonly kind: 'cracked' }
  | { readonly kind: 'power'; readonly power: Power }
  | { readonly kind: 'gate' }
  | { readonly kind: 'crown' }
  | { readonly kind: 'potion'; readonly potion: PotionKind }
  | { readonly kind: 'seed' }
  | { readonly kind: 'wind'; readonly side: Side }
  | { readonly kind: 'spark' };

/**
 * The tile alphabet. Thorns and each side of wind merge into rectangles like solids. Each horizontal run of crumbler or
 * hidden tiles is one platform, and each block of cracked tiles is one. Lanterns and shrines stand on the bottom of their tile, and potions, seeds and sparks
 * float at its centre.
 */
export const TILES = {
  '#': { kind: 'solid' },
  '.': { kind: 'empty' },
  S: { kind: 'spawn' },
  L: { kind: 'lantern', dormant: false },
  l: { kind: 'lantern', dormant: true },
  '^': { kind: 'thorns' },
  '=': { kind: 'crumbler' },
  h: { kind: 'hidden' },
  x: { kind: 'cracked' },
  D: { kind: 'power', power: 'dash' },
  G: { kind: 'power', power: 'glide' },
  C: { kind: 'gate' },
  O: { kind: 'crown' },
  f: { kind: 'potion', potion: 'feather' },
  e: { kind: 'potion', potion: 'ember' },
  w: { kind: 'potion', potion: 'wisp' },
  u: { kind: 'potion', potion: 'lumen' },
  '*': { kind: 'seed' },
  '<': { kind: 'wind', side: -1 },
  '>': { kind: 'wind', side: 1 },
  k: { kind: 'spark' },
} as const satisfies Readonly<Record<string, Tile>>;

export type TileChar = keyof typeof TILES;

export function isTileChar(char: string): char is TileChar {
  return Object.hasOwn(TILES, char);
}

/** One chunk in its own coordinates, y up from its bottom row. Drafts are in level order: bottom row first, then left to right. */
export interface ChunkLevel {
  readonly width: number;
  readonly height: number;
  readonly solids: readonly Rect[];
  /** Bottom-centre of the `S` tile, or null for a chunk without one. */
  readonly spawn: Vec2 | null;
  readonly drafts: Omit<EntityDrafts, 'sections'>;
}

/** A block grows down while the run below spans the same columns. A row stays one tile tall. */
type Merge = 'block' | 'row';

interface Run {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

function rectsOf(chunk: Chunk, char: TileChar, merge: Merge): Rect[] {
  const height = chunk.rows.length;
  const rects: Rect[] = [];
  let open: Run[] = [];
  chunk.rows.forEach((row, index) => {
    const bottom = height - 1 - index;
    const runs: Run[] = [];
    let start = -1;
    for (let x = 0; x <= row.length; x++) {
      const inside = row[x] === char;
      if (inside && start < 0) start = x;
      if (!inside && start >= 0) {
        runs.push({ left: start, right: x, bottom, top: bottom + 1 });
        start = -1;
      }
    }
    if (merge === 'row') {
      rects.push(...runs);
      return;
    }
    const next: Run[] = [];
    for (const run of runs) {
      const above = open.find((o) => o.left === run.left && o.right === run.right);
      if (above) {
        above.bottom = run.bottom;
        next.push(above);
      } else {
        next.push(run);
      }
    }
    for (const o of open) if (!next.includes(o)) rects.push(o);
    open = next;
  });
  rects.push(...open);
  return rects;
}

/** Solids keep discovery order, which seeds the peeper placement. The rest list bottom row first, then left to right. */
function bottomFirst(rects: Rect[]): Rect[] {
  return rects.sort((a, b) => a.bottom - b.bottom || a.left - b.left);
}

/** Each side's tiles merge apart, so two zones that touch blow their own ways. Bottom row first, then left to right. */
function windsOf(chunk: Chunk): EntityDrafts['winds'][number][] {
  const winds = (['<', '>'] as const).flatMap((char) => rectsOf(chunk, char, 'block').map((rect) => ({ rect, side: TILES[char].side })));
  return winds.sort((a, b) => a.rect.bottom - b.rect.bottom || a.rect.left - b.rect.left);
}

/** Throws on a row of the wrong width or an unknown tile. */
function checkTiles(chunk: Chunk): void {
  chunk.rows.forEach((row, index) => {
    if (row.length !== chunk.width) {
      throw new Error(`chunk ${chunk.id}, row ${index}, column ${Math.min(row.length, chunk.width)}: ${row.length} wide, expected ${chunk.width}`);
    }
    const x = [...row].findIndex((char) => !isTileChar(char));
    if (x >= 0) throw new Error(`chunk ${chunk.id}, row ${index}, column ${x}: unknown tile '${row[x]}'`);
  });
}

export function parseChunk(chunk: Chunk): ChunkLevel {
  checkTiles(chunk);
  const height = chunk.rows.length;
  let spawn: Vec2 | null = null;
  const lanterns: EntityDrafts['lanterns'][number][] = [];
  const shrines: EntityDrafts['shrines'][number][] = [];
  const potions: EntityDrafts['potions'][number][] = [];
  const seeds: EntityDrafts['seeds'][number][] = [];
  const sparks: EntityDrafts['sparks'][number][] = [];
  for (let y = 0; y < height; y++) {
    const row = chunk.rows[height - 1 - y]!;
    for (let x = 0; x < row.length; x++) {
      const tile: Tile = TILES[row[x] as TileChar];
      const base = { x: x + 0.5, y };
      const centre = { x: x + 0.5, y: y + 0.5 };
      if (tile.kind === 'spawn') {
        if (spawn) throw new Error(`chunk ${chunk.id}, row ${height - 1 - y}, column ${x}: more than one spawn`);
        spawn = base;
      } else if (tile.kind === 'lantern') lanterns.push({ id: `${chunk.id}:${lanterns.length}`, base, dormant: tile.dormant });
      else if (tile.kind === 'power') shrines.push({ kind: 'power', base, power: tile.power });
      else if (tile.kind === 'gate' || tile.kind === 'crown') shrines.push({ kind: tile.kind, base });
      else if (tile.kind === 'potion') potions.push({ kind: tile.potion, pos: centre });
      else if (tile.kind === 'seed') seeds.push({ id: `${chunk.id}:${seeds.length}`, pos: centre });
      else if (tile.kind === 'spark') sparks.push({ id: `${chunk.id}:${sparks.length}`, pos: centre });
    }
  }
  return {
    width: chunk.width,
    height,
    solids: rectsOf(chunk, '#', 'block'),
    spawn,
    drafts: {
      lanterns,
      hazards: bottomFirst(rectsOf(chunk, '^', 'block')).map((rect) => ({ kind: 'thorns', rect })),
      crumblers: bottomFirst(rectsOf(chunk, '=', 'row')).map((rect) => ({ rect })),
      hidden: [...bottomFirst(rectsOf(chunk, 'h', 'row')).map((rect) => ({ rect })), ...bottomFirst(rectsOf(chunk, 'x', 'block')).map((rect) => ({ rect, cracked: true as const }))],
      potions,
      shrines,
      seeds,
      winds: windsOf(chunk),
      sparks,
    },
  };
}
