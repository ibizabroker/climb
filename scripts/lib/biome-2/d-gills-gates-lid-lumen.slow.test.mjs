import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' second rung room from its top rung, searched with the dash and no pickups: Lumen lights the lid at 654
// shut, so only the Feather taken on the rung, which ends the light, gets past it to the ledge at 659.
const replay = 'biome-2-d-gills-clear';
const PAST_THE_LID = { x: [1, 17], y: 659 };

it('the top rung at 651 needs the Feather: with Lumen still lit, the lid stays shut', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 651, goal: PAST_THE_LID, potion: lasting('lumen', 10) })).toEqual([]);
});
