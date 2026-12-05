import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' Feather rises, searched with the dash and no pickups. The ledge at 550 reaches the Feather's floor at 553, so
// its search covers both. The lid at 566 stands at 567 on both sides of its hole.
const replay = 'biome-2-d-gills-clear';

it('the ledge at 560 has no way up without the Feather, from the ledge below the floor', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 550, goal: { x: [10, 17], y: 560 } })).toEqual([]);
});

it('the lid at 567 has no way up from the ledge at 560 without the Feather', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 560, goal: { x: [1, 17], y: 567 } })).toEqual([]);
});
