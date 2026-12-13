import type { Chunk } from '../chunk.js';

/**
 * The veil's skin, where the player learns the shadow. It follows Umbo from his first step. Bottom first, each room's
 * one idea:
 *
 * - 0 to 8, it follows: the way bends back over itself, so the shadow passes under Umbo on the steps he just left.
 *   Nothing else kills.
 * - 8 to 17, out and home: out over thorns against the wind with a dash, and home above the line he came on. Hanging on
 *   the far wall for most of a second lets the shadow meet him.
 * - 17 to 28, the look: the mouth is inside the sleeping bridge, so Umbo falls through it to a safe floor. The shadow
 *   walks out after him, and the bridge turns solid over his head. Climb the block on the left onto it and up the hole.
 *   The hole is too far from every wall to kick into, so only the bridge leads there.
 * - 28 to 34, over its head: out through the ledge, home over the shadow's head with the dash, and up the ledge it
 *   woke. Thorns guard the top ledge's end, so a kick off it cannot stand in for the ledge.
 * - 38 to 44, a dead end: go in through the ledge, and come out under the shadow as it jumps.
 * - 44 to 54, one wall: two dash climbs with the shadow one climb below. A long slide meets it.
 * - 54 to 65, the island: jump through the ledge, and a second hop meets the shadow. Leave by the left end, hover back
 *   under the island, dash to the pad, and come round again.
 * - 65 to 68, the lid: the last ledge is asleep and the walls above the pad are thorns, so only the shadow can build the
 *   way up. Jump from the pad's left end and dash left through the ledge, drop to the island, and come back to the pad
 *   while the shadow flies the same line and wakes it. Then hop up onto it.
 */
export const A_SKIN: Chunk = {
  id: '3a-skin',
  width: 18,
  sick: true,
  rows: [
    '#................#',
    '#^hhhhhhh.......^#',
    '#^..............^#',
    '#^..............^#',
    '#^.........#######',
    '#^..............^#',
    '#^..............^#',
    '#^....hh........^#',
    '#^...............#',
    '#^...............#',
    '#^....####.......#',
    '#^...............#',
    '#................#',
    '#................#',
    '#.....^^^........#',
    '#.....############',
    '#.....^###########',
    '#.....^###########',
    '#.....^###########',
    '#.....^###########',
    '#.....^###########',
    '#.....^###########',
    '#.....^###########',
    '#................#',
    '#................#',
    '###########...####',
    '#...............^#',
    '#...............^#',
    '#..........hhh..^#',
    '#...............^#',
    '#..............^^#',
    '#...##############',
    '#................#',
    '#................#',
    '#...............^#',
    '#####^..........^#',
    '#...............^#',
    '#...............^#',
    '#.........hhh....#',
    '#................#',
    '#...L........^^###',
    '#####..###########',
    '#.........########',
    '#.........####...#',
    '#...hhhhhhhhhhh..#',
    '#<<<<<<<<<<<###..#',
    '#<<<<<<<<<<<#....#',
    '#<<<<<<<<<<<#....#',
    '#<<<<<<<<<<<#....#',
    '###..............#',
    '###..............#',
    '###..............#',
    '##############...#',
    '##..>>>>>>>>.....#',
    '#^^.>>>>>>>>.....#',
    '###.>>>>>>>>######',
    '###.>>>>>>>>.....#',
    '###.>>>>>>>>.....#',
    '###.>>>>>>>>.....#',
    '###.>>>>>>>>.....#',
    '###.>>>>.........#',
    '#^^^^^^^#####....#',
    '########.........#',
    '#................#',
    '#..............###',
    '#................#',
    '#..S.L...........#',
    '######......######',
    '##################',
  ],
};
