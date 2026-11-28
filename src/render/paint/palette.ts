/**
 * Style B, soft painted layers: a cool dusk forest of teal and slate, warmed by peach haze low down
 * and by Umbo's lantern light. Terrain is warm umber stone under sage moss, so it reads in front of
 * the cool backdrop without a hard outline.
 */
export const PAINT = {
  /** Sky by tower height, bottom to top: rose haze, misty teal, dusk slate, night indigo. */
  sky: [0xe6b3a6, 0x9cc3c0, 0x5a7fa0, 0x2e3466],
  /** Painted scenery masses, far to near. */
  layers: [0x8fb3bf, 0x6b9ea3, 0x4e8a7f, 0x356b5e, 0x22473f],
  /** Sunlight on the scenery masses' upper-left edges. */
  rim: 0xdfe3a6,
  fog: 0xcfdcd4,
  fogWarm: 0xf0cfc8,
  /** The low sun's glow and the light on the clouds, rose leaning lilac. */
  glow: 0xf2cdd6,
  rock: { light: 0xa88a70, mid: 0x856a58, deep: 0x54424a, cool: 0x6f6878 },
  moss: { light: 0xb3c487, mid: 0x7f9c5d, deep: 0x546f4b },
  /** The gameplay column's back wall: the scenery shows through it, cooled and dimmed. */
  veil: 0x2c4447,
  umboLight: 0xffcf86,
  pollen: 0xe6d88f,
  petal: 0xeea4a0,
} as const;
