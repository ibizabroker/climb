import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' first rung room with the Ember decoy drunk in place of Lumen, searched with the dash and no pickups. The lid
// at 606 stands at 607 on both sides of its hole, so the goal spans the shaft.
const replay = 'biome-2-d-gills-clear';

it('the rungs at 588 hold with the Ember decoy drunk in place of Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 588, goal: { x: [1, 17], y: 607 }, potion: lasting('ember', 6) })).toEqual([]);
});
