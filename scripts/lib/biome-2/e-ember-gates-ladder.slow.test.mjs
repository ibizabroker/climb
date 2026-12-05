import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// Lumen's hidden rungs are the only way from the ledge across the headwind to the ledge at 766, and a full Feather carried
// from the Feather ledge reaches neither it nor the ledge past the lid. Above, the Wisp waits under a solid lid: no plain
// jump from under the lid or from the ledge below reaches the lid's top or the ledge past it, and the Lumen carried up
// the ladder lights nothing there.
const gates = [
  { name: 'the Feather ledge holding a full Feather to the top of the ladder', from: 746, goal: { x: [6, 9], y: 766 }, potion: lasting('feather', 8) },
  { name: 'the Feather ledge holding a full Feather to the ledge past the lid', from: 746, goal: { x: [12, 16], y: 773 }, potion: lasting('feather', 8) },
  { name: 'the top of the ladder to the ledge past the lid', from: 766, goal: { x: [12, 16], y: 773 } },
  { name: 'the top of the ladder to the top of the lid', from: 766, goal: { x: [1, 6], y: 773 } },
  { name: 'the top of the ladder holding a full Lumen to the ledge past the lid', from: 766, goal: { x: [12, 16], y: 773 }, potion: lasting('lumen', 10) },
  { name: 'the ledge under the lid to the ledge past the lid', from: 769, goal: { x: [12, 16], y: 773 } },
];

describe('the Lumen ladder and the lid of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
