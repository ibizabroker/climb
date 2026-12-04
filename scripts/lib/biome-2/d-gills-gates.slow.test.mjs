import { expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

// 2d-gills' lower gates, each searched with the dash and no pickups from where the clear replay stands. A gate holds
// when the search finds no route. Nothing lasts from 2c-vault to here: its clear replay takes 15.9 s from its last
// pods at 450 to its top ledge, and Lumen lasts 10 s, Wisp 8 s.
const replay = 'biome-2-d-gills-clear';
const SLAB_TOP = { x: [1, 10], y: 548 };
const FIRST_RISE = { x: [11, 16], y: 561 };
const SECOND_RISE = { x: [2, 5], y: 567 };

it('the slab over the Wisp alcove has no way up without the Wisp, from the entry lantern', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 522, goal: SLAB_TOP })).toEqual([]);
});

it('the slab has no way up without the Wisp, from the far ledge over the thorn bed', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 541, goal: SLAB_TOP })).toEqual([]);
});

it('the slab has no way up from the Wisp alcove once the pod is taken and spent', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 543, goal: SLAB_TOP })).toEqual([]);
});

it('the first Feather rise holds with no pod, from the ledge above the slab', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 551, goal: FIRST_RISE })).toEqual([]);
});

it('the second Feather rise holds with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 561, goal: SECOND_RISE })).toEqual([]);
});
