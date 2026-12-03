import { describe, expect, it } from 'vitest';
import { POTIONS } from '../../src/sim/potions.ts';
import { stepRun } from '../../src/sim/run.ts';
import { GATE_TIMEOUT, arrivalAt, routesAround, tuning, world } from './e-crown-gates.mjs';

// A potion from the room before can still be running when the player meets the next gate. None of these opens it.
// Lumen is left out: the Wisp and Feather rooms have no hidden ledges for it to light. The Ember pod sits on the ledge
// at the bar, and the Feather fetched across the crumbler bridge holds at its full length, so neither needs a guess.
// The Feather from the second ledge does: a full one opens the way to the top of the thorn ceiling. At the search CI
// runs, a Feather with 498 steps (4.15 s) left at 741 opens it and one with 480 steps (4 s) does not, so the gate opens
// at about 490 steps, 4.1 s. The test carries 480, the most it was seen to withstand. The fastest route from the pod at
// 722 to 741 that a search at depth 10 and beam 200 finds takes 549 steps and leaves 411, below that:
// R14 RJP1 RJ5 RJD1 RJ9 R69 RJP1 RJ13 LJ46 L113 LJP1 LJ21 RJ38 R69 L6 RJP1 RJ13 LJ46 L20 NJP1 NJ13 RJ16 R32
// (stick L, N or R; J held, P pressed, D dash; then steps), from standing beside the pod just after drinking it.
// That route is the fastest known, not a lower bound: a faster one, or a start other than standing with a full Feather,
// may arrive with more. The 70 steps between 411 and 480 are the margin against that.
const full = (kind) => ({ kind, stepsLeft: POTIONS[kind].steps });
const CARRIED_TO_741 = 480;
const FASTEST_FOUND_722_TO_741 = 549;
const FASTEST_FOUND_ROUTE = 'R14 RJP1 RJ5 RJD1 RJ9 R69 RJP1 RJ13 LJ46 L113 LJP1 LJ21 RJ38 R69 L6 RJP1 RJ13 LJ46 L20 NJP1 NJ13 RJ16 R32';

/** Where the upper replay first stands at 722 holding the Feather, stopped, with all of it left. */
const besideTheFeather = () => ({ ...arrivalAt(722, (run) => run.potion?.kind === 'feather'), potion: full('feather') });
const carried = [
  { name: 'the Ember that sits before the second bar at that bar', from: 702, potion: full('ember'), goal: { x: [15, 16.7], y: 703 } },
  { name: "the second ledge's Feather over the crumbler steps to the top of the thorn ceiling", from: 741, potion: { kind: 'feather', stepsLeft: CARRIED_TO_741 }, goal: { x: [1, 8.6], y: 772 } },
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

  // Documents the fastest arrival known, and checks the gate carries more than it leaves. It cannot see a faster route.
  it('the fastest route found from the Feather at 722 stands on 741 with less of it left than the gate carries', () => {
    let run = besideTheFeather();
    let steps = 0;
    for (const token of FASTEST_FOUND_ROUTE.split(' ')) {
      const [, stick, keys, n] = token.match(/^([LNR])([JPD]*)(\d+)$/);
      const f = { move: 'LNR'.indexOf(stick) - 1, jumpHeld: keys.includes('J'), jumpPressed: keys.includes('P'), dashHeld: keys.includes('D'), dashPressed: keys.includes('D') };
      for (let i = 0; i < Number(n); i++, steps++) run = stepRun(run, f, world, tuning);
    }
    expect(steps).toBe(FASTEST_FOUND_722_TO_741);
    expect(run.player.mode.kind).toBe('grounded');
    expect(run.player.pos.y).toBe(741);
    expect(run.potion).toEqual({ kind: 'feather', stepsLeft: POTIONS.feather.steps - FASTEST_FOUND_722_TO_741 });
    expect(run.potion.stepsLeft).toBeLessThan(CARRIED_TO_741);
  });

  for (const gate of carried) {
    it(`${gate.name} opens nothing`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
