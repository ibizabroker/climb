import { describe, expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

const replay = 'biome-2-e-ember-clear';

// The entry lantern sits under a slab, and the only way up is a hole over the left shelf with the Wisp pod in it, so a
// pod carried out of 2d-gills at its full length opens nothing. Wisp's air jump is then the only way six up to the ledge
// in the headwind. Feather held into a glide, with the dash, is the only way across the headwind to the ledge two up,
// from the launch ledge or from any ledge below it.
const gates = [
  ...['feather', 'wisp', 'lumen', 'ember'].map((pod) => ({ name: `the entry lantern holding a full ${pod} to the top of the slab`, from: 722, goal: { x: [2, 16], y: 728 }, potion: lasting(pod, pod === 'lumen' ? 10 : pod === 'ember' ? 6 : 8) })),
  { name: 'the top of the slab to the ledge six up in the headwind', from: 728, goal: { x: [13, 16], y: 734 } },
  { name: 'the Feather ledge to the ledge across the headwind', from: 746, goal: { x: [15, 16], y: 748 } },
  { name: 'the ledge under the Feather ledge to the ledge across the headwind', from: 743, goal: { x: [15, 16], y: 748 } },
  { name: 'the ledge left of the socket to the ledge across the headwind', from: 740, goal: { x: [15, 16], y: 748 } },
];

describe('the swap hole, the Wisp room and the Feather room of 2e-ember', () => {
  for (const gate of gates) {
    it(`${gate.name} needs its pod`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround({ replay, ...gate })).toEqual([]);
    });
  }
});
