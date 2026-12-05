import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' second rung room, searched with the dash and no pickups: the rungs lead to a Feather under a lid that Lumen
// lights shut, and the ledge at 659 is past it. The Wisp decoy's search is in d-gills-gates-lid-wisp.
const replay = 'biome-2-d-gills-clear';

it('the rungs at 639 hold with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: { x: [1, 17], y: 659 } })).toEqual([]);
});
