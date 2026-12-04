import { expect, it } from 'vitest';
import { GATE_TIMEOUT, lasting, routesAround } from './gates.mjs';

// 2d-gills' two rung rooms, searched with the dash and no pickups. Lumen lights each room's rungs, and the top rung
// holds a second pod that ends the light: the rung underfoot stays, the rest go dark. A Feather from the room at 554
// can still last when Umbo reaches 585: 5.5 s stands for more than any climb from 554 leaves.
const replay = 'biome-2-d-gills-clear';
const PAST_THE_RUNGS = { x: [13, 17], y: 607 };
const ABOVE_THE_RUNGS = { x: [5, 11], y: 609 };
const PAST_THE_LID = { x: [12, 17], y: 659 };
const LAST_RISE = { x: [1, 5], y: 667 };
const OUT_OF_THE_WALLS = { x: [10, 16], y: 674 };

it('the rungs at 588 hold with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 588, goal: PAST_THE_RUNGS })).toEqual([]);
});

it('the rungs at 588 hold with the Feather from below carried up to them', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 585, goal: PAST_THE_RUNGS, potion: lasting('feather', 5.5) })).toEqual([]);
});

it('the rungs at 588 hold with the Ember decoy drunk in place of Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 588, goal: PAST_THE_RUNGS, potion: lasting('ember', 6) })).toEqual([]);
});

for (const goal of [PAST_THE_RUNGS, ABOVE_THE_RUNGS]) {
  it(`the top rung at 600 needs the Wisp: Lumen alone reaches no ledge at ${goal.y}`, { timeout: GATE_TIMEOUT }, () => {
    expect(routesAround({ replay, from: 600, goal, potion: lasting('lumen', 10) })).toEqual([]);
  });
}

it('the rungs at 639 hold with no pod', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: PAST_THE_LID })).toEqual([]);
});

it('the rungs at 639 hold with the Wisp decoy drunk in place of Lumen', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 639, goal: PAST_THE_LID, potion: lasting('wisp', 8) })).toEqual([]);
});

it('the top rung at 651 needs the Feather: with Lumen still lit, the lid stays shut', { timeout: GATE_TIMEOUT }, () => {
  expect(routesAround({ replay, from: 651, goal: PAST_THE_LID, potion: lasting('lumen', 10) })).toEqual([]);
});

for (const [from, goal] of [[659, LAST_RISE], [667, OUT_OF_THE_WALLS]]) {
  it(`the rise from ${from} to ${goal.y} needs the Feather still lasting`, { timeout: GATE_TIMEOUT }, () => {
    expect(routesAround({ replay, from, goal })).toEqual([]);
  });
}
