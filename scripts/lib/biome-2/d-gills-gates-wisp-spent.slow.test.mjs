import { expect, it } from 'vitest';
import { GATE_TIMEOUT, arrivalAt, routesFrom } from './gates.mjs';

// 2d-gills' Wisp alcove, searched with the dash and no pickups: once the Wisp is taken and spent there, nothing reaches
// the slab top or the lid beside it, which both stand at 547.
const replay = 'biome-2-d-gills-clear';

it('the slab has no way up from the Wisp alcove once the pod is taken and spent', { timeout: GATE_TIMEOUT }, () => {
  const far = arrivalAt(replay, 540);
  const alcove = { ...far, potion: null, player: { ...far.player, pos: { x: 3.6, y: 540 }, vel: { x: 0, y: 0 } } };
  expect(routesFrom(alcove, { x: [1, 17], y: 547 })).toEqual([]);
});
