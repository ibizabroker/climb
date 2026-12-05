import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' second rung room, searched with the dash and no pickups: the rungs lead to a Feather under a lid that Lumen
// lights shut, and the ledge at 659 is past it.
const replay = 'biome-2-d-gills-clear';
const PAST_THE_LID = { x: [1, 17], y: 659 };

it('the rungs at 639 hold with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: PAST_THE_LID })).toEqual([]);
});

it('the rungs at 639 hold with the Wisp decoy drunk in place of Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: PAST_THE_LID, potion: lasting('wisp', 8) })).toEqual([]);
});
