import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The Feather drunk on the floor at 840, carried across the headwind, is the only way eight up from the landing to the
// exit, and the crossing itself needs it.
const gates = [
  { name: 'the launch ledge to the ledge across the headwind', from: 848, goal: { x: [14, 15], y: 850 } },
  { name: 'the ledge across the headwind, with nothing carried, to the exit', from: 850, goal: { x: [10, 12], y: 858 } },
];

describe('the carried Feather of the 2e-ember finale', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
