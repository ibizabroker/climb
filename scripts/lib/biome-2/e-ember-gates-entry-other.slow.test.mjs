import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The same slab against Ember at its full six seconds, the pod that clings. Lumen needs no gate here: the slab hides no
// block for it to light, so a full Wisp, which the rise gates hold, climbs everywhere it does.
const gates = [
  { name: 'the entry lantern holding a full ember to the top of the slab', from: 722, goal: { x: [2, 16], y: 728 }, potion: lasting('ember', 6) },
];

describe('the swap hole of 2e-ember against the pod that clings', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
