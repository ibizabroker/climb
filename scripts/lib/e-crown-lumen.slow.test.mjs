import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './e-crown-gates.mjs';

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
});
