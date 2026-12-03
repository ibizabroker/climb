import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './e-crown-gates.mjs';

// Each Feather ledge is five or six tiles up with thorns at its lip, so no jump, dash or kick off its own side mounts it.
const gates = [
  { name: 'the Feather lantern floor to the high ledge Feather rises to', from: 722, goal: { x: [1, 2.7], y: 728 } },
  { name: 'that ledge over the thorn shelf to the ledge Feather floats to', from: 728, goal: { x: [12, 16.7], y: 733 } },
  { name: 'that ledge to the second high ledge Feather rises to', from: 733, goal: { x: [9, 11.6], y: 738 } },
  { name: 'the ledge beside the crumbler bridge to the top of the thorn ceiling Feather rises to', from: 767, goal: { x: [1, 8.6], y: 772 } },
];

describe('the Feather rooms above e-crown:1', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its potion`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
