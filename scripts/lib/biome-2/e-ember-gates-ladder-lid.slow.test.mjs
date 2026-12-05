import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// A full Feather carried from the Feather ledge does not reach the ledge past the lid.
const gates = [
  { name: 'the Feather ledge holding a full Feather to the ledge past the lid', from: 746, goal: { x: [12, 16], y: 773 }, potion: lasting('feather', 8) },
];

describe('the Lumen ladder and the lid of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
