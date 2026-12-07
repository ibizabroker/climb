import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' first rung room, searched with the dash and no pickups. The lid at 606 stands at 607 on both sides of its
// hole, so the goal spans the shaft. The Ember decoy only stops a wall
// slide, so it needs no search of its own.
const replay = 'biome-2-d-gills-clear';

it('the rungs at 588 hold with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 588, goal: { x: [1, 17], y: 607 } })).toEqual([]);
});
