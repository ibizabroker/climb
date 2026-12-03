import { expect, it } from 'vitest';
import { POTIONS } from '../../src/sim/potions.ts';
import { stepRun } from '../../src/sim/run.ts';
import { IDLE, lasting, standingAt, tuning, world } from './e-crown-gates.mjs';

// The gate searches stop at any pod, so they rely on a pod's potion taking the place of the one the player holds.
it('gives the potion of a pod above e-crown:1 in place of the one the player holds', () => {
  const wisp = world.entities.potions.find((spot) => spot.kind === 'wisp' && spot.pos.y > 618);
  const holding = standingAt(618, lasting('lumen', 5));
  const onPod = { ...holding, player: { ...holding.player, pos: { x: wisp.pos.x, y: wisp.pos.y - 0.5 } } };
  expect(stepRun(onPod, IDLE, world, tuning).potion).toEqual({ kind: 'wisp', stepsLeft: POTIONS.wisp.steps });
});
