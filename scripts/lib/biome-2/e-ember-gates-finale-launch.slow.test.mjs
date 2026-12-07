import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// In the finale, Feather from the floor at 840 is the only way to the launch ledge eight up and across the headwind.
const gates = [
  { name: 'the finale floor to the launch ledge', from: 840, goal: { x: [3, 4], y: 848 } },
  { name: 'the finale floor to the ledge across the headwind', from: 840, goal: { x: [14, 15], y: 850 } },
];

describe('the finale launch of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
