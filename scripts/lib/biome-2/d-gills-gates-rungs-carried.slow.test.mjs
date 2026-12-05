import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' first rung room against a Feather carried up from below, searched with the dash and no pickups. The Feather
// from 553 lasts 8 s, and no climb from it to 585 takes under 2.5 s, so 5.5 s stands for any Feather carried up.
const replay = 'biome-2-d-gills-clear';

it('the rungs at 588 hold with the Feather from below carried up to them', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 585, goal: { x: [1, 17], y: 607 }, potion: lasting('feather', 5.5) })).toEqual([]);
});
