import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// Without the Feather, no ledge below the Feather ledge crosses the headwind to the ledge two up.
const gates = [
  { name: 'the ledge under the Feather ledge to the ledge across the headwind', from: 743, goal: { x: [15, 16], y: 748 } },
  { name: 'the ledge left of the socket to the ledge across the headwind', from: 740, goal: { x: [15, 16], y: 748 } },
];

describe('the Feather room of 2e-ember, from below', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
