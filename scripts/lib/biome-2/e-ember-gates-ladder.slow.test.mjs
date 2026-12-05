import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// Lumen's hidden rungs are the only way up from the ledge across the headwind: a full Feather carried from the Feather
// ledge does not reach the top of the ladder.
const gates = [
  { name: 'the Feather ledge holding a full Feather to the top of the ladder', from: 746, goal: { x: [6, 16], y: 766 }, potion: lasting('feather', 8) },
];

describe('the Lumen ladder of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
