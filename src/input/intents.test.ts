import { describe, expect, it } from 'vitest';
import { spawnPlayer, stepPlayer } from '../sim/player';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, STEP_SECONDS } from '../sim/types';
import { TEST_ROOM } from '../sim/world';
import { createIntents } from './intents';

describe('createIntents', () => {
  it('reports a dash press and release between two samples as exactly one pressed frame, and leaves move alone', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD', 5);
    const running = { ...IDLE_FRAME, move: 1 };
    expect(intents.sampleFrame(10)).toEqual(running);

    intents.hold('dash', 'KeyX', 11);
    intents.release('dash', 'KeyX', 12);

    expect(intents.sampleFrame(20)).toEqual({ ...running, dashHeld: true, dashPressed: true });
    expect(intents.sampleFrame(30)).toEqual(running);
  });

  it('keeps the direction held before a dash that is still down', () => {
    const intents = createIntents();
    intents.hold('left', 'KeyA', 1);
    intents.hold('dash', 'KeyX', 2);

    expect(intents.sampleFrame(10)).toEqual({ ...IDLE_FRAME, move: -1, dashHeld: true, dashPressed: true });
    expect(intents.sampleFrame(20)).toEqual({ ...IDLE_FRAME, move: -1, dashHeld: true, dashPressed: false });
  });

  it('reports a press and release inside one step as exactly one pressed frame', () => {
    const intents = createIntents();
    expect(intents.sampleFrame(10)).toEqual(IDLE_FRAME);

    intents.hold('jump', 'Space', 11);
    intents.release('jump', 'Space', 12);

    expect(intents.sampleFrame(20)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(30)).toEqual(IDLE_FRAME);
  });

  it('reports a held jump as pressed once and held until released', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space', 5);

    expect(intents.sampleFrame(10)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(20)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: false });

    intents.release('jump', 'Space', 25);
    expect(intents.sampleFrame(30)).toEqual(IDLE_FRAME);
  });

  it('shows a button up for one step before it presses it again, so a press never follows a held step', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space', 1);
    intents.release('jump', 'Space', 2);
    expect(intents.sampleFrame(10)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });

    intents.hold('jump', 'Space', 11);
    expect(intents.sampleFrame(20)).toEqual(IDLE_FRAME);
    expect(intents.sampleFrame(30)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(40)).toEqual({ ...IDLE_FRAME, jumpHeld: true });
  });

  it('presses a held dash again after a release and a hold inside one step, with the dash up for the step between', () => {
    const intents = createIntents();
    intents.hold('dash', 'KeyX', 1);
    expect(intents.sampleFrame(10)).toMatchObject({ dashHeld: true, dashPressed: true });

    intents.release('dash', 'KeyX', 11);
    intents.hold('dash', 'KeyX', 12);
    expect(intents.sampleFrame(20)).toMatchObject({ dashHeld: false, dashPressed: false });
    expect(intents.sampleFrame(30)).toMatchObject({ dashHeld: true, dashPressed: true });
  });

  it('holds an event back until a step that ends at or after its time', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space', 25);
    intents.release('jump', 'Space', 45);

    expect(intents.sampleFrame(10)).toEqual(IDLE_FRAME);
    expect(intents.sampleFrame(20)).toEqual(IDLE_FRAME);
    expect(intents.sampleFrame(30)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(40)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: false });
    expect(intents.sampleFrame(50)).toEqual(IDLE_FRAME);
  });

  it('applies an event whose time equals the step time', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD', 10);
    expect(intents.sampleFrame(10).move).toBe(1);
  });

  it('keeps the order of arrival when a later event carries an earlier time', () => {
    const intents = createIntents();
    intents.hold('left', 'KeyA', 30);
    intents.release('left', 'KeyA', 5);

    expect(intents.sampleFrame(10).move).toBe(0);
    expect(intents.sampleFrame(20).move).toBe(0);
    expect(intents.sampleFrame(30).move).toBe(0);
    expect(intents.sampleFrame(40).move).toBe(0);
  });

  it('applies a release that arrives first before the hold that follows it', () => {
    const intents = createIntents();
    intents.release('right', 'pointer', 20);
    intents.hold('right', 'pointer', 5);

    expect(intents.sampleFrame(10).move).toBe(0);
    expect(intents.sampleFrame(20).move).toBe(1);
  });

  it('applies events with equal times in arrival order', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD', 5);
    intents.release('right', 'KeyD', 5);
    intents.hold('left', 'KeyA', 5);
    expect(intents.sampleFrame(10).move).toBe(-1);
  });

  it('does not press again when a writer repeats a hold it already has', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space', 5);
    intents.sampleFrame(10);

    intents.hold('jump', 'Space', 15);
    expect(intents.sampleFrame(20).jumpPressed).toBe(false);
  });

  it('presses again when a second jump key goes down while the first is held, with jump up for the step between', () => {
    const intents = createIntents();
    intents.hold('jump', 'KeyW', 5);
    intents.sampleFrame(10);

    intents.hold('jump', 'Space', 15);
    expect(intents.sampleFrame(20)).toEqual(IDLE_FRAME);
    expect(intents.sampleFrame(21)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });

    intents.release('jump', 'Space', 25);
    expect(intents.sampleFrame(30)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: false });
  });

  it('reports two taps inside one step as one press', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space', 1);
    intents.release('jump', 'Space', 2);
    intents.hold('jump', 'Space', 3);
    intents.release('jump', 'Space', 4);

    expect(intents.sampleFrame(10).jumpPressed).toBe(true);
    expect(intents.sampleFrame(20).jumpPressed).toBe(false);
  });

  it('follows the newest direction when left and right are both held', () => {
    const intents = createIntents();
    intents.hold('left', 'ArrowLeft', 5);
    expect(intents.sampleFrame(10).move).toBe(-1);

    intents.hold('right', 'ArrowRight', 15);
    expect(intents.sampleFrame(20).move).toBe(1);

    intents.release('right', 'ArrowRight', 25);
    expect(intents.sampleFrame(30).move).toBe(-1);

    intents.release('left', 'ArrowLeft', 35);
    expect(intents.sampleFrame(40).move).toBe(0);
  });

  it('falls back to the newest direction still held when a newer one is released', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD', 1);
    intents.hold('left', 'KeyA', 2);
    intents.hold('right', 'ArrowRight', 3);
    expect(intents.sampleFrame(10).move).toBe(1);

    intents.release('right', 'ArrowRight', 15);
    expect(intents.sampleFrame(20).move).toBe(-1);

    intents.release('left', 'KeyA', 25);
    expect(intents.sampleFrame(30).move).toBe(1);
  });

  it('keeps a button held while any of its writers holds it', () => {
    const intents = createIntents();
    intents.hold('right', 'ArrowRight', 1);
    intents.hold('right', 'KeyD', 2);
    intents.release('right', 'KeyD', 3);
    expect(intents.sampleFrame(10).move).toBe(1);
  });

  it('drops every hold on releaseAll but keeps a press that was not read yet', () => {
    const intents = createIntents();
    intents.hold('right', 'ArrowRight', 1);
    intents.hold('jump', 'Space', 2);
    intents.releaseAll(3);

    expect(intents.sampleFrame(10)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(20)).toEqual(IDLE_FRAME);
  });

  it('keeps a hold made after a releaseAll', () => {
    const intents = createIntents();
    intents.hold('right', 'ArrowRight', 1);
    intents.releaseAll(2);
    intents.hold('left', 'ArrowLeft', 3);
    expect(intents.sampleFrame(10).move).toBe(-1);
  });

  it('applies a due event from one writer while another writer waits on a later time', () => {
    const intents = createIntents();
    intents.hold('right', 'ArrowRight', 15);
    intents.hold('jump', 'script', 10);

    expect(intents.sampleFrame(10)).toEqual({ ...IDLE_FRAME, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame(20).move).toBe(1);
  });

  it('holds a releaseAll back behind an earlier event that is not due', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD', 30);
    intents.releaseAll(5);

    expect(intents.sampleFrame(10).move).toBe(0);
    expect(intents.sampleFrame(20).move).toBe(0);
    expect(intents.sampleFrame(30).move).toBe(0);
  });

  it('holds every writer back behind a releaseAll that is not due', () => {
    const intents = createIntents();
    intents.releaseAll(30);
    intents.hold('left', 'KeyA', 5);

    expect(intents.sampleFrame(10).move).toBe(0);
    expect(intents.sampleFrame(20).move).toBe(0);
    expect(intents.sampleFrame(30).move).toBe(-1);
  });

  it('keeps a kept button held through releaseAll and drops the rest', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD', 1);
    intents.hold('jump', 'Space', 2);
    expect(intents.sampleFrame(5)).toEqual({ ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: true });

    intents.releaseAll(6, ['jump']);
    expect(intents.sampleFrame(10)).toEqual({ ...IDLE_FRAME, jumpHeld: true });

    intents.release('jump', 'Space', 11);
    expect(intents.sampleFrame(20)).toEqual(IDLE_FRAME);
  });

  it('flies the same jump through a pause when the jump key stays down', () => {
    const STEP_MS = STEP_SECONDS * 1000;
    const fly = (pauseAfter: number | null) => {
      const intents = createIntents();
      let player = spawnPlayer(TEST_ROOM);
      intents.hold('jump', 'Space', 0);
      const trace = [];
      for (let step = 1; step <= 40; step++) {
        if (step === pauseAfter) {
          intents.releaseAll(step * STEP_MS, ['jump']);
          intents.sampleFrame(step * STEP_MS);
        }
        player = stepPlayer(player, intents.sampleFrame(step * STEP_MS), TEST_ROOM, DEFAULT_TUNING);
        trace.push(player);
      }
      return trace;
    };
    const unpaused = fly(null);
    expect(unpaused[20]?.vel.y).toBeGreaterThan(0);
    expect(fly(10)).toEqual(unpaused);
  });
});
