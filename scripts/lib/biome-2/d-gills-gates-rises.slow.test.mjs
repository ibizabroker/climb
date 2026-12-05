import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' last two Feather rises, searched with the dash and no pickups: across to the ledge at 667, then up through
// the hole in the top lid, which stands at 674 on both sides.
const replay = 'biome-2-d-gills-clear';

for (const [from, goal] of [
  [659, { x: [10, 17], y: 667 }],
  [667, { x: [1, 17], y: 674 }],
]) {
  it(`the rise from ${from} to ${goal.y} needs the Feather still lasting`, { timeout: GATE_TIMEOUT }, () => {
    expect(routesAround({ replay, from, goal })).toEqual([]);
  });
}
