import { describe, expect, it } from 'vitest';
import { dashSteps } from '../sim/player';
import { NEW_CLIMB, startRun } from '../sim/run-types';
import { script, simulateRun } from '../sim/testkit';
import { DEFAULT_TUNING } from '../sim/tuning';
import { TEST_ROOM, type World } from '../sim/world';
import { DASH_REACH, demoFrame, demoPlace, DEMO_STEPS } from './power-demo';

const frames = (power: 'dash' | 'glide', side: 1 | -1 = 1) => Array.from({ length: DEMO_STEPS }, (_, step) => demoFrame(power, side, step));

describe('the dash demo', () => {
  it('dashes out and back at the real dash speed, and ends where it began', () => {
    const all = frames('dash');
    const dashing = all.filter(({ current }) => current.mode.kind === 'dash');
    expect(dashing.length).toBe(2 * dashSteps(DEFAULT_TUNING));
    expect(Math.max(...all.map(({ current }) => current.pos.x))).toBeCloseTo(DASH_REACH, 9);
    expect(all[DEMO_STEPS - 1]?.current.pos.x).toBeCloseTo(0, 5);
    expect(demoFrame('dash', 1, DEMO_STEPS).current).toEqual(all[0]?.current);
  });

  it('presses dash on the step each dash begins, and shows the cap down while it lasts', () => {
    const all = frames('dash');
    expect(all.filter(({ input }) => input.dashPressed).length).toBe(2);
    for (const frame of all) expect(frame.pressed).toBe(frame.current.mode.kind === 'dash');
  });

  it('mirrors toward the other side', () => {
    expect(Math.min(...frames('dash', -1).map(({ current }) => current.pos.x))).toBeLessThan(-3.9);
  });
});

describe('the glide demo', () => {
  it('holds jump from the press until the landing, and glides only on the fall', () => {
    const all = frames('glide');
    const held = all.filter(({ input }) => input.jumpHeld);
    expect(held.every(({ pressed }) => pressed)).toBe(true);
    expect(held.some(({ gliding }) => gliding)).toBe(true);
    for (const frame of all) {
      if (frame.gliding) expect(frame.current.vel.y).toBeLessThanOrEqual(0);
    }
    expect(all.filter(({ input }) => input.jumpPressed).length).toBe(1);
  });

  it('falls at the glide speed and lands where it took off', () => {
    const fall = frames('glide').filter(({ gliding }) => gliding);
    expect(fall[1]?.current.vel.y).toBeCloseTo(-DEFAULT_TUNING.maxFallSpeed * 0.3, 5);
    expect(frames('glide').every(({ current }) => current.pos.y >= 0 && current.pos.x === 0)).toBe(true);
  });
});

describe('where the demo stands', () => {
  const FLOOR: World = { ...TEST_ROOM, solids: [{ left: 0, bottom: 0, right: 40, top: 1 }] };

  it('dashes as far and as long as a real dash', () => {
    const run = startRun(FLOOR, { ...NEW_CLIMB, powers: { dash: true, glide: false } });
    const start = { ...run, player: { ...run.player, pos: { x: 10, y: 1 } } };
    const trace = simulateRun(start, script({ steps: 1, dash: true }, { steps: 40 }), FLOOR);
    const end = trace.findIndex(({ player }) => player.mode.kind !== 'dash');
    const demo = frames('dash').filter(({ current }) => current.mode.kind === 'dash');
    expect(Math.max(...demo.map(({ current }) => current.pos.x))).toBeCloseTo(trace[end]!.player.pos.x - 10, 9);
    expect(demo.length / 2).toBe(end + 1);
  });

  it('keeps the preferred side when the dash fits on the floor', () => {
    expect(demoPlace('dash', { x: 10, y: 1 }, FLOOR.solids, 1)).toEqual({ pos: { x: 10, y: 1 }, side: 1 });
    expect(demoPlace('dash', { x: 10, y: 1 }, FLOOR.solids, -1)).toEqual({ pos: { x: 10, y: 1 }, side: -1 });
  });

  it('shifts along a short ledge so the whole dash stays on it', () => {
    const ledge = [
      { left: 13, bottom: 335, right: 18, top: 338 },
      { left: 0, bottom: 300, right: 13, top: 335 },
    ];
    const { pos, side } = demoPlace('dash', { x: 14.5, y: 338 }, ledge, -1);
    expect(pos.y).toBe(338);
    for (const x of [pos.x, pos.x + side * DASH_REACH]) {
      expect(x).toBeGreaterThanOrEqual(13);
      expect(x).toBeLessThanOrEqual(18);
    }
  });

  it('drops to the floor when he touches the shrine in the air', () => {
    expect(demoPlace('glide', { x: 11.5, y: 375 }, [{ left: 10, bottom: 300, right: 18, top: 371 }], 1).pos).toEqual({ x: 11.5, y: 371 });
  });
});
