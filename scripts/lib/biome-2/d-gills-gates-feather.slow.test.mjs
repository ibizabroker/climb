import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' Feather rises, searched with the dash and no pickups. The ledge at 550 reaches the Feather's floor at 553.
// Without the Feather the ledge at 560 is a dead end, so the goal is the lid at 566, which stands at 567 on both sides of
// its hole. The search from 560 is in d-gills-gates-feather-ledge.
const replay = 'biome-2-d-gills-clear';

it('the lid at 567 has no way up without the Feather, from the ledge below the floor', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 550, goal: { x: [1, 17], y: 567 } })).toEqual([]);
});
