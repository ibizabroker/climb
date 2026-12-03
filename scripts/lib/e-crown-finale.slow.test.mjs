import { describe, expect, it } from 'vitest';
import { POTIONS } from '../../src/sim/potions.ts';
import { GATE_TIMEOUT, routesAround } from './e-crown-gates.mjs';

// The finale, from the lantern at 809 to the gate. Lumen's rungs are the way to the nub, its shelf is the way to the
// lid, the dark opens the lid, and Wisp's air jump passes the bar: so Wisp is taken standing on the shelf.
const full = (kind) => ({ kind, stepsLeft: POTIONS[kind].steps });
const upstairs = { x: [1, 16.7], y: 822 };
const pastTheBar = { x: [1, 3.6], y: 829 };
const gates = [
  { name: 'no route climbs from the last lantern floor to the nub without Lumen', from: 809, goal: { x: [12.6, 15.4], y: 820 } },
  { name: 'no route leaves the nub for the floor over the lid in the dark', from: 820, goal: upstairs },
  { name: 'no route passes the lit lid while Lumen lasts', from: 820, potion: full('lumen'), goal: upstairs },
  { name: 'no route from the nub reaches the ledge past the bar on a Wisp taken off the shelf', from: 820, potion: full('wisp'), goal: pastTheBar },
  { name: 'no route from the floor over the lid reaches the ledge past the bar without Wisp', from: 822, goal: pastTheBar },
  { name: 'no route from the ledge at the bar reaches the ledge past it without Wisp', from: 828, goal: pastTheBar },
];

describe('the finale above the last lantern of e-crown', () => {
  for (const gate of gates) {
    it(gate.name, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
