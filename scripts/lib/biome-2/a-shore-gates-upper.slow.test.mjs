import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-a-shore-clear';

// Feather waits by the lantern at 68: its float is the only way to the ledges ending in thorns at 73 and 78, and so
// to the ledge at 82. Wisp waits by the socket at 90: after the crumbler steps only its air jump reaches the ledge at 121.
const gates = [
  { name: 'the Feather lantern ledge to the ledge by the right thorn wall', from: 68, goal: { x: [12, 16], y: 73 } },
  { name: 'the Feather lantern ledge to the ledge above the Feather room', from: 68, goal: { x: [6, 10], y: 82 } },
  { name: 'the Wisp socket ledge to the ledge past the crumbler steps', from: 90, goal: { x: [2, 6], y: 121 } },
];

describe('the Feather and last Wisp rooms of 2a-shore', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its potion`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
