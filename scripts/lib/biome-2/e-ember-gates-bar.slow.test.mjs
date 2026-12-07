import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// A bar two tiles thick hangs past the Wisp ledge over the lantern floor at 794: only a dash under it and Wisp's air
// jump reach the ledge past it.
const gates = [
  { name: 'the Wisp ledge to the ledge past the bar', from: 800, goal: { x: [1, 3], y: 801 } },
  { name: 'the lantern floor to the top of the slab over the bar', from: 794, goal: { x: [3, 16], y: 806 } },
];

describe('the bar of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
