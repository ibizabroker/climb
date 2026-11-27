import { describe, expect, it } from 'vitest';
import { createIntents } from './intents';

const IDLE = { move: 0, jumpHeld: false, jumpPressed: false };

describe('createIntents', () => {
  it('reports a press and release between two samples as exactly one pressed frame', () => {
    const intents = createIntents();
    expect(intents.sampleFrame()).toEqual(IDLE);

    intents.hold('jump', 'Space');
    intents.release('jump', 'Space');

    expect(intents.sampleFrame()).toEqual({ move: 0, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame()).toEqual(IDLE);
  });

  it('reports a held jump as pressed once and held until released', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space');

    expect(intents.sampleFrame()).toEqual({ move: 0, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame()).toEqual({ move: 0, jumpHeld: true, jumpPressed: false });

    intents.release('jump', 'Space');
    expect(intents.sampleFrame()).toEqual(IDLE);
  });

  it('does not press again when a writer repeats a hold it already has', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space');
    intents.sampleFrame();

    intents.hold('jump', 'Space');
    expect(intents.sampleFrame().jumpPressed).toBe(false);
  });

  it('presses again when a second jump key goes down while the first is held', () => {
    const intents = createIntents();
    intents.hold('jump', 'KeyW');
    intents.sampleFrame();

    intents.hold('jump', 'Space');
    expect(intents.sampleFrame().jumpPressed).toBe(true);

    intents.release('jump', 'Space');
    expect(intents.sampleFrame()).toEqual({ move: 0, jumpHeld: true, jumpPressed: false });
  });

  it('reports two taps between samples as one press', () => {
    const intents = createIntents();
    intents.hold('jump', 'Space');
    intents.release('jump', 'Space');
    intents.hold('jump', 'Space');
    intents.release('jump', 'Space');

    expect(intents.sampleFrame().jumpPressed).toBe(true);
    expect(intents.sampleFrame().jumpPressed).toBe(false);
  });

  it('follows the newest direction when left and right are both held', () => {
    const intents = createIntents();
    intents.hold('left', 'ArrowLeft');
    expect(intents.sampleFrame().move).toBe(-1);

    intents.hold('right', 'ArrowRight');
    expect(intents.sampleFrame().move).toBe(1);

    intents.release('right', 'ArrowRight');
    expect(intents.sampleFrame().move).toBe(-1);

    intents.release('left', 'ArrowLeft');
    expect(intents.sampleFrame().move).toBe(0);
  });

  it('falls back to the newest direction still held when a newer one is released', () => {
    const intents = createIntents();
    intents.hold('right', 'KeyD');
    intents.hold('left', 'KeyA');
    intents.hold('right', 'ArrowRight');
    expect(intents.sampleFrame().move).toBe(1);

    intents.release('right', 'ArrowRight');
    expect(intents.sampleFrame().move).toBe(-1);

    intents.release('left', 'KeyA');
    expect(intents.sampleFrame().move).toBe(1);
  });

  it('keeps a button held while any of its writers holds it', () => {
    const intents = createIntents();
    intents.hold('right', 'ArrowRight');
    intents.hold('right', 'KeyD');
    intents.release('right', 'KeyD');
    expect(intents.sampleFrame().move).toBe(1);
  });

  it('drops every hold on releaseAll but keeps a press that was not read yet', () => {
    const intents = createIntents();
    intents.hold('right', 'ArrowRight');
    intents.hold('jump', 'Space');
    intents.releaseAll();

    expect(intents.sampleFrame()).toEqual({ move: 0, jumpHeld: true, jumpPressed: true });
    expect(intents.sampleFrame()).toEqual(IDLE);
  });
});
