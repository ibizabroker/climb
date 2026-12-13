import type { Chunk } from '../chunk.js';

/**
 * Biome 3's third section, where the shadow's work is what Umbo climbs. Bottom first, each room's one idea:
 *
 * - 5 to 14, the block it leaves: the rock is thorned as high as a jump goes. Jump through the block, come back under
 *   the shadow, climb onto what it woke, and jump for the bare rock above the thorns.
 * - 14 to 32, the dive: up the shaft and off the lip. One flight, out through the far step and back through the near
 *   one, builds both stairs.
 * - 30 to 37, the lift: a dead end one can only fall into, under a dashed chimney lined with thorns. Jump on the spot
 *   and hover, and the shadow comes in below and wakes the floor one higher. Jump again, and it jumps after him and
 *   wakes every row under his feet. The floor outside the chimney falls, so a chimney shut from outside kills. The
 *   dashed floor reaches five tiles out to wake in time even after a dash in.
 * - 37 to 46, the trapdoor: the bridge is too high to touch from below. Fall through it, go round, and walk over it.
 * - 49 to 57, before you go: the shaft ends in a drop onto a ledge that only a jump below, at the start, wakes in time.
 * - 61 to 66, the hop and the dash: the top floor is dashed, open at the right, and thorns hang under its left. Hop
 *   just through its right end to touch it. The shadow comes back along the floor behind, so jump up beside the lid
 *   and dash left from the top, out over it, to land on the lid as it wakes. *
 * The bottom 4 rows and the top 4 rows are the seam.
 */
export const D_THREADS: Chunk = {
  id: '3d-threads',
  width: 18,
  rows: [
    '#................#',
    '#hhhhhhhhh.......#',
    '#^^^^^^^^........#',
    '#................#',
    '##############...#',
    '#.......######...#',
    '#.......######...#',
    '#...#...######...#',
    '#...#...#........#',
    '#...#...#........#',
    '#...#...#.....####',
    '#...#........^####',
    '#...#.......^^####',
    '#...hhhhhhh^^#####',
    '#..........^######',
    '#..........^######',
    '#..........^######',
    '#.......^^^^######',
    '#...##############',
    '#........^########',
    '#........^########',
    '####.....^########',
    '####^............#',
    '####^^^..........#',
    '######^hhhhh##...#',
    '#............#...#',
    '#................#',
    '#................#',
    '#................#',
    '#.............L..#',
    '#...###^^^^^######',
    '#^..^#############',
    '#^hh^#############',
    '#^hh^####<<<.....#',
    '#^hh^####<<<.....#',
    '#^hh^#<<<<<^##...#',
    '###hhhhh<<<^##...#',
    '####====^^^^##...#',
    '####^^^^^^^^##...#',
    '##############...#',
    '#................#',
    '#................#',
    '#...............^#',
    '#...##..........^#',
    '#...#......hhhh.^#',
    '#...#^..........^#',
    '#...#^..........^#',
    '#...#^.hhh......^#',
    '#...#^..........^#',
    '#...#^..........^#',
    '#...##############',
    '#...............^#',
    '#...............^#',
    '####............^#',
    '####............^#',
    '####............^#',
    '####............^#',
    '####^...hh......^#',
    '####^...hh......^#',
    '####^............#',
    '####^............#',
    '####.............#',
    '############.....#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
