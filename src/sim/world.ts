import { parseChunk, type Chunk } from '../level/chunk';
import { TALLEST_SKY_TILES } from './feel';
import type { Rect, Vec2 } from './types';

export const FALL_LIMIT_TILES = 32;

export interface World {
  readonly solids: readonly Rect[];
  /** Where the player's feet start. */
  readonly spawn: Vec2;
  /** Tiles the player may fall from the highest point since last standing or catching a wall before dying. */
  readonly fallLimit: number;
  readonly height: number;
}

function closeColumnAbove(height: number, width: number): Rect[] {
  const sky = { bottom: height, top: height + TALLEST_SKY_TILES };
  const leftSkyWall = { left: 0, right: 1, ...sky };
  const rightSkyWall = { left: width - 1, right: width, ...sky };
  const skyCeiling = { left: 0, right: width, bottom: sky.top, top: sky.top + 1 };
  return [leftSkyWall, rightSkyWall, skyCeiling];
}

export function worldOf(chunk: Chunk): World {
  const level = parseChunk(chunk);
  return {
    solids: [...level.solids, ...closeColumnAbove(level.height, chunk.width)],
    spawn: level.spawn,
    fallLimit: FALL_LIMIT_TILES,
    height: level.height,
  };
}

const FLOOR: Rect = { left: 0, bottom: 0, right: 18, top: 1 };
const LEFT_WALL: Rect = { left: 0, bottom: 1, right: 1, top: 32 };
const RIGHT_WALL: Rect = { left: 17, bottom: 1, right: 18, top: 32 };
const SPAWN_LEDGE: Rect = { left: 1, bottom: 1, right: 4, top: 3 };
const STEP_PLATFORM: Rect = { left: 6, bottom: 5, right: 9, top: 6 };
const SHAFT_WALL: Rect = { left: 12, bottom: 4, right: 13, top: 14 };
const TOP_LEDGE: Rect = { left: 5, bottom: 14, right: 13, top: 15 };

export const TEST_ROOM: World = {
  solids: [FLOOR, LEFT_WALL, RIGHT_WALL, SPAWN_LEDGE, STEP_PLATFORM, SHAFT_WALL, TOP_LEDGE],
  spawn: { x: 2.5, y: 3 },
  fallLimit: FALL_LIMIT_TILES,
  height: 32,
};
