import { describe, expect, it } from 'vitest';
import { POTIONS } from '../../src/sim/potions.ts';
import { GATE_TIMEOUT, arrivalAt, lasting, routesAround } from './e-crown-gates.mjs';

// A potion from the room before can still be running when the player meets the next gate. None of these opens it.
// Lumen is left out: the Wisp and Feather rooms have no hidden ledges for it to light. The Ember pod sits on the ledge
// at the bar, and the Feather fetched across the crumbler bridge holds at its full length, so neither needs a guess.
// The Feather from the second ledge does: a full one opens the way to the top of the thorn ceiling, on a route that
// spends 4.6 s of it, but the upper replay reaches 741 with 1.75 s left, 6.25 s after drinking it at 722. Twice that is
// the bound.
const full = (kind) => ({ kind, stepsLeft: POTIONS[kind].steps });
const carried = [
  { name: 'the Ember that sits before the second bar at that bar', from: 702, potion: full('ember'), goal: { x: [15, 16.7], y: 703 } },
  { name: "the second ledge's Feather over the crumbler steps to the top of the thorn ceiling", from: 741, potion: lasting('feather', 3.5), goal: { x: [1, 8.6], y: 772 } },
  { name: 'the fetched Feather at the last Lumen ladder', from: 775, potion: full('feather'), goal: { x: [12, 14], y: 796 } },
];

describe('a potion carried from the room before, above e-crown:1', () => {
  it('lasts as long as the Feather the upper replay carries there, or longer', () => {
    for (const { from, potion } of carried.filter(({ potion }) => potion.kind === 'feather')) {
      const held = arrivalAt(from).potion;
      expect(held?.kind).toBe('feather');
      expect(potion.stepsLeft).toBeGreaterThanOrEqual(held.stepsLeft);
    }
  });

  for (const gate of carried) {
    it(`${gate.name} opens nothing`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
