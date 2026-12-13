import type { Chunk } from '../chunk.js';

/**
 * The ruin, the exam before the last climb. Almost all the footing is cracked, so a room can be crossed once. Heights are
 * the section's own. Bottom first, each room's one idea:
 *
 * - 2 to 13, one jump, two jobs: the jump off the step goes through the dashed ledge and bumps the lid over it.
 * - 7 to 15, the roof before the floor: the way up on the far left is plugged by a cracked block, over a cracked floor
 *   over thorns. Whoever lands first loses the floor first. Dash in under the overhang to touch the block's near end,
 *   then drop, run, and go up where it was. The overhang stops a kick home from it, so the floor has to be crossed.
 * - 17 to 23, the floor changes hands: a dashed bridge lies on a cracked one, and it cannot wake while he is in it. Run
 *   to the end and be off the floor when the shadow steps on, then come down on the bridge. From the cracked one the
 *   way out is too high but for a dash at the very top of the jump, and thorns line the walls.
 * - 31 to 58, the chase: ride the wind over, and nothing after that stays. Each floor, step and hold falls 1.2 s after he
 *   touches it. The wind and the thorned lips mean nobody gets back to the lantern with the first floor gone. Walls are
 *   bare or cracked only where a kick is meant, so the floors cannot be skipped. One long leap ends it on solid rock.
 * - 58 to 63, wake it before you stand: the way on is a long dashed roof, asleep. A crumbler stands under it by the rock,
 *   and a cracked stone at the far end of a wind that blows away from the rock. Only the stone reaches the roof, and only
 *   once. Hop from the crumbler up through the roof and ride the wind down to the stone: the shadow wakes the roof before
 *   it reaches the stone. Go to the stone first and it is gone before the roof wakes, with no way back against the wind.
 *
 * Lanterns stand at 2 and 26.
 */
export const K_RUIN: Chunk = {
  id: '3k-ruin',
  width: 18,
  rows: [
    '#^...............#',
    '#^..^hhhhhhhh^^^^#',
    '#^..<<<<<<<<<...^#',
    '#^..<<<<<<<<<...^#',
    '#^xx<<<<===<<...^#',
    '#^.....>>>>>>...^#',
    '#^.....>>>>>>...^#',
    '#^.....>>>>>>#####',
    '#^.....>>>>>>...^#',
    '#^.....>>>>>>...^#',
    '#x..xxx.........^#',
    '#x..............^#',
    '#x..............^#',
    '#x..............^#',
    '#^........xxx...x#',
    '#^.....xxx......x#',
    '#^..xxx.........x#',
    '#^..............x#',
    '#^..............^#',
    '#^..............^#',
    '#.........xxx...^#',
    '#......xxx......^#',
    '#...xxx.........^#',
    '#...............^#',
    '#...............^#',
    '#...............^#',
    '#...............^#',
    '#................#',
    '#...xxxxxxxxx....#',
    '#^^^^^^^^^^^.....#',
    '############^....#',
    '#...>>>>>>>>>>>>>#',
    '#...>>>>>>>>>>>>>#',
    '#...>>>>>>>>>>>>>#',
    '#...###^.....xxxx#',
    '#...###^^^^^^^^^^#',
    '#...##############',
    '#................#',
    '#....L..........^#',
    '#######.........^#',
    '#######.........^#',
    '#######.........^#',
    '#############...^#',
    '#...............^#',
    '#...............^#',
    '#......hhhhhhhhhh#',
    '#......xxxxxxxxxx#',
    '#......#^^^^^^^^^#',
    '#.....############',
    '#.....#^.........#',
    '#...###^.........#',
    '#...###^.........#',
    '#xxxxx....^#.....#',
    '#xxxxx....^#.....#',
    '#..^##....^#.....#',
    '#..^##....^#xxxxx#',
    '#.........^#....^#',
    '#.........^#hh..^#',
    '#xxxxxxxxx^#....^#',
    '#^^^^^^^^^^#.....#',
    '############...###',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
