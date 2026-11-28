/**
 * Style C, crisp geometric glow. Every colour the world draws, in one place, so the style guide can quote it.
 * Scenery outside the column must stay clear of the column frame and Umbo's palette, which the column-frame
 * check counts there, and of the collision box's magenta, which player-spawn looks for anywhere on screen.
 */
export const NEON = {
  skyLow: 0x050b24,
  skyMid: 0x0d0630,
  skyHigh: 0x24083f,
  shardFar: 0x110b3a,
  shardFarLit: 0x1c1458,
  shardNear: 0x070519,
  shardNearLit: 0x120d38,
  fog: 0x3a1670,
  haze: 0x1a1048,
  cyan: 0x19d9ff,
  magenta: 0xff2a7a,
  terrainDeep: 0x141a4e,
  terrainLit: 0x3946b4,
  rimTop: 0x6ff5ff,
  rimSide: 0x8a4dff,
  rimBottom: 0x5a1a9a,
  umboLight: 0x9fe8ff,
  columnTint: 0x04061a,
  /** Greener than blue, which no mix of the scenery's colours is, so the frame never shows outside the column. */
  frame: 0x3cf0b4,
} as const;
