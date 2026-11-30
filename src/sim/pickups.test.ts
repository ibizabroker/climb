import { describe, expect, it } from 'vitest';
import { loadWorld } from '../level/worlds';
import { runEvents } from './events';
import { HARDCORE_START, NEW_CLIMB, startRun, stateAt, type RunState } from './run-types';
import { script, simulateRun } from './testkit';

const world = loadWorld('proving-potions');
const seed = world.entities.seeds[0]!;
const wisp = world.entities.potions.find((spot) => spot.kind === 'wisp')!;

/** From the spawn: a jump under the Wisp pod, then a walk right over the seed and into the shaft, and the respawn. */
function seedThenShaft(start: RunState): RunState[] {
  const atWisp = { ...start, player: { ...start.player, pos: { x: wisp.pos.x, y: start.player.pos.y } } };
  return simulateRun(atWisp, script({ steps: 20, jump: true }, { steps: 60 }, { steps: 120, move: 1 }, { steps: 600 }), world);
}

describe('stepPickups', () => {
  const start = startRun(world, NEW_CLIMB);
  const trace = seedThenShaft(start);
  const took = trace.findIndex((run) => stateAt(run.taken, seed.index));
  const respawned = trace.findIndex((run, i) => runEvents(trace[i - 1] ?? start, run, world).some((e) => e.kind === 'respawned'));

  it('takes the seed the body touches, once', () => {
    expect(took).toBeGreaterThan(0);
    expect(runEvents(trace[took - 1]!, trace[took]!, world)).toContainEqual({ kind: 'seedTaken', seed: seed.index });
    expect(trace.slice(took + 1).flatMap((run, i) => runEvents(trace[took + i]!, run, world)).filter((e) => e.kind === 'seedTaken')).toEqual([]);
  });

  it('keeps the seed through a death, and the respawn clears the potion and returns its spot', () => {
    expect(trace[took]!.potion?.kind).toBe('wisp');
    expect(respawned).toBeGreaterThan(took);
    expect(stateAt(trace[respawned]!.taken, seed.index)).toBe(true);
    expect(trace[respawned]!.potion).toBeNull();
    expect(stateAt(trace[respawned]!.potionSpots, wisp.index)).toEqual({ kind: 'ready' });
  });

  it('starts a hardcore run over with no seeds', () => {
    const hard = seedThenShaft(startRun(world, HARDCORE_START));
    const again = hard.findIndex((run, i) => i > 0 && hard[i - 1]!.phase.kind === 'dying' && run.phase.kind !== 'dying');
    expect(hard.some((run) => stateAt(run.taken, seed.index))).toBe(true);
    expect(stateAt(hard[again]!.taken, seed.index)).toBe(false);
  });
});
