import type { Chunk } from '../chunk.js';

/**
 * The last climb. One lantern at its foot, and from there to 55 almost nowhere to stand. Heights are the section's own.
 * Bottom first, each room's one idea:
 *
 * - 2 to 12, heads down: a dashed roof hangs under the only opening, far left. 1.2 s after he brushes any of it, the
 *   shadow has shut all but two tiles by the left wall. Cross low for the wide way, or squeeze up the narrow one.
 * - 12 to 22, old hands: Biome 1's walls and Biome 2's wind, with the shadow behind.
 * - 22 to 28, its turn: a dead end behind a low mouth. Go in through the ledge, let the shadow follow him in, come back
 *   under it, climb what it woke, and dash out over the thorns.
 * - 28 to 34, no floor to go back to: up through the ledge, down the wall, and back onto it, over a crumbler.
 * - 34 to 40, small steps: the lower ledge is a step and the upper one a lid. Hop through the lower one only. A full jump
 *   wakes both, and then the way up is round the lid's right end, from the end of the step.
 * - 40 to 46, close behind: one dash climb and a short ride to a rock two tiles wide.
 * - 46 to 55, the ring: drop through the ledge, go round again, and land where the shadow has just been.
 * - 55 to 80, the last room: a lantern, a wind ride over thorns onto cracked rock, and no way back. Cracked rock holds
 *   until the shadow reaches it, so every footing is spent once. Kick off the bare wall to the cracked step and jump to
 *   the right crumbler, which shakes. Jump through the sleeping ledge and fall onto the cracked slab. Stand still there
 *   until the crumbler grows back: the shadow stands too, the ledge stays asleep and the slab holds. Then go round the
 *   crumbler's right face and up onto the ledge as the shadow wakes it. The door over it is plugged with cracked rock.
 *   Bump it, step down to the left crumbler and jump back while the shadow takes its turn at the plug.
 */
export const L_CAP: Chunk = {
  id: '3l-cap',
  width: 18,
  rows: [
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#..........O.....#',
    '######...#########',
    '######...#########',
    '######...#########',
    '######xxx#########',
    '#^..............^#',
    '#^..............^#',
    '#^..............^#',
    '#^....hh........^#',
    '#^....^.........^#',
    '#^....^.........^#',
    '#^.==.^.==......^#',
    '#^....^.........^#',
    '#^...............#',
    '#^.....xxxx.xx...#',
    '#^^^^^^^^^^^^^...#',
    '##############...#',
    '#....>>>>>>>>>...#',
    '#....>>>>>>>>>...#',
    '#....>>>^>>>>>...#',
    '#....####^^^^^xxx#',
    '#........#####^^^#',
    '#.............####',
    '#####............#',
    '#####..........###',
    '#####.........L..#',
    '#####...##########',
    '#^...............#',
    '#^...............#',
    '#^...hhh.........#',
    '#^>>>............#',
    '#>>>>.........^^^#',
    '#>>>>.......######',
    '#>>>>...........^#',
    '#>>>>...........^#',
    '#>>>>##.........^#',
    '#>>>>...........^#',
    '#...............^#',
    '#...............^#',
    '#...............^#',
    '#^^........^^^^^^#',
    '######.....#######',
    '#.....hhh..>>>>>^#',
    '#..........>>>>>^#',
    '#.....hhhh.>>>>>^#',
    '#........>>>>>>>.#',
    '#........>>>>>>>>#',
    '#########>>>>>>>>#',
    '###^.....>>>>>>>>#',
    '###^.....>>>>>>>>#',
    '###^........hhh..#',
    '###..............#',
    '###^....^^......^#',
    '####....##=====.^#',
    '#^.......^#^....^#',
    '#^.......^#^....^#',
    '#^..hhh..^#^....^#',
    '#...............^#',
    '#...............^#',
    '#############....#',
    '#>>>>>>>>>>>.....#',
    '#>>>>>>>>>>>.....#',
    '#>>>>>>>>>>>.....#',
    '#>>>>>>>>>>>.....#',
    '#>>>>>>>>>>>.....#',
    '#>>>>>>>>>>>===..#',
    '#>>>>>>>>>>>.....#',
    '#....^^^^^^^^^^^^#',
    '#....#############',
    '#..hhhhhhhhhhhhhh#',
    '#.....<<<<<<<<...#',
    '#.....<<<<<<<<...#',
    '#.....<<<<<<<<...#',
    '#.....<<<<<<<<...#',
    '#..====<<<<<<<...#',
    '#^^^^^^^^^.......#',
    '##########.......#',
    '#................#',
    '#............L...#',
    '#^........########',
    '#^...............#',
  ],
};
