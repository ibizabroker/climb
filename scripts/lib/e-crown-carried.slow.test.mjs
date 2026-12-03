import { describe, expect, it } from 'vitest';
import { POTIONS } from '../../src/sim/potions.ts';
import { readFileSync } from 'node:fs';
import { parseReplay } from '../../src/debug/replay-json.ts';
import { worldNamed } from '../../src/game/worlds.ts';
import { startRun } from '../../src/sim/run-types.ts';
import { stepRun } from '../../src/sim/run.ts';
import { GATE_TIMEOUT, IDLE, arrivalAt, routesAround, tuning, world } from './e-crown-gates.mjs';

// A potion from the room before can still be running when the player meets the next gate. None of these opens it.
// Lumen is left out: the Wisp and Feather rooms have no hidden ledges for it to light. The Ember pod sits on the ledge
// at the bar, and the Feather fetched across the crumbler bridge holds at its full length, so neither needs a guess.
// The Feather from the second ledge does: a full one opens the way to the top of the thorn ceiling, on a route that
// spends 4.6 s of it. The fastest way from its pod at 722 to 741 that a search at depth 10 and beam 200 finds takes 549
// steps, so no one reaches 741 with more than what is left of it after them:
// R14 RJP1 RJ5 RJD1 RJ9 R69 RJP1 RJ13 LJ46 L113 LJP1 LJ21 RJ38 R69 L6 RJP1 RJ13 LJ46 L20 NJP1 NJ13 RJ16 R32
// (stick L, N or R; J held, P pressed, D dash; then steps), from standing beside the pod just after drinking it.
const full = (kind) => ({ kind, stepsLeft: POTIONS[kind].steps });
const FASTEST_722_TO_741 = 549;
const FASTEST_ROUTE = 'R14 RJP1 RJ5 RJD1 RJ9 R69 RJP1 RJ13 LJ46 L113 LJP1 LJ21 RJ38 R69 L6 RJP1 RJ13 LJ46 L20 NJP1 NJ13 RJ16 R32';

/** Where the upper replay first stands at 722 holding the Feather, stopped, with all of it left. */
function besideTheFeather() {
  const { replay } = parseReplay(readFileSync('scripts/replays/biome-1-e-crown-upper.json', 'utf8'), worldNamed);
  let run = startRun(world, replay.start);
  for (const f of replay.frames) {
    if (run.player.mode.kind === 'grounded' && run.player.pos.y === 722 && run.potion?.kind === 'feather') {
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, IDLE, world, tuning);
      return { ...run, potion: full('feather') };
    }
    run = stepRun(run, f, world, tuning);
  }
  throw new Error('the upper replay never stands at 722 with the Feather');
}
const carried = [
  { name: 'the Ember that sits before the second bar at that bar', from: 702, potion: full('ember'), goal: { x: [15, 16.7], y: 703 } },
  { name: "the second ledge's Feather over the crumbler steps to the top of the thorn ceiling", from: 741, potion: { kind: 'feather', stepsLeft: POTIONS.feather.steps - FASTEST_722_TO_741 }, goal: { x: [1, 8.6], y: 772 } },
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

  it('the fastest route from the Feather at 722 stands on 741 after FASTEST_722_TO_741 steps', () => {
    let run = besideTheFeather();
    let steps = 0;
    for (const token of FASTEST_ROUTE.split(' ')) {
      const [, stick, keys, n] = token.match(/^([LNR])([JPD]*)(\d+)$/);
      const f = { move: 'LNR'.indexOf(stick) - 1, jumpHeld: keys.includes('J'), jumpPressed: keys.includes('P'), dashHeld: keys.includes('D'), dashPressed: keys.includes('D') };
      for (let i = 0; i < Number(n); i++, steps++) run = stepRun(run, f, world, tuning);
    }
    expect(steps).toBe(FASTEST_722_TO_741);
    expect(run.player.mode.kind).toBe('grounded');
    expect(run.player.pos.y).toBe(741);
    expect(run.potion).toEqual({ kind: 'feather', stepsLeft: POTIONS.feather.steps - FASTEST_722_TO_741 });
  });

  for (const gate of carried) {
    it(`${gate.name} opens nothing`, { timeout: GATE_TIMEOUT }, () => {
      expect(routesAround(gate)).toEqual([]);
    });
  }
});
