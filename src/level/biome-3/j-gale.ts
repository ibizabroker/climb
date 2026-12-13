import type { Chunk } from '../chunk.js';

/**
 * The gale: cracked walls in the wind, some to lose and some to keep. Bottom first, each room's one idea:
 *
 * - 4 to 15, the foot of the wall: a cracked wall shuts the thorned tunnel and reaches down through its floor, a cracked
 *   windbreak stands in the wind short of it, and a cracked plug fills the shaft under the tunnel's hole. The windbreak
 *   goes first, or the wind never reaches the wall: bump it from the step, ride through and touch the foot, then bump the
 *   plug from the left floor. Each trip is the shadow's next, so it catches up while Umbo makes the next one. The thorned
 *   roof leaves only a hard juggle to wait it out up there. Thorns line the far side of the shaft the foot leaves, so
 *   nothing climbs it to the tunnel's mouth.
 * - 17 to 27, the wall you lose: ride out to it and kick up it, as the wind brings Umbo back each time. When it goes, the
 *   wind throws him through the gap, so be high by then. Thorns stand behind its lower half.
 * - 35 to 45, the stone home: the foot is across a pit, and the way home is against the wind, off one crumbler. Landing
 *   on it on the way out spends it. Then through the tunnel above, as in the first room.
 * - 48 to 57, the wall you keep: ride low under the wall's end, then kick up its far side. A brush on the way under
 *   breaks it halfway up the climb.
 * - 56 to 61, the roof you wake: the landing under the next lantern is a dashed ledge. Fly up through it from the left
 *   floor, then go round by the pillar, and the shadow has made it a floor by the time Umbo is on the pillar.
 *
 * A wall that is needed whole is too far upwind to touch and come home from, so no room can be left alive with its wall
 * spent. Lanterns stand at 2 and 28.
 */
export const J_GALE: Chunk = {
  id: '3j-gale',
  width: 18,
  rows: [
    '#................#',
    '#hhhhhhh.........#',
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
    '#xxx..>>>>>x>x^###',
    '#xxx..>>>>>x>x^###',
    '###...>>>>>x>.^###',
    '#................#',
    '#................#',
    '#####.####.......#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
