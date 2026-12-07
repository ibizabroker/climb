import { expect, it } from 'vitest';
import { arrivalAt, GATE_TIMEOUT, routesAround, routesFrom } from './gates.mjs';

// 2c-vault's gates, each searched with the dash and no pickups from where the clear replay stands. A gate holds when
// the search finds no route.
const replay = 'biome-2-c-vault-clear';
const LID_TOP = { x: [1, 16.7], y: 371 };
const TEACH_FAR_LEDGE = { x: [14, 16.7], y: 388 };
const LAUNCH_FAR_LEDGE = { x: [13.6, 16.7], y: 442 };
const CURTAIN_FAR_LEDGE = { x: [1, 3.4], y: 457 };

it('the dark vault has no way up to the lid without Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 342, goal: LID_TOP })).toEqual([]);
});

it('the far ledge past the shrine takes the glide: no jump and dash reaches it', { timeout: GATE_TIMEOUT }, () => {
  const hall = arrivalAt(replay, 371);
  expect(routesFrom({ ...hall, powers: { ...hall.powers, glide: false }, potion: null }, TEACH_FAR_LEDGE)).toEqual([]);
});

// Each launch takes both powers: the search starts from the room's footing with one of them gone.
for (const [room, from, goal] of [['the launch at 437', 437, LAUNCH_FAR_LEDGE], ['the launch under the curtain at 449', 449, CURTAIN_FAR_LEDGE]]) {
  for (const power of ['dash', 'glide']) {
    it(`${room} holds without the ${power}`, { timeout: GATE_TIMEOUT }, () => {
      const stood = arrivalAt(replay, from);
      expect(routesFrom({ ...stood, powers: { ...stood.powers, [power]: false } }, goal)).toEqual([]);
    });
  }
}
