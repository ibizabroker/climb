import type { Chunk } from '../chunk';

/**
 * Section c, the dash shrine, biome heights 270 to 400. The bottom row's ledge at columns 1 to 7 and the top row's at
 * 10 to 16 are where the placeholders put them, so the sections below and above meet it at their seams.
 *
 * - 270 to 310: thorn-tipped ledges, each landed on its bare span, and a chimney up from a floor thorned at its right
 *   end. At 305 a thorn bed splits the ledge and a thorn ceiling hangs over its near end, so the hop over the bed is
 *   jumped from the bed's edge, not from under the ceiling. A thorn on the right wall at 304 stops the chimney's exit
 *   from skipping that ledge.
 * - 311 to 329, the last climb without the dash, over a thorn floor: two stones with a thorn on the far tip, so a jump
 *   onto each must stop short, and a full jump off the first meets the thorns over it; two crumbling planks with a
 *   thorn gap between them, to the right wall's ledge at 321; a hop back left onto the shelf at 324, under a thorn
 *   ceiling that a full jump hits; a step at 326 below the lantern's ledge, left from its right edge to clear the
 *   ledge's corner. A fall left off the step lands on a ledge at 323 against the left wall, a jump back to the
 *   step. That ledge also ends the left wall below the step, and the lantern's ledge reaches the wall, so no wall
 *   jump skips the planks, the shelf or the step: each is the only way on.
 * - 329: lantern `c-shrine:1`. A seed sits in a pocket to the right under a ledge with a thorny lip, too far for a
 *   jump. The thorn ceiling at 328 also keeps every jump from the shelf and the step out of the pocket. It starts
 *   three tiles right of the lantern's ledge, so a walk off that ledge falls clear of it onto the shelf.
 * - 329 to 335: a two-wide chimney left of the lantern, one wall jump up into the shrine's room.
 * - 338: the shrine, in an alcove. Three 7-tile gaps follow, each too wide for a jump and easy with a jump and a dash:
 *   left to 340, right and up to 343, left to 345. The ledge at 335 below them catches every miss, with nothing to
 *   die on, and Umbo climbs back to the shrine to try again.
 * - 345: lantern `c-shrine:2`, so a death in the test above does not replay the gaps.
 * - 349: a thorn shelf to dash over, a seed hovering just above it, then a 10-tile wall with no ledge, climbed by
 *   dashing back into it after each wall jump, and a dash kept low under a thorn ceiling.
 * - 368 to 391: three rooms where the dash is aimed past thorns, each too wide to cross without it.
 *   - 368: from the ledge on the right, jump and dash left under a thorn column, near the top of the jump. A dash too
 *     low falls back down with nothing to die on.
 *   - 376: from the nub on the left, jump straight up and dash right through the one-tile gap in a thorn column at
 *     the top of the jump, or dash off the wall beside it as a slide passes the gap.
 *   - 385: jump left from the ledge over a thorn post, fall below the thorns under the ledge at 391, then dash onto
 *     the ledge at 386. A dash at the top of the jump meets those thorns. Thorns on the right wall from 391 and on
 *     the right ends of the ledges at 391 and 394 leave no wall to climb past the room.
 * - 391 to 400: a calm climb to the seam.
 */
export const C_SHRINE: Chunk = {
  id: 'c-shrine',
  width: 18,
  rows: [
    '#.........########',
    '#................#',
    '#..#####.........#',
    '#...............^#',
    '#...............^#',
    '#........####^..^#',
    '#...............^#',
    '#...............^#',
    '#..####^........^#',
    '#..^^^^..........#',
    '#................#',
    '#................#',
    '#................#',
    '#####..^^^.......#',
    '#####..^^^..###..#',
    '#..^^............#',
    '#..^^............#',
    '#..^^..........###',
    '#................#',
    '#..^^............#',
    '#..^^#############',
    '#....#############',
    '#......^^^.......#',
    '###....^^^.......#',
    '#......^^^.......#',
    '#......^^^.......#',
    '#...##...........#',
    '#................#',
    '#######..........#',
    '#................#',
    '#................#',
    '#.............####',
    '#...............^#',
    '#...............^#',
    '#...########....^#',
    '#....^^^^^^^....^#',
    '###.............^#',
    '#...............^#',
    '#................#',
    '####........##...#',
    '#................#',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#................#',
    '#..##.*......#####',
    '#....^^^^^^^^....#',
    '#....########....#',
    '###..............#',
    '#................#',
    '#...L............#',
    '######...........#',
    '#................#',
    '#............#####',
    '#................#',
    '#................#',
    '######...........#',
    '#.............D..#',
    '#............#####',
    '#............#####',
    '#............#####',
    '#..###############',
    '#..#........^#####',
    '#..#........^#####',
    '#................#',
    '#..............*.#',
    '#...L............#',
    '######...^^^^.####',
    '#................#',
    '#................#',
    '#....##..........#',
    '#................#',
    '#.......###......#',
    '###..............#',
    '#................#',
    '#............#####',
    '#................#',
    '#................#',
    '#...===^^===.....#',
    '#................#',
    '###..............#',
    '#................#',
    '#..^...^.........#',
    '#..###.###.......#',
    '#^^^^^^^^^.......#',
    '#############....#',
    '#.....^^.........#',
    '#................#',
    '#.............####',
    '#................#',
    '#........^.......#',
    '#.....#######...^#',
    '#................#',
    '#................#',
    '#####............#',
    '#................#',
    '#................#',
    '#......######....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#................#',
    '#..............^^#',
    '#...........######',
    '#................#',
    '#^^^.............#',
    '########.........#',
    '#................#',
    '#.............^^^#',
    '#........#########',
    '#................#',
    '#^^^^............#',
    '#######..........#',
    '#................#',
    '#................#',
    '#.........########',
    '#................#',
    '#..L.............#',
    '########.........#',
  ],
};
