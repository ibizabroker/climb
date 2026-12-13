import { worldOf, type World } from '../sim/world.js';
import type { ChunkStack } from './biome.js';
import { isTileChar, TILES, type Chunk, type Tile } from './chunk.js';
import type { WorldSource } from './worlds.js';

/** Most tiles of climb from one checkpoint (the spawn or a fixed lantern) to the next, or to the top. A socket may go unlit, so it does not count. */
export const LANTERN_GAP_TILES = 90;
/**
 * The tallest level the renderer's terrain is built for. The field bakes at load in time that grows with height: about 100 ms for
 * 750 tiles on a Pixel 7 preset at a quarter of CPU speed, so about half a second here. The shader's float world
 * coordinates are not the limit: drawn 16384 and 65536 tiles up, the rock showed no banding or jitter.
 */
export const MAX_LEVEL_TILES = 4096;
/** How far below a lantern, shrine, or potion the floor may be. A ledge Lumen lights is a floor to a potion, and to nothing else. */
const FLOOR_BELOW_TILES = 2;
/** How near a lantern thorns may grow, so a respawn never lands beside them. */
const THORN_CLEARANCE_TILES = 2;

export interface CheckLimits {
  /** The tallest world the renderer draws, or null while it has no limit. */
  readonly maxHeight: number | null;
}

interface Site {
  readonly chunk: Chunk;
  readonly row: number;
}

/** The stacked tiles in biome coordinates, y up, each traceable to the row an author edits. */
class Grid {
  private readonly sites: Site[] = [];

  constructor(chunks: ChunkStack) {
    for (const chunk of chunks) for (let row = chunk.rows.length - 1; row >= 0; row--) this.sites.push({ chunk, row });
  }

  get height(): number {
    return this.sites.length;
  }

  kind(x: number, y: number): Tile['kind'] | undefined {
    const site = this.sites[y];
    const char = site?.chunk.rows[site.row]?.[x];
    return char !== undefined && isTileChar(char) ? TILES[char].kind : undefined;
  }

  /** Every tile, bottom row first. */
  *tiles(): Generator<{ x: number; y: number; tile: string }> {
    for (let y = 0; y < this.sites.length; y++) {
      const site = this.sites[y]!;
      const row = site.chunk.rows[site.row]!;
      for (let x = 0; x < row.length; x++) yield { x, y, tile: row[x]! };
    }
  }

  at(x: number, y: number, message: string): string {
    const site = this.sites[Math.min(y, this.sites.length - 1)]!;
    return `chunk ${site.chunk.id}, row ${site.row}, column ${x}: ${message}`;
  }
}

/** Kinds two tiles tall, so the tile above must be open. */
const STANDING = new Set<Tile['kind']>(['lantern', 'power', 'gate', 'crown']);
const ON_FLOOR = new Set<Tile['kind']>([...STANDING, 'potion']);

function placement(grid: Grid): string[] {
  const problems: string[] = [];
  for (const { x, y, tile } of grid.tiles()) {
    const kind = grid.kind(x, y)!;
    if (STANDING.has(kind) && grid.kind(x, y + 1) === 'solid') problems.push(grid.at(x, y, `'${tile}' overlaps a solid above it`));
    const below = Array.from({ length: FLOOR_BELOW_TILES }, (_, d) => grid.kind(x, y - 1 - d));
    const floored = below.includes('solid') || (kind === 'potion' && below.includes('hidden'));
    if (ON_FLOOR.has(kind) && !floored) problems.push(grid.at(x, y, `'${tile}' has no floor within ${FLOOR_BELOW_TILES} tiles below`));
    if (kind !== 'lantern') continue;
    for (let dy = -THORN_CLEARANCE_TILES; dy <= THORN_CLEARANCE_TILES; dy++) {
      for (let dx = -THORN_CLEARANCE_TILES; dx <= THORN_CLEARANCE_TILES; dx++) {
        if (grid.kind(x + dx, y + dy) === 'thorns') problems.push(grid.at(x + dx, y + dy, `thorns within ${THORN_CLEARANCE_TILES} tiles of the lantern at column ${x}`));
      }
    }
  }
  return problems;
}

/** A socket with no spark below it can never be lit. */
function kindling(grid: Grid, world: World): string[] {
  const { lanterns, sparks } = world.entities;
  return lanterns
    .filter((l) => l.dormant && !sparks.some((spark) => spark.pos.y < l.base.y))
    .map((l) => grid.at(l.base.x - 0.5, l.base.y, "'l' has no spark below it to light it"));
}

function pacing(grid: Grid, world: World): string[] {
  const fixed = world.entities.lanterns.filter((l) => !l.dormant);
  const stops = [world.spawn.y, ...fixed.map((l) => l.base.y), world.height].sort((a, b) => a - b);
  const problems: string[] = [];
  for (let i = 1; i < stops.length; i++) {
    const gap = stops[i]! - stops[i - 1]!;
    if (gap <= LANTERN_GAP_TILES) continue;
    const what = i === stops.length - 1 ? 'the top' : 'this lantern';
    const lantern = fixed.find((l) => l.base.y === stops[i]);
    problems.push(grid.at(lantern ? lantern.base.x - 0.5 : 0, stops[i]!, `${gap} tiles of climb to ${what} since the last checkpoint, over ${LANTERN_GAP_TILES}`));
  }
  return problems;
}

/** Every problem in one world, each naming where to fix it. An empty list passes. */
export function checkWorld(source: WorldSource, limits: CheckLimits): string[] {
  const tooTall = (height: number) =>
    limits.maxHeight !== null && height > limits.maxHeight ? [`${height} tiles tall, over the render limit of ${limits.maxHeight}`] : [];
  if (source.kind === 'built') return tooTall(source.world.height);
  let world: World;
  try {
    world = worldOf(...source.chunks);
  } catch (error) {
    return [(error as Error).message];
  }
  const grid = new Grid(source.chunks);
  const problems = [...placement(grid), ...kindling(grid, world), ...(source.kind === 'biome' ? pacing(grid, world) : [])];
  const top = source.chunks.at(-1)!;
  return [...problems, ...tooTall(grid.height).map((message) => `chunk ${top.id}, row 0, column 0: ${message}`)];
}
