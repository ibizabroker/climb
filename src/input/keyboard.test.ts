import { describe, expect, it } from 'vitest';
import { IDLE_FRAME } from '../sim/types';
import { DEFAULT_BINDINGS, rebind, type Bindings } from './bindings';
import { createIntents } from './intents';
import { bindKeyboard } from './keyboard';

const LATER = Number.MAX_SAFE_INTEGER;

function harness() {
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const window = Object.assign(new EventTarget(), { document });
  const intents = createIntents();
  let bindings: Bindings = DEFAULT_BINDINGS;
  bindKeyboard(window as unknown as Window, intents, () => bindings);

  const key = (type: 'keydown' | 'keyup', code: string, init: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, ...init });
    window.dispatchEvent(event);
    return event;
  };
  return { window, document, intents, key, rebind: (next: Bindings) => (bindings = next) };
}

describe('bindKeyboard', () => {
  it('follows a rebind at once, without rebinding the listener', () => {
    const h = harness();
    h.rebind(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyJ'));
    expect(h.key('keydown', 'KeyJ').defaultPrevented).toBe(true);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: true, jumpHeld: true });
    h.key('keyup', 'KeyJ');
    expect(h.key('keydown', 'Space').defaultPrevented).toBe(false);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: false, jumpHeld: false });
  });

  it('releases a key that was rebound while held', () => {
    const h = harness();
    h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpHeld: true });
    h.rebind(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyJ'));
    h.key('keyup', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpHeld: false });
  });

  it('releases a key that was swapped to another action while held', () => {
    const h = harness();
    h.key('keydown', 'KeyA');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: -1 });
    h.rebind(rebind(DEFAULT_BINDINGS, 'dash', 0, 'KeyA'));
    h.key('keyup', 'KeyA');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: 0, dashHeld: false });
  });

  it('moves with a key that was swapped from another action', () => {
    const h = harness();
    h.rebind(rebind(DEFAULT_BINDINGS, 'dash', 0, 'KeyA'));
    h.key('keydown', 'KeyA');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: 0, dashPressed: true });
    h.key('keyup', 'KeyA');
    h.key('keydown', 'KeyX');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: -1 });
  });

  it.each([
    ['ArrowLeft', -1],
    ['KeyA', -1],
    ['ArrowRight', 1],
    ['KeyD', 1],
  ])('moves with %s', (code, move) => {
    const h = harness();
    h.key('keydown', code);
    expect(h.intents.sampleFrame(LATER).move).toBe(move);
    h.key('keyup', code);
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  it.each(['ArrowUp', 'KeyW', 'Space', 'KeyZ'])('jumps with %s', (code) => {
    const h = harness();
    expect(h.key('keydown', code).defaultPrevented).toBe(true);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: true, jumpHeld: true });
  });

  it('dashes with X and leaves the move alone', () => {
    const h = harness();
    h.key('keydown', 'KeyD');
    expect(h.key('keydown', 'KeyX').defaultPrevented).toBe(true);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: 1, dashPressed: true, dashHeld: true, jumpPressed: false });
  });

  it('leaves Shift to the system, so the Shift that begins a screenshot chord does not dash', () => {
    const h = harness();
    expect(h.key('keydown', 'ShiftLeft').defaultPrevented).toBe(false);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ dashPressed: false, dashHeld: false });
  });

  it('stamps a key with the time of its event, not of the frame that reads it', () => {
    const h = harness();
    const down = h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(down.timeStamp - 0.001).jumpPressed).toBe(false);
    expect(h.intents.sampleFrame(down.timeStamp).jumpPressed).toBe(true);
  });

  it('ignores auto-repeat and keys pressed with a modifier', () => {
    const h = harness();
    h.key('keydown', 'Space', { repeat: true });
    h.key('keydown', 'KeyD', { metaKey: true });
    expect(h.intents.sampleFrame(LATER)).toEqual(IDLE_FRAME);
  });

  it('releases a key whose code it went down with, whatever character Shift or Caps Lock makes it type', () => {
    const h = harness();
    h.key('keydown', 'KeyA', { key: 'a' });
    h.key('keyup', 'KeyA', { key: 'A', shiftKey: true });
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  // macOS sends no keyup for a key let go while Cmd is down, so Cmd+Shift+4 mid-run used to leave Umbo walking.
  it.fails('lets go of every held key when Cmd goes down, since its keyup may never come', () => {
    const h = harness();
    h.key('keydown', 'KeyA');
    h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: -1, jumpHeld: true });
    h.key('keydown', 'MetaLeft', { metaKey: true });
    h.key('keyup', 'MetaLeft');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('releases every key when the window loses focus', () => {
    const h = harness();
    h.key('keydown', 'KeyD');
    h.window.dispatchEvent(new Event('blur'));
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  it('releases every key when the tab becomes hidden, and not when it is shown again', () => {
    const h = harness();
    h.key('keydown', 'KeyD');
    h.document.visibilityState = 'hidden';
    h.document.dispatchEvent(new Event('visibilitychange'));
    expect(h.intents.sampleFrame(LATER).move).toBe(0);

    h.key('keydown', 'KeyA');
    h.document.visibilityState = 'visible';
    h.document.dispatchEvent(new Event('visibilitychange'));
    expect(h.intents.sampleFrame(LATER).move).toBe(-1);
  });
});
