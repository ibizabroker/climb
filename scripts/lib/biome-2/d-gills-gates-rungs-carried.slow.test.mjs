import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' first rung room against pods a player can still hold there, searched with the dash and no pickups. The
// Feather from 553 lasts 8 s, and no climb from it to 585 takes under 2.5 s, so 5.5 s stands for any Feather carried up.
// Lumen at the top rung lights every rung but reaches no ledge past the lid.
const replay = 'biome-2-d-gills-clear';
const ON_THE_LID = { x: [1, 17], y: 607 };

it('the rungs at 588 hold with the Feather from below carried up to them', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 585, goal: ON_THE_LID, potion: lasting('feather', 5.5) })).toEqual([]);
});

it('the top rung at 600 needs the Wisp: Lumen alone reaches no ledge past the lid', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 600, goal: ON_THE_LID, potion: lasting('lumen', 10) })).toEqual([]);
});
