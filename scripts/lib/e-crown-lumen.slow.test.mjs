import { describe, expect, it } from 'vitest';
import { POTIONS } from '../../src/sim/potions.ts';
import { stepRun } from '../../src/sim/run.ts';
import { GATE_TIMEOUT, IDLE, lasting, routesAround, standingAt, tuning, world } from './e-crown-gates.mjs';

// Above the lantern at 618 each room's pod is the way on: thorns line the walls, and no wall climb, jump or dash
// goes around one.
const gates = [
  { name: 'the lantern floor to the floor above the lit lid, which the Lumen ladder reaches', from: 618, goal: { x: [1, 16.7], y: 643 } },
  { name: 'that floor to the ledge at the top of the lit kick walls', from: 643, goal: { x: [1, 16.7], y: 660 } },
  { name: 'the last lantern floor to the nub at the top of the Lumen ladder', from: 775, goal: { x: [12, 14], y: 796 } },
];

describe('the Lumen rooms above e-crown:1', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its potion`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }

  it('gives the potion of a pod in place of the one the player holds, which the gates rely on', () => {
    const wisp = world.entities.potions.find((spot) => spot.kind === 'wisp' && spot.pos.y > 618);
    const holding = standingAt(618, lasting('lumen', 5));
    const onPod = { ...holding, player: { ...holding.player, pos: { x: wisp.pos.x, y: wisp.pos.y - 0.5 } } };
    expect(stepRun(onPod, IDLE, world, tuning).potion).toEqual({ kind: 'wisp', stepsLeft: POTIONS.wisp.steps });
  });
});
