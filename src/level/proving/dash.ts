import type { Chunk } from '../chunk';

/** The dash shrine on a ledge, an 8-tile gap a jump cannot cross and a jump and a dash can, a pit under it deeper than a jump is high and shallower than the fall limit, and the right wall to dash into. */
export const PROVING_DASH: Chunk = {
  id: 'proving-dash',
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
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#................#',
    '#D..S............#',
    '######........####',
    '######........####',
    '######........####',
    '######........####',
    '######........####',
    '##################',
  ],
};
