import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The entry lantern sits under a slab, and the only way up is a hole over the left shelf with the Wisp pod in it,
// so a pod carried out of 2d-gills at its full length opens nothing. Feather and Wisp are the pods that rise.
const gates = [
  { name: 'the entry lantern holding a full feather to the top of the slab', from: 722, goal: { x: [2, 16], y: 728 }, potion: lasting('feather', 8) },
  { name: 'the entry lantern holding a full wisp to the top of the slab', from: 722, goal: { x: [2, 16], y: 728 }, potion: lasting('wisp', 8) },
];

describe('the swap hole of 2e-ember against the pods that rise', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
