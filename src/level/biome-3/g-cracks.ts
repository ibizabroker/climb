import type { Chunk } from '../chunk.js';

/**
 * Cracked rock, which breaks when the shadow touches what Umbo touched. Bottom first, each room's one idea:
 *
 * - 2 to 5, the lid: it is the only way up, and it hangs in the lantern's light, where the shadow cannot kill. Bump it,
 *   wait for the shadow to do the same, and go up.
 * - 5 to 16, the wall: the same with the shadow live. Touch the wall, hop onto the ledge, and go round it behind the
 *   shadow.
 * - 12 to 20, the floor: a dead end over a room with a way up. One slab is the dead end's floor and the far shaft's lid.
 *   Walk out on it, keep moving until it goes, and fall clear of the thorns.
 * - 20 to 30, the door: there is no floor under it. Kick off it to the hanging rock, slide there while the shadow knocks,
 *   and dash in under it as it kicks off too.
 * - 30 to 47, every roof is the next floor: drop in, and from there all footing is cracked. Standing still holds it. A
 *   high hop brushes the roof and starts its clock early. The drop cannot be climbed back, so a lost floor ends in thorns.
 * - 47 to 53, the lid twice, with no light: bump the lid, let the shadow bump it, and go up. A second lid spans the shaft
 *   one row above the first, so the climb through the first hole bumps it too and ends in a one-row crawl space
 *   with no way past it. The only way on is for the shadow to break it as well: the same dance goes round again.
 *
 * Lanterns stand at 2 and 30.
 */
export const G_CRACKS: Chunk = {
  id: '3g-cracks',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#xxxxxxxxxxxxxxxx#',
    '#................#',
    '############xxx###',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^.......^########',
    '#........^########',
    '#....xxxxx########',
    '#................#',
    '#................#',
    '#xxx.............#',
    '#...xxxxxxxxxx...#',
    '#^^^^^^^^^.......#',
    '##########.......#',
    '#........^......^#',
    '#........^......^#',
    '#..###^..^......^#',
    '#..###^..^xxxx...#',
    '#....#^..........#',
    '#....#^..........#',
    '#....#.........xx#',
    '#..L.#xxxx...xx..#',
    '#..###^^^^^^^^^^^#',
    '#..###############',
    '#...##.....#######',
    '#...xx.....##....#',
    '#...xx.....##....#',
    '#...xx.....##....#',
    '###.xx.....##....#',
    '######...........#',
    '######...........#',
    '######^^^........#',
    '#############....#',
    '#..........##....#',
    '#..........##....#',
    '#..........##....#',
    '#...##xxxxxxxxxxx#',
    '#...##...........#',
    '#...##...........#',
    '#...##^^^^.......#',
    '#...##############',
    '#...xx...........#',
    '#...xx...........#',
    '#...xx...........#',
    '#...xx..###......#',
    '#...xx...........#',
    '#...xx...........#',
    '############xxx###',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
