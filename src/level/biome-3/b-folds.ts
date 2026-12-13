import type { Chunk } from '../chunk.js';

/**
 * Four rooms where the shadow stops being only a threat and starts to build. Bottom first, each room's one idea:
 *
 * - 8 to 19, build it tall: each brick wakes by itself, so a higher jump into the column leaves a taller tower.
 * - 22 to 26, float: the tunnel takes a dash and ends in a nook with a dashed floor. A ledge will not wake while he is
 *   in it, so jump and hover while the shadow comes in below. The tunnel is two tall, so a floor woken from outside is
 *   a way in and not a shut door. The bridge asks for the same over thorns.
 * - 30 to 34, the bridge: one touch wakes all ten tiles, and he arrives inside its end. Wait off the floor, on the wall
 *   above, until the shadow comes in under him. The low roof and the headwind stop a flight over the thorns.
 * - 37 to 46, through it, up the wall once, and back onto it. The harder one of these is in the last section.
 * - 44 to 47, the high ledge: the ledge to leave by is asleep, with thorns up both walls and on the wall's top, so the
 *   old dash across at the foot of the ledge builds nothing. Dash across at the top of the wall jump, through where the
 *   ledge will be, drop onto the bridge, and go up the moment the shadow wakes it.
 */
export const B_FOLDS: Chunk = {
  id: '3b-folds',
  width: 18,
  rows: [
    '#................#',
    '#^hhhhhh........^#',
    '#^..............^#',
    '#^^.............^#',
    '###.<<<<<<<.....^#',
    '###.<<hhhh<.....^#',
    '###.<<<<<<<.....^#',
    '###.<<<<<<<......#',
    '###.<<<<<<<......#',
    '###^^^^^^........#',
    '##############...#',
    '#......#######...#',
    '#......#######...#',
    '#......#######...#',
    '#......<<<<<<<...#',
    '#......<<<<<<<...#',
    '#....hhhhhhhhhh..#',
    '#...###^^^^^^^^###',
    '#....#############',
    '#...............^#',
    '#............^..^#',
    '#############^..^#',
    '#........####^..^#',
    '#...............^#',
    '#..........hhhhhh#',
    '#......###^^^#####',
    '####.............#',
    '#................#',
    '#########..>######',
    '#^.........>>>>>^#',
    '#^.........>>>>>^#',
    '#^.......hh>>>>>^#',
    '#^.......hh>>>>>.#',
    '#........hh>>>>>.#',
    '#....<<<<hh>>>>>.#',
    '#....<<<<hh>>>>>.#',
    '####.<<<<hh>>>>>.#',
    '####.<<<<hh>>>>>.#',
    '####.........^^^^#',
    '####...###########',
    '#................#',
    '#................#',
    '######...........#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
