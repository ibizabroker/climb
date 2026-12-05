import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' first rung room, searched with the dash and no pickups. The lid at 606 stands at 607 on both sides of its
// hole, so the goal spans the shaft.
const replay = 'biome-2-d-gills-clear';
const ON_THE_LID = { x: [1, 17], y: 607 };

it('the rungs at 588 hold with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 588, goal: ON_THE_LID })).toEqual([]);
});

it('the rungs at 588 hold with the Ember decoy drunk in place of Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 588, goal: ON_THE_LID, potion: lasting('ember', 6) })).toEqual([]);
});
