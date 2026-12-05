import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The Wisp waits under a solid lid: no plain jump from under the lid or from the ledge below reaches the lid's top or
// the ledge past it, and the Lumen carried up the ladder lights nothing there. Every hidden block is below the floor, so
// the gate holding a full Lumen also holds the same climb with nothing carried.
const gates = [
  { name: 'the top of the ladder to the top of the lid', from: 766, goal: { x: [1, 8], y: 773 } },
  { name: 'the top of the ladder holding a full Lumen to the ledge past the lid', from: 766, goal: { x: [12, 16], y: 773 }, potion: lasting('lumen', 10) },
  { name: 'the ledge under the lid to the ledge past the lid', from: 769, goal: { x: [12, 16], y: 773 } },
];

describe('the lid of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
