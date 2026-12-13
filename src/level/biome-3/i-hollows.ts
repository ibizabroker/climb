import type { Chunk } from '../chunk.js';

/**
 * Cracked rock and dashed ledges in the same trip: what breaks behind Umbo builds what he climbs next. Heights count from
 * the section's bottom. Bottom first, each room's one idea:
 *
 * - 5 to 11, two jobs, one jump: the jump that bumps the cracked lid also passes through the ledge under it. Step aside,
 *   and 1.2 s later the lid is gone and the ledge is a step up the hole.
 * - 11 to 23, the low step first: a crawl leads into a hollow where everything to stand on is cracked. From the low post
 *   go up under the ledge before crossing to the high post; the high post is the only way onto the ledge, and the ledge
 *   is too high to wake from it.
 * - 27 to 36, the wall that lets you home: climb onto the cracked wall, hover down through both ledges beyond it, and
 *   the wall falls in time to let Umbo back under them. Break it any other way and each ledge must be woken over thorns.
 * - 36 to 45, the floor gives way: a second crawl ends on a cracked floor under a cracked roof, with a dashed floor lying
 *   on it. Bump the roof, then be off the floor when the shadow comes: it falls, the dashed floor wakes under him, and
 *   the roof opens above.
 *
 * A fixed lantern stands at 27. Every cracked step stands over thorns, so a spent one is a fall and never a floor.
 */
export const I_HOLLOWS: Chunk = {
  id: '3i-hollows',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '#........###.....#',
    '####.............#',
    '####.............#',
    '####xxxxxxx#######',
    '#^.........#######',
    '#^.........#######',
    '#^.........#######',
    '#^..hhhhhhh#######',
    '#^..xxxxxxx#######',
    '#^..^^^^^^^^######',
    '#^..^#######.....#',
    '#^...............#',
    '#xxxx#######^...^#',
    '#^^^^#..........^#',
    '######..........^#',
    '#............hhh^#',
    '#...............^#',
    '#.........x.....^#',
    '#.........xhhh..^#',
    '#.........x.....^#',
    '#.....L...x.....^#',
    '#....######^^^^^##',
    '#..........#######',
    '#................#',
    '###..............#',
    '########........^#',
    '#^..............^#',
    '#^..............^#',
    '#^.........hhh..^#',
    '#^..............^#',
    '#^..............^#',
    '#^..xxx.........^#',
    '#^..............^#',
    '#^^^^^^^^.xxxx..^#',
    '#########^^^^^..^#',
    '#.......#####^..##',
    '#...............^#',
    '#^xxxx#######xxxx#',
    '#^xxxx#######^^^^#',
    '#^...........#####',
    '#^hh.............#',
    '#^...............#',
    '#................#',
    '########.........#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
