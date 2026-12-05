import { expect, it } from 'vitest';
import { GATE_TIMEOUT, arrivalAt, routesAround, routesFrom } from './gates.mjs';

// 2d-gills' Wisp fetch, searched with the dash and no pickups. Nothing lasts from 2c-vault to here: its clear replay takes
// 15.9 s from its last pods at 450 to its top ledge, and Lumen lasts 10 s, Wisp 8 s. The slab top and the lid beside it
// both stand at 547, so the goal spans the shaft.
const replay = 'biome-2-d-gills-clear';
const ABOVE_THE_SLAB = { x: [1, 17], y: 547 };

it('the slab has no way up without the Wisp, from the entry lantern past the far ledge', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 522, goal: ABOVE_THE_SLAB })).toEqual([]);
});

it('the slab has no way up from the Wisp alcove once the pod is taken and spent', { timeout: GATE_TIMEOUT }, () => {
  const far = arrivalAt(replay, 540);
  const alcove = { ...far, potion: null, player: { ...far.player, pos: { x: 3.6, y: 540 }, vel: { x: 0, y: 0 } } };
  expect(routesFrom(alcove, ABOVE_THE_SLAB)).toEqual([]);
});
