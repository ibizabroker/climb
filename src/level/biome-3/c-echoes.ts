import type { Chunk } from '../chunk';

/**
 * Echoes: big rooms that take several trips, each on what the shadow built on the trip before. Heights count from the
 * section's bottom. Each room's one idea:
 *
 * - 4 to 19, three storeys: brush the floor above early, run to its open end, and by then it holds. Too fast, and Umbo
 *   drops through it onto the shadow. A thorned wall at each open end stops a climb past the sleeping floors.
 * - 19 to 27, the chimney that grows: two dashed posts, and the shadow wakes only the part Umbo flew through. Jump
 *   through one, kick off it through the other, then kick off both. Every trip leaves them taller, so none is wasted.
 * - 35 to 44, both hands: a small rock over thorns, with a step out on each side. Hover out left and dash home over the
 *   shadow, then out right while it is busy on the left. The right one can be touched from the rock but is too high to
 *   land on, so the left one comes first. The thorn on its end stops a kick off it.
 * - 47 to 59, round and up: each step is reached only from the one across the briar. Touch it, fall, run back under, and
 *   go one step further.
 *
 * Lanterns stand at 2 and 30. The bottom 4 rows and the top 4 rows are the seam.
 */
export const C_ECHOES: Chunk = {
  id: '3c-echoes',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '############.....#',
    '#^..............^#',
    '#^..............^#',
    '#^...........hhh^#',
    '#^..............^#',
    '#^..............^#',
    '#^..hhh.........^#',
    '#^......^^^.....^#',
    '#^......^#^.....^#',
    '#^......^#^..hhh^#',
    '#................#',
    '#................#',
    '#...##############',
    '#................#',
    '#................#',
    '###########......#',
    '#^..............^#',
    '#^..............^#',
    '#^........^hhhhh^#',
    '#^..............^#',
    '#^hhh...........^#',
    '#^..............^#',
    '#^..............^#',
    '#^^^^^####^.....^#',
    '#############....#',
    '#................#',
    '#..........####..#',
    '#................#',
    '#.......L........#',
    '############.....#',
    '#####^...........#',
    '#####^...........#',
    '#####^..h...h#####',
    '#####^..h...h...^#',
    '#####^..h...h...^#',
    '#####^..h...h...^#',
    '#####^..h...h...^#',
    '#####^..h...h...^#',
    '#................#',
    '#................#',
    '#....#############',
    '#^..............^#',
    '#^..............^#',
    '#^hhhhhhhhhhh...^#',
    '#^..............^#',
    '#^..............^#',
    '#^...hhhhhhhhhhh^#',
    '#^..............^#',
    '#^..............^#',
    '#^..hhhhhhhhh...^#',
    '#^..............^#',
    '#................#',
    '#.........########',
    '#................#',
    '######...........#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
