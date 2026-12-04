import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-b-sea-clear';

// Lumen's rungs are hidden until it is drunk. The last Feather ledges are five up past a thorn lip, between thorn walls.
const gates = [
  { name: 'H to M, up the hidden rungs', from: 215, goal: { x: [12.6, 17], y: 230 }, pod: 'Lumen' },
  { name: 'the third socket\'s ledge Q to R, with the wind', from: 270, goal: { x: [12.6, 17], y: 275 }, pod: 'Feather' },
  { name: 'R to S, with the other wind toward the other thorn wall', from: 275, goal: { x: [4.6, 9], y: 280 }, pod: 'Feather' },
];

describe('the upper rooms of 2b-sea', () => {
  for (const { name, pod, ...gate } of gates) {
    it(`${name} needs ${pod}`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
