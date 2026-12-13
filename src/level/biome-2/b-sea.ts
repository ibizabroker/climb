import type { Chunk } from '../chunk.js';

/**
 * Biome 2 from height 150 to 340, the Cap Sea, where wind meets Biome 1's pods. Each room's pod is its key. Each
 * Feather ledge is five or six up past a thorn lip, beyond a plain jump, and no Feather ledge is in reach of a later
 * room's gate: a full-hold Feather float rises about 9.2 tiles.
 *
 * - 152 to 175: crumbler steps in a crosswind, left against it with a dash, then right with it toward a thorn wall. The
 *   first spark waits on the exit ledge.
 * - 178 to 194: Feather with the wind onto T1, then three ledges to the first fixed lantern. The Ember behind it is the
 *   wrong pod: it replaces the Feather.
 * - 194 to 205: a roof over the lantern and the crumbler at 197. No jump under it rises past it, so the Feather carried
 *   from 178 is no help. Jump from the crumbler, dash out past the roof's end against the wind, and spend Wisp in the
 *   open shaft; the wind carries Umbo back over the roof. The Feather by the wall is the other wrong pod: over the
 *   lantern the roof is thorns, and a full Feather float dies on them.
 * - 205 to 215: Feather against the wind onto G, then with it onto H, toward the thorn wall. The first socket stands on
 *   a step by the wall, off the way to G: hop onto it to spend the first spark here, or carry it on. The wall by the
 *   step and the underside of H are plain rock, so a Feather hop onto the step bumps them and lives.
 * - 215 to 230: Lumen's hidden rungs to M. The second spark and a seed sit on a hidden ledge off to the left, free
 *   only once the first spark is spent, and the second socket stands on a ledge against the wall just above them,
 *   away from M and left of the crumbler at 236. A jump that falls short or a drop with the stick neutral passes it by,
 *   but holding toward the wall during a drop, or after landing on 236, can still light it.
 * - 230 to 254: crumbler steps in the other crosswind to the second fixed lantern.
 * - 254 to 269: Wisp drunk at the lantern, carried up three ledges and spent against the wind onto Q, which is wide and
 *   has a solid face, so a short jump falls back to the ledge below. The third socket stands on Q, and a spark carried
 *   this far lights it on landing.
 * - 269 to 293: crumbler bands in both winds.
 * - 293 to 304: Feather with the wind onto R, then with the other wind onto S. The ledge at 307 caps the float, and a
 *   stick still held after landing on S walks off it into the other thorn wall.
 * - 304 to 339: the finale, from a fixed lantern at 307. Dash past each thorn shelf against the wind, ride the wind back.
 *   - 307 to 316: with the wind onto a crumbler that ends in thorns, then with the other wind over a thorn shelf onto the
 *     next, then up and left against it, with a dash over a thorn shelf and under a thorn roof. The shelves overlap, so
 *     a Feather held from 293 cannot float from the lantern to 316 in one jump.
 *   - 319 to 327: a second fixed lantern in a shaft whose wind blows off the bare wall into thorns. Jump off the wall,
 *     dash back to it, then jump off again and let the wind carry Umbo out over the thorns. A dash too soon after the
 *     wall jump goes the way the jump went, into the thorns. A Feather rushed up here from 293 can still float past this
 *     climb.
 *   - 327 to 339: rise beside a thorn shelf and dash over it against the wind, ride back to a crumbler that ends in
 *     thorns, dash over the next shelf, then a jump and a dash left to the seam. Each shelf roofs the jump before it, so
 *     no Feather float skips a step. A seed hangs over the first crumbler: taking it costs the easy ride back.
 *
 * The plan asks for at most one main-route pod per 30 tiles. The section breaks that on purpose at the bottom, where
 * Feather, Wisp, Feather and Lumen are taught and tested in four short rooms from 178 to 215. The upper half spaces its
 * two keys 39 tiles apart.
 *
 * The bottom 4 rows and the top 4 rows are the seam, and the section keeps them and its 190 rows: the entry lantern on a
 * right ledge at 151, open on the left, and the last ledge on the left at 338.
 */
export const B_SEA: Chunk = {
  id: '2b-sea',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '#^<<<<<<<<^^^^==^#',
    '#^^^^^<<<<<<<<<<^#',
    '#^^^^^<<<<<<<<<<^#',
    '#^^^^^^==<<<<<<<^#',
    '#^<<<<<<<<<<<<*<^#',
    '#^<<<<<<<<<<<<<<^#',
    '##<<<<<<<^^^^==<^#',
    '#..>>>>>........^#',
    '#..>>>>>........^#',
    '#..>>>>###......^#',
    '#..>>>^^^^^^^^^^^#',
    '#..>>>^###########',
    '#..>>>^###########',
    '#..>>>^###########',
    '#..>>>^###########',
    '#..>>>^###########',
    '#.L>>>^^^^^^^^^^^#',
    '###>>>>>>>>>>>>>^#',
    '###>>>>>>>>>>>>>^#',
    '###>>>>>>>>>>>>>^#',
    '#####^^^^>>>>>>^^#',
    '#####>>>>>>>>^^^^#',
    '#^^^>>>>>>>>>^^^^#',
    '#^^^>>>^^^==>^^^^#',
    '#^^^<<<<<<<<<<<<^#',
    '#^^^<<<<<<<<<<<<^#',
    '#^^^==<<<<<<<<<<^#',
    '#^^<<<<<<<<<<<<<^#',
    '#^........L.....^#',
    '#........####...^#',
    '#...............^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<####^<<<<<<^#',
    '#^<<<<<<^^<<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<<<<<<<<.#',
    '#^<<<<<<<<<<<<<<.#',
    '#^>>>>>>>>>>>>>>.#',
    '#^>>>>>>>>>>^#####',
    '#^>>>>>>>>>>^^>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>f>>>>>>>>>>>>^#',
    '#^#######<<<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<<==<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<<<<==<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<==<<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>==>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>==>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>==>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<<==<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^>>>l>>>>>>>>>>^#',
    '#^#######>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^..............^#',
    '#^......####....^#',
    '#^..............^#',
    '#^..............^#',
    '#^...........###^#',
    '#^..............^#',
    '#^..............^#',
    '#^.......###....^#',
    '#^..............^#',
    '#^..L.w.........^#',
    '#^#####.........^#',
    '#^..............^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>==>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>==>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>==>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>==>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>==>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>==>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '##>>>>>>>==>>>>>^#',
    '##>>>>>>>>>>>>>>^#',
    '##l.............^#',
    '####.........#####',
    '##..............^#',
    '#^...k*.........^#',
    '#^...hh....hhh..^#',
    '#^..............^#',
    '#^..............^#',
    '#^.....hhh......^#',
    '#^..............^#',
    '#^..............^#',
    '#^..........hhh.^#',
    '#^..............^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<<<<<hhh<<<<<^#',
    '#^<<<<<<<<<<<<<<^#',
    '#^<<u<<<<<<<<<<<^#',
    '#^####^<<<<<<<<<^#',
    '######^<<<<<<<<<.#',
    '##<<<<<<<<<<<<<<.#',
    '##<<<<<<<<<<<<<<.#',
    '##<<<<<<<<<<<<<<.#',
    '##<<<<<<<<<<^#####',
    '##<<<<<<<<<<^^^^^#',
    '##<<<<<<<<<<<<<<^#',
    '##l<<<<<<<<<<<<<^#',
    '#####....f......^#',
    '############....^#',
    '#^....<<<<<<<<<<^#',
    '#^^^^^#######<<<^#',
    '#^....<<<<<<<<<<^#',
    '#^....<<<<<<<<<<^#',
    '#^....<<<<<<<<<<^#',
    '#^....<<<<<<<<<<^#',
    '#^....<<<<<<<<<<^#',
    '#.....<==<<<<<<<^#',
    '#.....<<<<<<<<<<^#',
    '#f.L.w..........^#',
    '######..........^#',
    '#...............^#',
    '#^..............^#',
    '#^.......##.....^#',
    '#^..............^#',
    '#^....###........#',
    '#^...............#',
    '#^...............#',
    '#^>>>>>>>>>###>>.#',
    '#^>>>>>>>>>>>>>>.#',
    '#^>>>>>>>>>>>>>>.#',
    '#^>>>>>>>>>>>>^###',
    '#^>>>>>>>>>>>>^^^#',
    '#^>>>>>>>>>>>>>>^#',
    '#>>>>>>>>>>>>>>>^#',
    '#.e....f........^#',
    '###########......#',
    '#................#',
    '#^>>>>>>>>>>>>>k.#',
    '#^>>>>>>>>>>>>####',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>==>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>==>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^==>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>==>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>>>>>>>>.#',
    '#^^^^^^^^####....#',
    '#................#',
    '#................#',
    '#.............####',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
