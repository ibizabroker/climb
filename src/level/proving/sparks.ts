import type { Chunk } from '../chunk.js';

/**
 * Two sparks on the floor and two sockets on a step at the left, near enough that a body falling between them touches
 * both. Take the first spark, climb two ledges, and walk off the upper one to land on both sockets at once: one spark
 * lights only the left one. The second spark waits on the floor for a run that carries none, and thorns at the right
 * end the run back at the lit socket, which stands clear of the other. A third spark before the thorns waits for a run
 * that has lit both sockets, so a save can carry a spark past a kindled socket that is not the checkpoint.
 */
export const PROVING_SPARKS: Chunk = {
  id: 'proving-sparks',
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
    '#................#',
    '#....########....#',
    '#................#',
    '#................#',
    '#..........####..#',
    '#.l.l............#',
    '#####S.k.k..k.^^.#',
    '#....########....#',
  ],
};
