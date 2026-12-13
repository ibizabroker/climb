import type { Chunk } from '../chunk.js';

/**
 * Three rooms, one above the next, each a thorn pit that only a glide crosses. The lowest has the glide shrine and
 * open air over an 8-tile pit, which a jump falls short of and a jump held into a glide crosses. The middle is a
 * tunnel four tiles high over an 8-tile pit, with a Feather pod: the float that crosses it needs both. The top is a
 * tunnel over a 9-tile pit, with a Wisp pod: a glide, the air jump, and a second glide cross it. A lantern stands at
 * the start of each tunnel, above the shrine, so a run from either holds the glide. Steps in the side shafts join the
 * rooms.
 */
export const PROVING_GLIDE: Chunk = {
  id: 'proving-glide',
  width: 18,
  rows: [
    '##################',
    '#................#',
    '#................#',
    '#................#',
    '#..L.w...........#',
    '#..###^^^^^^^^^###',
    '#..###############',
    '#................#',
    '##...............#',
    '#................#',
    '#...........fL...#',
    '###^^^^^^^^####..#',
    '###############..#',
    '###############..#',
    '#..............#.#',
    '#................#',
    '#................#',
    '#...............##',
    '#................#',
    '#G.S.............#',
    '######^^^^^^^^####',
    '##################',
    '##################',
  ],
};
