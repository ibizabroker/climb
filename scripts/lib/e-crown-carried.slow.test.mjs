import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './e-crown-gates.mjs';

// A potion from the room before can still be running when the player meets the next gate. None of these opens it.
const carried = [
  { name: 'the Lumen of the kick walls at the first hanging bar', from: 687, potion: lasting('lumen', 4), goal: { x: [1, 3.6], y: 688 } },
  { name: 'the Ember that sits before the second bar at that bar', from: 702, potion: lasting('ember', 6), goal: { x: [15, 16.7], y: 703 } },
  { name: "the second ledge's Feather over the crumbler steps to the top of the thorn ceiling", from: 741, potion: lasting('feather', 3.5), goal: { x: [1, 8.6], y: 772 } },
  { name: 'the fetched Feather at the last Lumen ladder', from: 775, potion: lasting('feather', 6), goal: { x: [12, 14], y: 796 } },
];

describe('a potion carried from the room before, above e-crown:1', () => {
  for (const gate of carried) {
    it(`${gate.name} opens nothing`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
