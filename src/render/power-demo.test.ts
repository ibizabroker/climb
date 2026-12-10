import { describe, expect, it } from 'vitest';
import { dashSteps, PLAYER_BODY } from '../sim/player';
import { NEW_CLIMB, startRun } from '../sim/run-types';
import { script, simulateRun } from '../sim/testkit';
import { DEFAULT_TUNING } from '../sim/tuning';
import { TEST_ROOM, type World } from '../sim/world';
import { DASH_REACH, DEMO_STAGES, demoFrame, DEMO_STEPS } from './power-demo';

const frames = (power: 'dash' | 'glide') => Array.from({ length: DEMO_STEPS }, (_, step) => demoFrame(power, step));

describe('the dash demo', () => {
  it('dashes out and back at the real dash speed, and ends where it began', () => {
    const all = frames('dash');
    const dashing = all.filter(({ current }) => current.mode.kind === 'dash');
    expect(dashing.length).toBe(2 * dashSteps(DEFAULT_TUNING));
    expect(Math.max(...all.map(({ current }) => current.pos.x))).toBeCloseTo(DASH_REACH, 9);
    expect(all[DEMO_STEPS - 1]?.current.pos.x).toBeCloseTo(0, 5);
    expect(demoFrame('dash', DEMO_STEPS).current).toEqual(all[0]?.current);
  });

  it('presses dash on the step each dash begins, and shows the cap down while it lasts', () => {
    const all = frames('dash');
    expect(all.filter(({ input }) => input.dashPressed).length).toBe(2);
    for (const frame of all) expect(frame.pressed).toBe(frame.current.mode.kind === 'dash');
  });

  it('dashes as far and as long as a real dash', () => {
    const floor: World = { ...TEST_ROOM, solids: [{ left: 0, bottom: 0, right: 40, top: 1 }] };
    const run = startRun(floor, { ...NEW_CLIMB, powers: { dash: true, glide: false } });
    const start = { ...run, player: { ...run.player, pos: { x: 10, y: 1 } } };
    const trace = simulateRun(start, script({ steps: 1, dash: true }, { steps: 40 }), floor);
    const end = trace.findIndex(({ player }) => player.mode.kind !== 'dash');
    const demo = frames('dash').filter(({ current }) => current.mode.kind === 'dash');
    expect(Math.max(...demo.map(({ current }) => current.pos.x))).toBeCloseTo(trace[end]!.player.pos.x - 10, 9);
    expect(demo.length / 2).toBe(end + 1);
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

  it('falls at the glide speed and lands where it took off, so the loop ends where it began', () => {
    const all = frames('glide');
    const fall = all.filter(({ gliding }) => gliding);
    expect(fall[1]?.current.vel.y).toBeCloseTo(-DEFAULT_TUNING.maxFallSpeed * 0.3, 5);
    expect(all.every(({ current }) => current.pos.y >= 0 && current.pos.x === 0)).toBe(true);
    expect(all[DEMO_STEPS - 1]?.current).toEqual(all[0]?.current);
  });
});

describe('the stage', () => {
  it.each(['dash', 'glide'] as const)('frames the whole %s, with Umbo standing on its floor whenever he is down', (power) => {
    const { view, floor } = DEMO_STAGES[power];
    for (const { current } of frames(power)) {
      const { x, y } = current.pos;
      expect(x - PLAYER_BODY.halfWidth).toBeGreaterThan(view.left);
      expect(x + PLAYER_BODY.halfWidth).toBeLessThan(view.right);
      expect(y + PLAYER_BODY.height).toBeLessThan(view.top);
      if (y === floor.top) expect(floor.left < x && x < floor.right).toBe(true);
    }
    expect(floor.left).toBeGreaterThan(view.left);
    expect(floor.right).toBeLessThan(view.right);
    expect(floor.bottom).toBeLessThan(view.bottom);
  });
});
