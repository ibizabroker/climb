import { describe, expect, it } from 'vitest';
import type { PotionKind } from '../level/entities';
import { loadWorld } from '../level/worlds';
import { runEvents } from './events';
import { effectiveTuning, POTIONS, SPOT_RETURN_STEPS } from './potions';
import { NEW_CLIMB, startRun, stateAt, withStateAt, type ActivePotion, type RunState } from './run-types';
import { script, simulateRun, type Segment } from './testkit';
import { DEFAULT_TUNING, msToSteps } from './tuning';
import { STEP_HZ, type Player } from './types';

const world = loadWorld('proving-potions');
const FLOOR = 35;
const spotOf = (kind: PotionKind) => world.entities.potions.find((spot) => spot.kind === kind)!;

/** A fresh run with the player standing at `x` on the floor, or placed as `player` says. */
function runAt(x: number, potion: ActivePotion | null = null, player: Partial<Player> = {}): RunState {
  const run = startRun(world, NEW_CLIMB);
  return { ...run, potion, player: { pos: { x, y: FLOOR }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' }, ...player } };
}

const play = (run: RunState, ...segments: Segment[]) => simulateRun(run, script(...segments), world);
const takenAt = (trace: readonly RunState[]) => trace.findIndex((run) => run.potion !== null);

describe('effectiveTuning', () => {
  const tuned = (kind: PotionKind) => effectiveTuning(DEFAULT_TUNING, { kind, stepsLeft: 1 });

  it('gives Feather 0.45 gravity and half the fall speed, and Ember no wall slide', () => {
    expect(tuned('feather')).toEqual({ ...DEFAULT_TUNING, gravity: DEFAULT_TUNING.gravity * 0.45, maxFallSpeed: DEFAULT_TUNING.maxFallSpeed / 2 });
    expect(tuned('ember')).toEqual({ ...DEFAULT_TUNING, wallSlideSpeed: 0 });
  });

  it('leaves the tuning alone with no potion, Wisp, or Lumen', () => {
    expect(effectiveTuning(DEFAULT_TUNING, null)).toBe(DEFAULT_TUNING);
    expect(tuned('wisp')).toBe(DEFAULT_TUNING);
    expect(tuned('lumen')).toBe(DEFAULT_TUNING);
  });
});

describe('taking a potion', () => {
  it('lasts Feather 8 s, Ember 6 s, Wisp 8 s, and Lumen 10 s', () => {
    expect(Object.fromEntries(Object.entries(POTIONS).map(([kind, rule]) => [kind, rule.steps / STEP_HZ]))).toEqual({
      feather: 8,
      ember: 6,
      wisp: 8,
      lumen: 10,
    });
  });

  it('acts for exactly its steps, from the step after the touch, then its spot returns 3 s later', () => {
    const steps = POTIONS.ember.steps;
    const trace = play(runAt(spotOf('ember').pos.x), { steps: 20, jump: true }, { steps: steps + SPOT_RETURN_STEPS + 20 });
    const t = takenAt(trace);
    const spot = (i: number) => stateAt(trace[i]!.potionSpots, spotOf('ember').index);
    expect(trace[t]!.potion).toEqual({ kind: 'ember', stepsLeft: steps });
    expect(spot(t)).toEqual({ kind: 'taken' });
    expect(trace[t + steps - 1]!.potion?.stepsLeft).toBe(1);
    expect(trace[t + steps]!.potion).toBeNull();
    expect(spot(t + steps)).toEqual({ kind: 'returning', steps: 0 });
    expect(spot(t + steps + SPOT_RETURN_STEPS - 1)).toEqual({ kind: 'returning', steps: SPOT_RETURN_STEPS - 1 });
    expect(spot(t + steps + SPOT_RETURN_STEPS)).toEqual({ kind: 'ready' });
    expect(SPOT_RETURN_STEPS).toBe(msToSteps(3000));
  });

  it('is not taken by walking under the pods', () => {
    const trace = play(runAt(2.5), { steps: 150, move: 1 });
    expect(trace.every((run) => run.potion === null)).toBe(true);
    expect(trace.at(-1)!.player.pos.x).toBeGreaterThan(spotOf('lumen').pos.x);
  });

  it('replaces the active potion, whose spot starts coming back', () => {
    const feather = runAt(spotOf('wisp').pos.x, { kind: 'feather', stepsLeft: 500 });
    const withSpot = { ...feather, potionSpots: withStateAt(feather.potionSpots, spotOf('feather').index, { kind: 'taken' }) };
    const trace = play(withSpot, { steps: 20, jump: true });
    const t = trace.findIndex((run) => run.potion?.kind === 'wisp');
    expect(trace[t]!.potion).toEqual({ kind: 'wisp', stepsLeft: POTIONS.wisp.steps });
    expect(stateAt(trace[t]!.potionSpots, spotOf('feather').index)).toEqual({ kind: 'returning', steps: 0 });
    expect(runEvents(trace[t - 1]!, trace[t]!, world)).toContainEqual({ kind: 'potionTaken', potion: 'wisp' });
  });
});
