import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-b-sea-clear';

// The Wisp ledges are six and seven up past a thorn skirt. Wisp is drunk at the second fixed lantern and carried up
// three ledges before Q, so that gate needs a pod from below it.
const gates = [
  { name: 'the first fixed lantern\'s ledge to E, against the wind', from: 194, goal: { x: [12.6, 17], y: 202 } },
  { name: 'that ledge to E on the Lumen beside the Wisp', from: 194, potion: lasting('lumen', 10), goal: { x: [12.6, 17], y: 202 } },
  { name: 'the second fixed lantern\'s ledge to Q, past three ledges', from: 254, goal: { x: [1.6, 7.6], y: 270 } },
  { name: 'the last of those ledges to Q, against the wind', from: 263, goal: { x: [1.6, 7.6], y: 270 } },
];

describe('the Wisp rooms of 2b-sea', () => {
  for (const { name, ...gate } of gates) {
    it(`${name} needs Wisp`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
