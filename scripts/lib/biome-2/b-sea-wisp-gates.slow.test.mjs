import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-b-sea-clear';

// Wisp's gates need a second jump after the dash. Under the room-3 roof no jump rises past it, so the jump, a dash out
// past its end, and Wisp's jump in the open shaft reach the roof's top. A Feather float only rises once, so the Feather
// carried up from 178 and the Feather beside the Wisp both fail. Q at 269 is six up past three ledges from where Wisp
// is drunk at the second fixed lantern, so that gate needs the pod carried from below it.
const ROOF = { x: [2, 16], y: 203 };
const gates = [
  { name: 'the first fixed lantern\'s ledge to the roof\'s top needs Wisp', from: 194, goal: ROOF },
  { name: 'that ledge to the roof\'s top on the Feather beside the Wisp finds no way', from: 194, potion: lasting('feather', 8), goal: ROOF },
  { name: 'the last Feather ledge to the roof\'s top with the Feather carried from 178 finds no way', from: 191, potion: lasting('feather', 8), goal: ROOF },
  { name: 'the last Feather ledge to the floor above the roof with that Feather finds no way', from: 191, potion: lasting('feather', 8), goal: { x: [2, 16], y: 205 } },
  { name: 'the second fixed lantern\'s ledge to Q, past three ledges, needs Wisp', from: 254, goal: { x: [1.6, 9.4], y: 269 } },
  { name: 'the last of those ledges to Q, against the wind, needs Wisp', from: 263, goal: { x: [1.6, 9.4], y: 269 } },
];

describe('the Wisp rooms of 2b-sea', () => {
  for (const { name, ...gate } of gates) {
    it(name, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
