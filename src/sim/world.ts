import { parseChunk, type Chunk } from '../level/chunk';
import type { Rect, Vec2 } from './types';

export const FALL_LIMIT_TILES = 32;

export interface World {
  readonly solids: readonly Rect[];
  /** Where the player's feet start. */
  readonly spawn: Vec2;
  /** Tiles the player may fall from the highest point since last standing before dying. */
  readonly fallLimit: number;
  readonly height: number;
}

export function worldOf(chunk: Chunk): World {
  const level = parseChunk(chunk);
  return {
    solids: level.solids,
    spawn: level.spawn,
    fallLimit: FALL_LIMIT_TILES,
    height: level.height,
  };
}
