import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The same slab against the pods that light or cling: Lumen at its full ten seconds and Ember at its full six.
const gates = [
  { name: 'the entry lantern holding a full lumen to the top of the slab', from: 722, goal: { x: [2, 16], y: 728 }, potion: lasting('lumen', 10) },
  { name: 'the entry lantern holding a full ember to the top of the slab', from: 722, goal: { x: [2, 16], y: 728 }, potion: lasting('ember', 6) },
];

describe('the swap hole of 2e-ember against the pods that light or cling', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
