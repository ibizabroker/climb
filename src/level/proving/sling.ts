import type { Chunk } from '../chunk';

/**
 * Four rooms for the star sling, one above the next, each with a lantern at its start. Umbo enters with the dash and
 * the glide and takes the sling from the shrine beside the spawn. The lowest room is closed by a roof with one hole
 * and a star over it: nothing in it kills, and a jump under the star with a dash press near its top goes up through
 * the hole. In the second the star hangs in a wider hole over a thorn bed, so the same press from the end of the
 * floor goes up and across. In the third the next ledge is right over the lantern's own, with the star off its end
 * and thorns over the star: a press from under the star goes up into the thorns, and only a press made past it, out
 * over the drop, goes up and back onto the ledge. The fourth is a chain with no lantern in it: a dash climb up the
 * left wall, a wall jump with a sling at its top over the thorn pillar, a glide onto the face of the block, a dash
 * climb up that, and the third room's move again onto the top ledge. No room can be left without its star, no star
 * reaches past the next room, and every star is at least 8 tiles from the next, so no two rings overlap.
 */
export const PROVING_SLING: Chunk = {
  id: 'proving-sling',
  width: 18,
  entry: { dash: true, glide: true, sling: false },
  rows: [
    '#................#',
    '#...........^....#',
    '#...........^....#',
    '#...........^....#',
    '#................#',
    '#...........+..L.#',
    '#^............####',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^...............#',
    '#^....+......#####',
    '#^.....^.....#####',
    '#......^.....#####',
    '#......^.....#####',
    '#......^.....#####',
    '#......^.....#####',
    '#......^....^#####',
    '#......^....^#####',
    '#......^....^#####',
    '#......^........^#',
    '#......^........^#',
    '#......^........^#',
    '#......^........^#',
    '#...............^#',
    '#.L....+........^#',
    '######..........^#',
    '#...............^#',
    '#...............^#',
    '#...............^#',
    '#...L...........^#',
    '######..........^#',
    '######..........^#',
    '######......+...^#',
    '###########.....^#',
    '#...............^#',
    '#...............^#',
    '#...............^#',
    '#....+..........^#',
    '#........L..^^^^^#',
    '####...###########',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#.......L..T..S..#',
    '##################',
  ],
};
