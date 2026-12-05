import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The decoy Feather floats over the second rung's end, eight seconds of float with the rungs gone dark around it. The
// hidden block beside the last rung goes dark with them, so the float finds no wall up there to jump from.
const gates = [
  { name: 'the decoy rung holding a full Feather to the top of the ladder', from: 754, goal: { x: [1, 16], y: 766 }, potion: lasting('feather', 8) },
];

describe('the decoy Feather of the 2e-ember ladder', () => {
  for (const gate of gates) {
    // About 110 s alone, but close to 300 s beside the other files of its CI shard, so it gets twice the shared limit.
    it(`${gate.name} needs its pod`, { timeout: 2 * GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
