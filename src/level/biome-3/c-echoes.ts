import type { Chunk } from '../chunk.js';

/**
 * Echoes: big rooms that take several trips, each on what the shadow built on the trip before. Heights count from the
 * section's bottom. Each room's one idea:
 *
 * - 4 to 19, four ghost ledges: each wakes where a flight went through it, and the shadow sits on the last 1.2 s of
 *   flight, so a flight that comes down where Umbo has just landed meets it. Poke the first from the floor, the ones
 *   over and beside it from the first, each time landing somewhere new, then climb them in order. The last is too far
 *   to jump and takes a dash. Thorns wall the way up and fill the ledge's left, so nothing is skipped.
 * - 19 to 27, the chimney that grows: two dashed posts, and the shadow wakes only the part Umbo flew through. Jump
 *   through one, kick off it through the other, then kick off both. Every trip leaves them taller, so none is wasted.
 * - 35 to 44, both hands: a small rock over thorns, with a step out on each side. Hover out left and dash home over the
 *   shadow, then out right while it is busy on the left. The right one can be touched from the rock but is too high to
 *   land on, so the left one comes first. The thorn on its end stops a kick off it.
 * - 47 to 56, round and up: each step is reached only from the one across the briar. Touch it, fall, run back under, and
 *   go one step further.
 * - 57 to 62, the lid: the top floor is dashed, with its one open end at the right, over the way in. Jump through it,
 *   drop down the gap to the ledge below and jump back up, and by then it holds: climb through the open end onto it.
 *   Thorns hang under its left half, so nothing there can jump high enough to kick off the bare left wall.
 *
 * Lanterns stand at 2 and 30. The bottom 4 rows and the top 4 rows are the seam.
 */
export const C_ECHOES: Chunk = {
  id: '3c-echoes',
  width: 18,
  rows: [
    '#................#',
    '#hhhhhhhhh.......#',
    '#^^^^^^^^........#',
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
    '#^hhh...........^#',
    '#^..............^#',
    '#^........hhhhhh^#',
    '#^..............^#',
    '#^^^hhh.........^#',
    '#^..............^#',
    '#^.......hhhhh..^#',
    '#^..............^#',
    '#^..............^#',
    '#.........########',
    '#................#',
    '######...........#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
