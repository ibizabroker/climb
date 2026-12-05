import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// Wisp's air jump is the only way six up to the ledge in the headwind, rock end included.
const gates = [
  { name: 'the top of the slab to the ledge six up in the headwind', from: 728, goal: { x: [12, 16], y: 734 } },
];

describe('the Wisp room of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
