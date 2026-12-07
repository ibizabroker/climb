import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-a-shore-clear';

// Feather waits by the lantern at 68: its float is the only way to the ledges ending in thorns at 73 and 78, and so
// to the ledge at 82. The Lumen carried from 37 lights nothing here, since the room has no hidden ledge.
const gates = [
  { name: 'the Feather lantern ledge to the ledge by the right thorn wall', from: 68, goal: { x: [12, 16], y: 73 } },
  { name: 'the Feather lantern ledge to the ledge above the Feather room', from: 68, goal: { x: [6, 10], y: 82 } },
];

describe('the Feather room of 2a-shore', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its potion`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
