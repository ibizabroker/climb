import { expect, it } from 'vitest';
import { GATE_TIMEOUT, arrivalAt, routesFrom } from './gates.mjs';

// 2d-gills' Wisp fetch, 522 to 547, searched with the dash and no pickups. It starts in the Wisp alcove with the pod taken
// and spent, and the far ledge is one jump away, so this also holds the climb with no pod. The slab top and the lid beside
// it both stand at 547. No pod lasts from 2c-vault to here.
const replay = 'biome-2-d-gills-clear';

it('the slab has no way up from the Wisp alcove once the pod is taken and spent', { timeout: GATE_TIMEOUT }, () => {
  const far = arrivalAt(replay, 540);
  const alcove = { ...far, potion: null, player: { ...far.player, pos: { x: 3.6, y: 540 }, vel: { x: 0, y: 0 } } };
  expect(routesFrom(alcove, { x: [1, 17], y: 547 })).toEqual([]);
});
