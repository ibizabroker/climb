import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' Wisp fetch, searched with the dash and no pickups. Nothing lasts from 2c-vault to here: its clear replay takes
// 15.9 s from its last pods at 450 to its top ledge, and Lumen lasts 10 s, Wisp 8 s. The slab top and the lid beside it
// both stand at 547, so the goal spans the shaft. The alcove search is in d-gills-gates-wisp-spent.
const replay = 'biome-2-d-gills-clear';

it('the slab has no way up without the Wisp, from the entry lantern past the far ledge', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 522, goal: { x: [1, 17], y: 547 } })).toEqual([]);
});
