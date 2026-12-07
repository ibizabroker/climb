import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' first rung room, 588 to 607, from its top rung, searched with the dash and no pickups: Lumen lights every rung
// but reaches no ledge past the lid, which stands at 607 on both sides of its hole.
const replay = 'biome-2-d-gills-clear';

it('the top rung at 600 needs the Wisp: Lumen alone reaches no ledge past the lid', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 600, goal: { x: [1, 17], y: 607 }, potion: lasting('lumen', 10) })).toEqual([]);
});
