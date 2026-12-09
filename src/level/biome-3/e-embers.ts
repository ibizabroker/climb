import type { Chunk } from '../chunk';

/**
 * Crumblers and the shadow. A fallen crumbler grows back on its own clock, and the shadow only walks while Umbo does.
 * Heights count from the section's bottom. Each room's one idea:
 *
 * - 5 to 17, the stone comes back: the dashed step can only be touched from the stone, and the stone is gone by the
 *   time he falls. Run to the island's right end and stand there: the stone grows back and the shadow does not move.
 * - 17 to 29, the lid's other end: the crumbler shuts the way up on the right, and runs under the rock to the left.
 *   Stand on that end, fall through the dashed ledge, and climb what the shadow wakes before the lid is back.
 * - 29 to 39, the floor under the floor: thorns hang too low to pass on the crumbler, and high enough to pass one tile
 *   down. Let it drop him over the gap in the thorns, come round, and walk on the dashed floor below it.
 * - 39 to 47, two stones: down off the wall through the dashed ledge, over both stones, and back up onto it.
 *
 * Lanterns stand at 2 and 29. The bottom 4 rows and the top 4 rows are the seam.
 */
export const E_EMBERS: Chunk = {
  id: '3e-embers',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '#.....############',
    '#.......##.......#',
    '#......^##.......#',
    '####...^##.......#',
    '#^.....^##.......#',
    '#^..........##...#',
    '#^...hhhhhhh#....#',
    '#^..........#....#',
    '#^..........#..###',
    '#^===.....==#....#',
    '#^^^^^^^^^^^#....#',
    '##############...#',
    '#........##......#',
    '#........^^......#',
    '#...#========^####',
    '#...#hhhhhhhh^####',
    '#...#^...........#',
    '#...#^...^^^^^^^^#',
    '##..#^...^########',
    '#................#',
    '#.L..............#',
    '############.....#',
    '#.......####.....#',
    '#.......####.....#',
    '#....==========###',
    '#...............^#',
    '#...............^#',
    '###......hhhhhh.^#',
    '#...............^#',
    '#...............^#',
    '#....#############',
    '#................#',
    '#................#',
    '#####............#',
    '#^..............^#',
    '#^..............^#',
    '#^....hhh.......^#',
    '#^..............^#',
    '#^..............^#',
    '#^........===...^#',
    '#^..............^#',
    '#^^^^^...........#',
    '##############...#',
    '#................#',
    '#................#',
    '#.............####',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
