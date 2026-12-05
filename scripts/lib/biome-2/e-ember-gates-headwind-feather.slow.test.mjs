import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// Feather held into a glide, with the dash, is the only way across the headwind to the ledge two up from the Feather
// ledge.
const gates = [
  { name: 'the Feather ledge to the ledge across the headwind', from: 746, goal: { x: [15, 16], y: 748 } },
];

describe('the Feather room of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
