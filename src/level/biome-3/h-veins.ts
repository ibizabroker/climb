import type { Chunk } from '../chunk.js';

/**
 * Where Umbo comes to need the shadow: every room's way up is a ledge it wakes. Bottom first, each room's one idea:
 *
 * - 2 to 15, the bridge: come up through the near end of the long ledge, hop over the shadow, and walk out on it against
 *   a wind too strong to fly. Two tiles beside it stay open, so a bridge shut from below can still be climbed onto.
 * - 19 to 30, the last door: the low door shuts behind whoever uses it, and the Wisp is too good a jump to spend on
 *   leaving the cell. Drop in over the wall, and keep the door for the way out. The cell's floor falls too, and a hole
 *   under it drops to the bridge with the Wisp in hand: the long way round for whoever shut the door.
 * - 37 to 46, reach first: from each step touch the one two ahead, at its far end, then cross. The thorn at the end of
 *   the top ledge stops a kick off it.
 * - 48 to 58, the wall it builds: the lip under the way out is too high, and the only thing near it is a dashed column.
 *   Dash through the column to the far shelf, come home past the shadow, and the column is solid where the dash
 *   crossed it. Jump at it and kick off to the lip.
 *
 * Lanterns stand at 2 and 34.
 */
export const H_VEINS: Chunk = {
  id: '3h-veins',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#^......#...h...^#',
    '#^..........h...^#',
    '#^..........h...^#',
    '#^..............^#',
    '#^..............^#',
    '#^..............^#',
    '#....###^^^^^^####',
    '#....#############',
    '#....#############',
    '###..............#',
    '###..............#',
    '#######^.........#',
    '#...............^#',
    '#^..............^#',
    '#^............hh^#',
    '#^..............^#',
    '#^...hh.........^#',
    '#^..............^#',
    '#^.........hhh..^#',
    '#^...............#',
    '#^^^^^^###.......#',
    '##########.......#',
    '#.............L..#',
    '#...........######',
    '###...############',
    '#...............^#',
    '#...............^#',
    '#######.........^#',
    '#^..............^#',
    '#^..............^#',
    '#^..............^#',
    '#^..............^#',
    '#^..............^#',
    '#^.....^##......^#',
    '#^.....^##......^#',
    '#^.....^##.......#',
    '#^.....^##.....###',
    '#....w..hh.....###',
    '#=======####...###',
    '#^...#^^####...###',
    '#^..<<<<<<<<<....#',
    '#^..<<<<<<<<<....#',
    '#^..<<<<<<<<<.####',
    '#...<<<<<<<<<....#',
    '#...<<<<<<<<<....#',
    '###..hhhhhhhh....#',
    '#......^^^^^^^^^^#',
    '#......###########',
    '#...===###########',
    '#...^^^###########',
    '#................#',
    '#................#',
    '####.............#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
