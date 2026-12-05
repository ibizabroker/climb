import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' second rung room to the ledge at 667, searched with the dash and no pickups. Without the Feather the ledge
// at 659 cannot be reached, so the search runs from the lantern at 639. The rise to 674 is in d-gills-gates-rises-lid.
const replay = 'biome-2-d-gills-clear';

it('the ledge at 667 needs the Feather, from the lantern at 639', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: { x: [10, 17], y: 667 } })).toEqual([]);
});
