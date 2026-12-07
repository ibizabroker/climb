import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' last Feather rise, 667 to 674, searched with the dash and no pickups: up through the hole in the top lid, which
// stands at 674 on both sides. No way past the lid at 654 skips the Feather, since this rise needs it too.
const replay = 'biome-2-d-gills-clear';

it('the rise from 667 to the top lid needs the Feather still lasting', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 667, goal: { x: [1, 17], y: 674 } })).toEqual([]);
});
