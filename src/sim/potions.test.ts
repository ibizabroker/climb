import { describe, expect, it } from 'vitest';
import type { PotionKind } from '../level/entities';
import { loadWorld } from '../level/worlds';
import { runEvents } from './events';
import { effectiveTuning, POTIONS, SPOT_RETURN_STEPS, stepPotions } from './potions';
import { NEW_CLIMB, startRun, stateAt, withStateAt, type ActivePotion, type RunState } from './run-types';
import { activeWorld } from './solids';
import { script, simulateRun, type Segment } from './testkit';
import { DEFAULT_TUNING, msToSteps } from './tuning';
import { IDLE_FRAME, STEP_HZ, type Player } from './types';

const world = loadWorld('proving-potions');
const FLOOR = 35;
const LEDGE_TOP = 38;
const spotOf = (kind: PotionKind) => world.entities.potions.find((spot) => spot.kind === kind)!;
const ledge = world.entities.hidden[0]!;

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

  it('is taken, and reports it, on the step its spot returns under a player already touching the pod', () => {
    const wisp = spotOf('wisp');
    const mode = { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: wisp.pos.y } as const;
    const run = runAt(wisp.pos.x, null, { pos: { x: wisp.pos.x, y: wisp.pos.y - 0.5 }, mode });
    const waiting = { ...run, potionSpots: withStateAt(run.potionSpots, wisp.index, { kind: 'returning', steps: SPOT_RETURN_STEPS - 1 }) };
    const [next] = play(waiting, { steps: 1 });
    expect(next!.potion).toEqual({ kind: 'wisp', stepsLeft: POTIONS.wisp.steps });
    expect(runEvents(waiting, next!, world)).toContainEqual({ kind: 'potionTaken', potion: 'wisp' });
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

  it('holds one potion at a time, so a pod taken under Feather drops its float and leaves one spot taken', () => {
    const feather = runAt(spotOf('wisp').pos.x, { kind: 'feather', stepsLeft: 500 });
    const withSpot = { ...feather, potionSpots: withStateAt(feather.potionSpots, spotOf('feather').index, { kind: 'taken' }) };
    const trace = play(withSpot, { steps: 20, jump: true }, { steps: 5 });
    const t = trace.findIndex((run) => run.potion?.kind === 'wisp');
    const taken = (run: RunState) => world.entities.potions.filter(({ index }) => stateAt(run.potionSpots, index).kind === 'taken');
    expect(effectiveTuning(DEFAULT_TUNING, trace[t - 1]!.potion).gravity).toBeLessThan(DEFAULT_TUNING.gravity);
    expect(effectiveTuning(DEFAULT_TUNING, trace[t]!.potion)).toBe(DEFAULT_TUNING);
    expect(trace.slice(t).every((run) => run.potion?.kind === 'wisp' && taken(run).map((s) => s.kind).join() === 'wisp')).toBe(true);
  });
});

describe('Feather', () => {
  it('raises a full jump to the apex 0.45 gravity gives', () => {
    const apex = (potion: ActivePotion | null) => Math.max(...play(runAt(2.5, potion), { steps: 200, jump: true }).map((run) => run.player.pos.y)) - FLOOR;
    const derived = DEFAULT_TUNING.jumpVelocity ** 2 / (2 * DEFAULT_TUNING.gravity * 0.45);
    expect(apex({ kind: 'feather', stepsLeft: 1000 })).toBeCloseTo(derived, 0);
    expect(Math.abs(apex({ kind: 'feather', stepsLeft: 1000 }) - derived)).toBeLessThan(0.1);
    expect(apex(null)).toBeLessThan(derived / 2);
  });
});

describe('Ember', () => {
  const onWall = (potion: ActivePotion | null) =>
    play(runAt(1.375, potion, { pos: { x: 1.375, y: 40 }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: 40 } }), {
      steps: 240,
      move: -1,
    });

  it('holds the player still on a wall for 2 seconds', () => {
    const trace = onWall({ kind: 'ember', stepsLeft: 1000 });
    expect(trace.at(-1)!.player.mode.kind).toBe('wallSlide');
    expect(40 - trace.at(-1)!.player.pos.y).toBeLessThan(0.01);
    expect(40 - onWall(null).at(-1)!.player.pos.y).toBeGreaterThan(3);
  });
});

describe('Wisp', () => {
  const start = runAt(spotOf('wisp').pos.x);
  const trace = play(start, { steps: 15, jump: true }, { steps: 5 }, { steps: 10, jump: true }, { steps: 5 }, { steps: 10, jump: true }, { steps: 100 });
  const jumps = trace.flatMap((run, i) => (runEvents(trace[i - 1] ?? start, run, world).some((e) => e.kind === 'jumped') ? [i] : []));

  it('gives one jump in the air at jump velocity, then ends and its spot starts coming back', () => {
    expect(jumps).toEqual([0, 20]);
    expect(trace[20]!.player.vel.y).toBe(DEFAULT_TUNING.jumpVelocity);
    expect(trace[19]!.potion?.kind).toBe('wisp');
    expect(trace[20]!.potion).toBeNull();
    expect(stateAt(trace[20]!.potionSpots, spotOf('wisp').index)).toEqual({ kind: 'returning', steps: 0 });
    expect(runEvents(trace[19]!, trace[20]!, world)).toContainEqual({ kind: 'potionEnded' });
  });

  it('leaves a press just above the floor to the jump buffer, so it becomes a ground jump and keeps Wisp', () => {
    const falling = runAt(2.5, { kind: 'wisp', stepsLeft: 500 }, {
      pos: { x: 2.5, y: FLOOR + 0.5 },
      vel: { x: 0, y: -8 },
      mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: FLOOR + 0.5 },
    });
    const near = play(falling, { steps: 30, jump: true });
    const landed = near.findIndex((run) => run.player.vel.y === DEFAULT_TUNING.jumpVelocity);
    expect(landed).toBeGreaterThan(0);
    expect(near[landed - 1]!.player.pos.y).toBeLessThan(FLOOR + 0.5);
    expect(near.at(-1)!.potion?.kind).toBe('wisp');
  });

  describe('a press above the floor, falling at full speed', () => {
    const at = (glide: boolean, height = 1) => {
      const run = runAt(2.5, { kind: 'wisp', stepsLeft: 500 }, {
        pos: { x: 2.5, y: FLOOR + height },
        vel: { x: 0, y: -DEFAULT_TUNING.maxFallSpeed },
        mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: FLOOR + height },
      });
      return { ...run, powers: { ...run.powers, glide } };
    };
    const jumpOf = (trace: readonly RunState[]) => {
      const i = trace.findIndex((run) => run.player.vel.y === DEFAULT_TUNING.jumpVelocity);
      return { step: i, grounded: trace[i]?.player.pos.y === FLOOR, wisp: trace[i]?.potion?.kind === 'wisp' };
    };

    it('1 tile up, as a tap, becomes a ground jump and keeps Wisp, with the glide or without', () => {
      for (const glide of [false, true]) {
        const tap = jumpOf(play(at(glide), { steps: 1, jump: true }, { steps: 40 }));
        expect(tap, `glide ${glide}`).toMatchObject({ grounded: true, wisp: true });
      }
    });

    it('1 tile up, held into a glide that outlasts the buffer, spends Wisp on the step after the press', () => {
      expect(jumpOf(play(at(true), { steps: 60, jump: true }))).toEqual({ step: 1, grounded: false, wisp: false });
    });

    it('half a tile up, held into a glide that lands in the buffer, becomes a ground jump and keeps Wisp', () => {
      const held = jumpOf(play(at(true, 0.5), { steps: 60, jump: true }));
      expect(held).toMatchObject({ grounded: true, wisp: true });
      expect(held.step).toBeLessThanOrEqual(msToSteps(DEFAULT_TUNING.jumpBufferMs));
    });
  });

  describe('with the glide, a press made in a dash', () => {
    const dashing = (hold: number) => {
      const run = runAt(2.5, { kind: 'wisp', stepsLeft: 500 }, {
        pos: { x: 2.5, y: FLOOR + 4 },
        vel: { x: 0, y: -2 },
        mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 30, bufferedJump: null, fallFrom: FLOOR + 4 },
      });
      const glider = { ...run, powers: { dash: true, glide: true } };
      const trace = play(glider, { steps: 1, dash: true, move: 1 }, { steps: 9, move: 1 }, { steps: hold, jump: true, move: 1 }, { steps: 40, move: 1 });
      const end = trace.findIndex((step, i) => i > 0 && step.player.mode.kind !== 'dash');
      return { end, wisp: trace.findIndex((step) => step.player.vel.y === DEFAULT_TUNING.jumpVelocity), trace };
    };

    it('and held to its end spends Wisp as the dash ends, and does not refill the dash', () => {
      const { end, wisp, trace } = dashing(40);
      expect(wisp).toBe(end);
      expect(trace[end + 1]!.dash.charges).toBe(0);
    });

    it('and let go before its end spends nothing', () => {
      expect(dashing(1).wisp).toBe(-1);
    });

    it('a tap on its last step, over a floor a full-speed fall reaches in the buffer, keeps Wisp', () => {
      const run = runAt(2.5, { kind: 'wisp', stepsLeft: 500 }, {
        pos: { x: 2.5, y: FLOOR + 0.6 },
        mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 30, bufferedJump: null, fallFrom: FLOOR + 0.6 },
      });
      const glider = { ...run, powers: { dash: true, glide: true } };
      const bare = { ...world, entities: { ...world.entities, potions: [] } };
      const dashed = simulateRun(glider, script({ steps: 1, dash: true, move: 1 }, { steps: 40, move: 1 }), bare);
      const end = dashed.findIndex((step, i) => i > 0 && step.player.mode.kind !== 'dash');
      const tap = script({ steps: 1, dash: true, move: 1 }, { steps: end - 1, move: 1 }, { steps: 1, jump: true, move: 1 }, { steps: 40, move: 1 });
      const trace = simulateRun(glider, tap, bare);
      const jumped = trace.findIndex((step) => step.player.vel.y === DEFAULT_TUNING.jumpVelocity);
      expect(trace[end - 1]!.player.mode.kind).toBe('dash');
      expect(trace[jumped]!.player.pos.y).toBe(FLOOR);
      expect(trace[jumped]!.potion?.kind).toBe('wisp');
    });
  });

  it('spends Wisp on a press half a tile above thorns, since the fall dies there before it lands', () => {
    const thorns = loadWorld('proving-glide');
    const bed = thorns.entities.hazards[0]!.rect;
    const pos = { x: (bed.left + bed.right) / 2, y: bed.top + 0.5 };
    const above = startRun(thorns, NEW_CLIMB);
    const run = {
      ...above,
      potion: { kind: 'wisp', stepsLeft: 500 },
      player: { pos, vel: { x: 0, y: -DEFAULT_TUNING.maxFallSpeed }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 9, bufferedJump: null, fallFrom: pos.y } },
    } as const;
    const trace = simulateRun(run, script({ steps: 2, jump: true }, { steps: 30 }), thorns);
    expect(trace[0]!.potion).toBeNull();
    expect(trace.every((step) => step.player.mode.kind !== 'dead')).toBe(true);
  });

  it('spends nothing on a press made before Wisp was taken', () => {
    const high = { x: 2.5, y: FLOOR + 6 };
    const mode = { kind: 'airborne', origin: { via: 'drop' }, steps: 3, bufferedJump: 0, fallFrom: high.y } as const;
    const run = runAt(2.5, { kind: 'wisp', stepsLeft: POTIONS.wisp.steps }, { pos: high, mode });
    const [next] = play({ ...run, powers: { ...run.powers, glide: true } }, { steps: 1 });
    expect(next!.potion?.kind).toBe('wisp');
    expect(next!.player.vel.y).toBeLessThan(0);
  });

  it('gives no third jump', () => {
    expect(trace[35]!.player.mode.kind).toBe('airborne');
    expect(trace[35]!.player.vel.y).toBeLessThan(trace[34]!.player.vel.y + 1e-9);
  });
});

describe('Lumen', () => {
  const onLedge = (stepsLeft: number) =>
    runAt(13.5, { kind: 'lumen', stepsLeft }, { pos: { x: 13.5, y: LEDGE_TOP } });
  const solid = (run: RunState) => activeWorld(run, world).solids.includes(ledge.rect);

  it('makes the hidden ledge solid only while it lasts', () => {
    expect(solid(runAt(2.5, { kind: 'lumen', stepsLeft: 5 }))).toBe(true);
    expect(solid(runAt(2.5))).toBe(false);
  });

  it('lets a jump under the pod land on the hidden ledge', () => {
    const trace = play(runAt(spotOf('lumen').pos.x), { steps: 20, jump: true }, { steps: 30, jump: true, move: 1 }, { steps: 60 });
    expect(trace.at(-1)!.player.pos.y).toBe(LEDGE_TOP);
    expect(trace.at(-1)!.player.mode.kind).toBe('grounded');
  });

  it('keeps the ledge under the player solid after it ends, until the player leaves it', () => {
    const trace = play(onLedge(3), { steps: 240 }, { steps: 60, move: -1 }, { steps: 60 });
    expect(trace[2]!.potion).toBeNull();
    expect(trace[239]!.player).toMatchObject({ pos: { y: LEDGE_TOP }, mode: { kind: 'grounded' } });
    expect(solid(trace[239]!)).toBe(true);
    expect(trace.at(-1)!.player.pos.y).toBe(FLOOR);
    expect(solid(trace.at(-1)!)).toBe(false);
  });

  it('holds the ledge under the feet in any mode, not only a grounded one', () => {
    const before = onLedge(1);
    const sliding = { ...before, player: { ...before.player, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: LEDGE_TOP } } } as const;
    const after = stepPotions(sliding, { before, input: IDLE_FRAME, tuning: DEFAULT_TUNING, world });
    expect(after.potion).toBeNull();
    expect(stateAt(after.held, ledge.index)).toBe(true);
    expect(solid(after)).toBe(true);
  });

  it('does not hold a ledge the player is not standing on when it ends', () => {
    const trace = play(runAt(2.5, { kind: 'lumen', stepsLeft: 3 }), { steps: 5 });
    expect(trace.at(-1)!.held.every((held) => !held)).toBe(true);
    expect(solid(trace.at(-1)!)).toBe(false);
  });

  it('reports the landing of a buffered jump off the hidden ledge', () => {
    const falling = runAt(13.5, { kind: 'lumen', stepsLeft: 500 }, {
      pos: { x: 13.5, y: 40 },
      mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: 40 },
    });
    const lands = play(falling, { steps: 120 }).findIndex((run) => run.player.mode.kind === 'grounded');
    const trace = play(falling, { steps: lands - 3 }, { steps: 10, jump: true });
    const events = runEvents(trace[lands - 1]!, trace[lands]!, world).map((e) => e.kind);
    expect(events).toEqual(['landed', 'jumped']);
  });
});
