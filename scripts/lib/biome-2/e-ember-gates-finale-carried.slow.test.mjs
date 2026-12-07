import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The Feather drunk on the floor at 840, carried across the headwind, is the only way eight up from the landing to the
// exit. With this rise shut, no way to the landing skips the Feather.
const gates = [
  { name: 'the ledge across the headwind, with nothing carried, to the exit', from: 850, goal: { x: [10, 12], y: 858 } },
];

describe('the carried Feather of the 2e-ember finale', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
