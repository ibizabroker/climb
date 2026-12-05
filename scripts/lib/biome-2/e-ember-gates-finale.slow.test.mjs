import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// A bar two tiles thick hangs past the Wisp ledge over the lantern floor at 794: only a dash under it and Wisp's air jump
// reach the ledge past it. In the finale, Feather from the floor at 840 is the only way to the launch ledge eight up and
// across the headwind, and the same drink, carried, is the only way eight up from the landing to the exit.
const gates = [
  { name: 'the Wisp ledge to the ledge past the bar', from: 800, goal: { x: [1, 3], y: 801 } },
  { name: 'the lantern floor to the top of the slab over the bar', from: 794, goal: { x: [3, 16], y: 806 } },
  { name: 'the finale floor to the launch ledge', from: 840, goal: { x: [3, 4], y: 848 } },
  { name: 'the finale floor to the ledge across the headwind', from: 840, goal: { x: [14, 15], y: 850 } },
  { name: 'the launch ledge to the ledge across the headwind', from: 848, goal: { x: [14, 15], y: 850 } },
  { name: 'the ledge across the headwind, with nothing carried, to the exit', from: 850, goal: { x: [10, 12], y: 858 } },
];

describe('the bar and the finale of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
