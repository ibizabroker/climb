import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-b-sea-clear';

// Lumen's rungs are hidden until it is drunk. R is five up from the Feather ledge at the top of the bands, and S six up
// from R, each past a thorn lip. The wall above R is thorns from 301, out of reach of a kick from R's floor. One Feather
// lifts to R and then S, so the gate onto S holds both.
const gates = [
  { name: 'H to M, up the hidden rungs, needs Lumen', from: 215, goal: { x: [12.6, 17], y: 230 } },
  { name: 'R to S, with the other wind toward the other thorn wall, needs Feather', from: 298, goal: { x: [4.6, 9], y: 304 } },
];

describe('the upper rooms of 2b-sea', () => {
  for (const { name, ...gate } of gates) {
    it(name, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
