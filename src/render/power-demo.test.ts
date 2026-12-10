import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../sim/tuning';
import { demoFrame, DEMO_STEPS } from './power-demo';

const frames = (power: 'dash' | 'glide', side: 1 | -1 = 1) => Array.from({ length: DEMO_STEPS }, (_, step) => demoFrame(power, side, step));

describe('the dash demo', () => {
  it('dashes out and back at the real dash speed, and ends where it began', () => {
    const all = frames('dash');
    const dashing = all.filter(({ current }) => current.mode.kind === 'dash');
    expect(dashing.length).toBe(2 * Math.round((DEFAULT_TUNING.dashMs / 1000) * 120));
    expect(Math.max(...all.map(({ current }) => current.pos.x))).toBeCloseTo((DEFAULT_TUNING.dashSpeed * Math.round((DEFAULT_TUNING.dashMs / 1000) * 120)) / 120, 5);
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
