import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-b-sea-clear';

// Each lower Feather ledge is five up past a thorn lip, with thorns under it and on the walls beside it, so no jump, dash
// or kick reaches it. The Ember beside the Feather only stops a wall slide, so it reaches nothing more. One Feather lifts
// to G and then H, so the gate onto H holds both.
const gates = [
  { name: 'the slab past T1 to the first fixed lantern needs Feather', from: 178, goal: { x: [1, 16], y: 194 } },
  { name: 'G to H, with the wind toward the thorn wall, needs Feather', from: 210, goal: { x: [1.6, 6], y: 215 } },
];

describe('the lower Feather rooms of 2b-sea', () => {
  for (const { name, ...gate } of gates) {
    it(name, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
