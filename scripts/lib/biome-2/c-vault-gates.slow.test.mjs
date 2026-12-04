import { expect, it } from 'vitest';
import { arrivalAt, GATE_TIMEOUT, lasting, routesAround, routesFrom } from './gates.mjs';

// 2c-vault's gates, each searched with the dash and no pickups from where the clear replay stands. A gate holds when
// the search finds no route.
const replay = 'biome-2-c-vault-clear';
const LID_TOP = { x: [1, 16.7], y: 371 };
const TEACH_FAR_LEDGE = { x: [14, 16.7], y: 388 };
const WISP_FAR_LEDGE = { x: [14, 16.7], y: 440 };
const LAST_FAR_LEDGE = { x: [14, 16.7], y: 457 };

it('the dark vault has no way up to the lid without Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 342, goal: LID_TOP })).toEqual([]);
});

it('the far ledge past the shrine takes the glide: no jump and dash reaches it', { timeout: GATE_TIMEOUT }, () => {
  const hall = arrivalAt(replay, 371);
  expect(routesFrom({ ...hall, powers: { ...hall.powers, glide: false }, potion: null }, TEACH_FAR_LEDGE)).toEqual([]);
});

it('the climb under the lantern floor has no way around the first Wisp crossing', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 429, goal: WISP_FAR_LEDGE })).toEqual([]);
});

it('the first Wisp crossing holds with no pod, from the lantern floor', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 432, goal: WISP_FAR_LEDGE })).toEqual([]);
});

it('the first Wisp crossing holds with the Ember decoy drunk in its place', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 437, goal: WISP_FAR_LEDGE, potion: lasting('ember', 6) })).toEqual([]);
});

it('the crossing under the thorn ceiling holds with no pod, from the socket floor', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 449, goal: LAST_FAR_LEDGE })).toEqual([]);
});

it('the crossing under the thorn ceiling holds with the Lumen decoy drunk in place of Wisp', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 454, goal: LAST_FAR_LEDGE, potion: lasting('lumen', 10) })).toEqual([]);
});
