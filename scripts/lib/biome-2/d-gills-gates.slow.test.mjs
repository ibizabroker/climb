import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-d-gills-clear';

it('the dark pads above the lantern at 621 have no way up without Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 621, goal: { x: [13, 17], y: 642 } })).toEqual([]);
});
