import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, routesAround } from './gates.mjs';

const replay = 'biome-2-a-shore-clear';

// Wisp waits on the left ledge at 17. A tailwind carries a jump over the gap to the right ledge, and only Wisp's air
// jump rises the seven tiles from there to the ledge over the gap, which runs to the left wall.
// Lumen waits on the step at 37. Its hidden ledges are the only way to the ledge at 52 between thorned walls.
const gates = [
  { name: 'the Wisp ledge to the ledge over the tailwind gap', from: 17, goal: { x: [1, 10], y: 26 } },
  { name: 'the right ledge past the tailwind gap to the ledge over it', from: 19, goal: { x: [1, 10], y: 26 } },
  { name: 'the ledge past the headwind gap to the ledge above the hidden ones', from: 33, goal: { x: [6, 10], y: 52 } },
  { name: 'the Lumen step to the ledge above the hidden ones', from: 37, goal: { x: [6, 10], y: 52 } },
];

describe('the Wisp and Lumen rooms of 2a-shore', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its potion`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
