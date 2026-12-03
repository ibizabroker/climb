import { expect, it } from 'vitest';
import { NEW_CLIMB, startRun } from '../../../src/sim/run-types.ts';
import { GATE_TIMEOUT, routesFrom, world } from './gates.mjs';

// The spawn and the entry ledge are seam rows of 2a-shore, which src/game/biome-2/world.test.ts holds fixed.
const spawn = startRun(world, NEW_CLIMB);

it('finds the way from the spawn onto the entry ledge', { timeout: GATE_TIMEOUT }, () => {
  expect(routesFrom(spawn, { x: [10, 17], y: 2 })).not.toEqual([]);
});

it('finds no way to a ledge above the top of the world', { timeout: GATE_TIMEOUT }, () => {
  expect(routesFrom(spawn, { x: [1, 17], y: 950 })).toEqual([]);
});
