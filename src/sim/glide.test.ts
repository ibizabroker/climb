import { describe, expect, it } from 'vitest';
import { entitiesOf } from '../level/entities';
import { GLIDE_FALL, glideTuning, isGliding } from './glide';
import { effectiveTuning } from './potions';
import { NEW_CLIMB, NO_POWERS, startRun, type RunState } from './run-types';
import { script, simulateRun } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME, STEP_HZ, type InputFrame, type Side } from './types';
import { WIND_DRIFT } from './wind';
import { FALL_LIMIT_TILES, TEST_ROOM, type World } from './world';

const HELD: InputFrame = { ...IDLE_FRAME, jumpHeld: true };
const GLIDER = { ...NEW_CLIMB, powers: { dash: false, glide: true, sling: false } };
const glider = (): RunState => startRun(TEST_ROOM, GLIDER);
const plain = (): RunState => startRun(TEST_ROOM, NEW_CLIMB);
/** A full jump from the floor, held for `hold` steps, then 200 steps with the jump let go. */
const jump = (start: RunState, hold: number) => simulateRun(start, script({ steps: hold, jump: true }, { steps: 200 }), TEST_ROOM);
const peak = (trace: readonly RunState[]) => Math.max(...trace.map((run) => run.player.pos.y));
const airSteps = (trace: readonly RunState[]) => trace.findIndex((run) => run.player.mode.kind === 'grounded');
const falling = (run: RunState, vy: number): RunState => ({
  ...run,
  player: { pos: { x: 9, y: 8 }, vel: { x: 0, y: vy }, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 30, bufferedJump: null, fallFrom: 8 } },
});

describe('glideTuning', () => {
  it('returns the tuning it was given on every step that does not glide', () => {
    const rising = falling(glider(), 5);
    const wall: RunState = { ...glider(), player: { ...glider().player, mode: { kind: 'wallSlide', side: 1, steps: 3, fallFrom: 8 } } };
    expect(glideTuning(DEFAULT_TUNING, glider(), HELD)).toBe(DEFAULT_TUNING);
    expect(glideTuning(DEFAULT_TUNING, rising, HELD)).toBe(DEFAULT_TUNING);
    expect(glideTuning(DEFAULT_TUNING, wall, HELD)).toBe(DEFAULT_TUNING);
    expect(glideTuning(DEFAULT_TUNING, falling(glider(), -3), IDLE_FRAME)).toBe(DEFAULT_TUNING);
    expect(glideTuning(DEFAULT_TUNING, falling(plain(), -3), HELD)).toBe(DEFAULT_TUNING);
  });

  it('scales only the fall speed while the power is held, jump is held, and the body falls', () => {
    const run = falling(glider(), -3);
    expect(isGliding(run, HELD)).toBe(true);
    expect(glideTuning(DEFAULT_TUNING, run, HELD)).toEqual({ ...DEFAULT_TUNING, maxFallSpeed: DEFAULT_TUNING.maxFallSpeed * GLIDE_FALL });
  });

  it('slows the fall under Feather too, from the fall speed Feather leaves', () => {
    const feather = effectiveTuning(DEFAULT_TUNING, { kind: 'feather', stepsLeft: 100 });
    expect(glideTuning(feather, falling(glider(), -1), HELD).maxFallSpeed).toBe(feather.maxFallSpeed * GLIDE_FALL);
  });
});

describe('a glide', () => {
  it('rises exactly as high as the same jump without the power', () => {
    for (const hold of [1, 8, 27, 60, 400]) expect(peak(jump(glider(), hold))).toBe(peak(jump(plain(), hold)));
  });

  it('falls no faster than the glide speed while jump is held, and stays in the air longer for it', () => {
    const held = jump(glider(), 400);
    const fastest = Math.min(...held.map((run) => run.player.vel.y));
    expect(fastest).toBe(-DEFAULT_TUNING.maxFallSpeed * GLIDE_FALL);
    expect(airSteps(held)).toBeGreaterThan(airSteps(jump(plain(), 400)) + 20);
  });

  it('ends on the step jump is let go, and the fall speeds up again', () => {
    const trace = simulateRun(glider(), script({ steps: 80, jump: true }, { steps: 20 }), TEST_ROOM);
    expect(trace[79]!.player.vel.y).toBe(-DEFAULT_TUNING.maxFallSpeed * GLIDE_FALL);
    expect(trace[80]!.player.vel.y).toBeLessThan(trace[79]!.player.vel.y);
  });

  it('leaves a run without the power falling at full speed with jump held', () => {
    expect(Math.min(...jump(plain(), 400).map((run) => run.player.vel.y))).toBeLessThan(-DEFAULT_TUNING.maxFallSpeed * GLIDE_FALL);
  });
});

describe('a glide in wind', () => {
  /** An open floor 30 tiles wide, with a zone of wind over all of it when `side` is given. */
  const field = (side?: Side): World => ({
    solids: [{ left: 0, bottom: 0, right: 30, top: 1 }],
    spawn: { x: 15, y: 1 },
    fallLimit: FALL_LIMIT_TILES,
    height: 30,
    entities: entitiesOf({ winds: side ? [{ rect: { left: 0, bottom: 1, right: 30, top: 30 }, side }] : [] }),
    entry: NO_POWERS,
  });
  const HELD_JUMP = script({ steps: 400, jump: true });
  const flight = (world: World) => {
    const trace = simulateRun(startRun(world, GLIDER), HELD_JUMP, world);
    return trace.slice(0, airSteps(trace) + 1);
  };

  it('falls at the glide speed and is carried the wind drift on every step in the air, so it lands the same way each time', () => {
    const still = flight(field());
    for (const side of [-1, 1] as const) {
      const blown = flight(field(side));
      expect(blown.length).toBe(still.length);
      expect(blown.map((run) => run.player.pos.y)).toEqual(still.map((run) => run.player.pos.y));
      expect(Math.min(...blown.map((run) => run.player.vel.y))).toBe(-DEFAULT_TUNING.maxFallSpeed * GLIDE_FALL);
      const airborne = blown.filter((run) => run.player.mode.kind === 'airborne').length;
      expect(blown.at(-1)!.player.pos.x - still.at(-1)!.player.pos.x).toBeCloseTo((side * airborne * WIND_DRIFT) / STEP_HZ, 9);
      expect(flight(field(side))).toEqual(blown);
    }
  });
});
