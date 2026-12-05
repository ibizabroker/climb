import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// Lumen's hidden rungs are the only way up from the ledge across the headwind: a full Feather carried from the Feather
// ledge stands nowhere on top of the ladder, neither on the step out of the hole nor on the floor past the wall. Every way
// on to the ledge past the lid leaves from one of those, so this gate also holds that one.
const gates = [
  { name: 'the Feather ledge holding a full Feather to the top of the ladder', from: 746, goal: { x: [1, 16], y: 766 }, potion: lasting('feather', 8) },
];

describe('the Lumen ladder of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
