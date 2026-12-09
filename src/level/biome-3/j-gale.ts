import type { Chunk } from '../chunk';

/**
 * The gale: cracked walls in the wind, some to lose and some to keep. Bottom first, each room's one idea:
 *
 * - 4 to 15, the foot of the wall: a cracked wall shuts the thorned tunnel and reaches down through its floor. Touch the
 *   foot first, where a fall is safe, and the tunnel is open on arrival. The thorned roof leaves only a hard juggle to wait it out up there.
 * - 17 to 27, the wall you lose: ride out to it and kick up it, as the wind brings Umbo back each time. When it goes, the
 *   wind throws him through the gap, so be high by then. Thorns stand behind its lower half.
 * - 35 to 45, the stone home: the foot is across a pit, and the way home is against the wind, off one crumbler. Landing
 *   on it on the way out spends it. Then through the tunnel above, as in the first room.
 * - 48 to 57, the wall you keep: ride low under the wall's end, then kick up its far side. A brush on the way under
 *   breaks it halfway up the climb.
 *
 * A wall that is needed whole is too far upwind to touch and come home from, so no room can be left alive with its wall
 * spent. Lanterns stand at 2 and 28.
 */
export const J_GALE: Chunk = {
  id: '3j-gale',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '#.......##...<<<^#',
    '#.......##...<<<^#',
    '############x<<<^#',
    '###########^x<<<^#',
    '###########^x<<<^#',
    '#...>>>>>>>>x<<<^#',
    '#...>>>>>>>>>>>>^#',
    '#...>>>>>>>>>>>>^#',
    '#....^^>>>>>>>>>^#',
    '#....#^......===.#',
    '#..##^^^^^^^^^^^^#',
    '#...##############',
    '#...x^^^^^^......#',
    '#...x<<<<<<<<....#',
    '#...x<<<<<<<<....#',
    '##..x<<<<<<<<....#',
    '##..x^^^^^^......#',
    '####x##########..#',
    '####x<<<<<<<<....#',
    '####x<<<<<<<<....#',
    '####x<<<<<<<<....#',
    '####x<<<<<<^^....#',
    '####^<<<<<<^#....#',
    '####^...==.^###..#',
    '####^^^^^^^^###..#',
    '###############..#',
    '#................#',
    '#................#',
    '#.............####',
    '#.......L.....####',
    '#..###############',
    '#..x<<<###########',
    '#..x<<<###########',
    '#..x<<<###########',
    '#..x<<<###########',
    '###x<<<###########',
    '###x<<<<<<<<<....#',
    '#^^x<<<<<<<<<....#',
    '#^^x<<<<<<<<<....#',
    '#^^x<<<<<<<<<....#',
    '#^^^^^^^^^^^^....#',
    '###############..#',
    '#......^^^^^^x...#',
    '#.....>>>>>>>x...#',
    '#.....>>>>>>>x...#',
    '#.....>>>>>>>x...#',
    '#......^^^^^^x...#',
    '#...#########x####',
    '#.....>>>>>>>x...#',
    '#.....>>>>>>>x...#',
    '###...>>>>>>>....#',
    '#................#',
    '#................#',
    '#####............#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
