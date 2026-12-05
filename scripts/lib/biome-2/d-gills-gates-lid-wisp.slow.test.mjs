import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' second rung room with the Wisp decoy drunk in place of Lumen, searched with the dash and no pickups. The
// ledge at 659 is past the lid.
const replay = 'biome-2-d-gills-clear';

it('the rungs at 639 hold with the Wisp decoy drunk in place of Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: { x: [1, 17], y: 659 }, potion: lasting('wisp', 8) })).toEqual([]);
});
