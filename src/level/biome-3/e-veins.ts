import type { Chunk } from '../chunk';

/**
 * Where Umbo comes to need the shadow: every room's way up is a ledge it wakes. Bottom first, each room's one idea:
 *
 * - 2 to 15, the bridge: come up through the near end of the long ledge, hop over the shadow, and walk out on it against
 *   a wind too strong to fly. The footing under it falls, so a bridge shut from below ends in the thorns.
 * - 19 to 30, the last door: the low door shuts behind whoever uses it, and the Wisp is too good a jump to spend on
 *   leaving the cell. Drop in over the wall, and keep the door for the way out. The cell's floor falls too.
 * - 37 to 46, reach first: from each step touch the one two ahead, at its far end, then cross. The thorn at the end of
 *   the top ledge stops a kick off it.
 * - 48 to 58, two crossings: the high flight out wakes the high step, and the low dash home, under the shadow,
 *   the low one.
 *
 * Lanterns stand at 2 and 34.
 */
export const E_VEINS: Chunk = {
  id: '3e-veins',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '#^..........hh^###',
    '#^...............#',
    '#^........hh.....#',
    '#.........hh.....#',
    '#................#',
    '#....###^^^^^^####',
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
    '#^^^^#^^####...###',
    '#^..<<<<<<<<<....#',
    '#^..<<<<<<<<<....#',
    '#^..<<<<<<<<<.####',
    '#...<<<<<<<<<....#',
    '#...<<<<<<<<<....#',
    '####hhhhhhhhh....#',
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
