import type { Chunk } from '../chunk.js';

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
 * The climbs between those rooms are rooms too:
 *
 * - 2 to 8, wake it from below: the step from the stone up to the gap is a dashed ledge, and the stone is gone before
 *   the shadow could reach it from there. Hop into the step from the floor, in the lantern's light, and keep moving
 *   until the shadow wakes it. Then the stone, the step and the gap.
 * - 17 to 25, down the hole to get up: the step to the crumblers is a dashed ledge over the hole in the shelf. Hop up
 *   beside it, fall back through it and the hole, and climb again. By then the shadow has woken it. The thorns on the
 *   left wall leave no way up but the step.
 * - 46 to 53, keep the lid asleep: the long stone drops him through a dashed lid into a cell, and the only way back
 *   up is through the lid. Stand still until the stone is back, so the shadow waits above the lid, then go up through
 *   it before the shadow follows and shuts it.
 *
 * Lanterns stand at 2 and 29. The bottom 4 rows and the top row are the seam.
 */
export const E_EMBERS: Chunk = {
  id: '3e-embers',
  width: 18,
  rows: [
    '#................#',
    '#############...^#',
    '#.....####......^#',
    '#........#......^#',
    '#...==========..^#',
    '#......^hhhhhhhh^#',
    '#......^........^#',
    '####...^##########',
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
    '#^..............^#',
    '#^..............^#',
    '#^hhh....hhhhhh.^#',
    '#^..............^#',
    '#^..............^#',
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
    '#^^^^^........#..#',
    '##############...#',
    '#...............^#',
    '#..............h^#',
    '#...........==..^#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
