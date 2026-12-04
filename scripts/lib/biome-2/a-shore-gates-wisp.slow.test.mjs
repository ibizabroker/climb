import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-a-shore-clear';

// The only way up from the pocket at 90 is a tunnel one tile high through the Wisp pod, so a Feather carried from 68
// becomes Wisp there. A full Feather stands for the most anyone could carry. Above the tunnel, after the crumbler steps,
// only Wisp's air jump reaches the ledge at 121.
const gates = [
  { name: 'the pocket below the tunnel, holding a full Feather, to the ledge above it', from: 90, goal: { x: [2, 17], y: 93 }, potion: lasting('feather', 8) },
  { name: 'the pocket below the tunnel, holding a full Feather, to the ledge past the crumbler steps', from: 90, goal: { x: [2, 6], y: 121 }, potion: lasting('feather', 8) },
  { name: 'the ledge above the tunnel to the ledge past the crumbler steps', from: 93, goal: { x: [2, 6], y: 121 } },
];

describe('the Wisp room of 2a-shore', () => {
  for (const gate of gates) {
    it(`${gate.name} needs the Wisp pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
