import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-b-sea-clear';

// Each Feather ledge is five up, past a thorn lip, with thorns under it and on the walls beside it, so no jump, dash or
// kick reaches it.
const gates = [
  { name: 'the first socket\'s slab to T1, over the gap with the wind', from: 178, goal: { x: [14.6, 17], y: 183 } },
  { name: 'the slab to T1 on the Ember beside the Feather', from: 178, potion: lasting('ember', 6), goal: { x: [14.6, 17], y: 183 } },
  { name: 'the slab past T1 to the first fixed lantern', from: 178, goal: { x: [1, 16], y: 194 } },
  { name: 'the second socket\'s ledge to G, against the wind', from: 205, goal: { x: [12.6, 17], y: 210 } },
  { name: 'G to H, with the wind toward the thorn wall', from: 210, goal: { x: [1.6, 6], y: 215 } },
];

describe('the lower Feather rooms of 2b-sea', () => {
  for (const { name, ...gate } of gates) {
    it(`${name} needs Feather`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
