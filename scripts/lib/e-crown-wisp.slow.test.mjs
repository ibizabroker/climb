import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './e-crown-gates.mjs';

// A bar hangs one tile over the end of a ledge. Wisp's air jump, after a dash under the bar, is the way to the ledge past it.
const gates = [
  { name: 'the floor under the first hanging bar to the ledge past it', from: 681, goal: { x: [1, 3.6], y: 688 } },
  { name: 'the ledge at the first bar to the ledge past it', from: 687, goal: { x: [1, 3.6], y: 688 } },
  { name: 'the ledge with the Ember pod, at the second bar, to the ledge past it over thorns', from: 702, goal: { x: [15, 16.7], y: 703 } },
  { name: 'the floor with the thorn strip to the ledge past the third bar', from: 708, goal: { x: [15, 16.7], y: 718 } },
  { name: 'the ledge at the third bar to the ledge past it', from: 717, goal: { x: [15, 16.7], y: 718 } },
  { name: 'the floor over the lit lid to the ledge past the last bar', from: 799, goal: { x: [1, 2.7], y: 800 } },
];

describe('the Wisp bars above e-crown:1', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its potion`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
