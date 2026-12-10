import { describe, expect, it } from 'vitest';
import { unpressableStep } from '../debug/replay-frames';
import { spawnPlayer, stepPlayer } from '../sim/player';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, STEP_SECONDS, type InputFrame } from '../sim/types';
import { TEST_ROOM } from '../sim/world';
import { DEFAULT_BINDINGS, rebind, type Bindings } from './bindings';
import { createIntents, KEPT_INTO_A_NEW_RUN, KEPT_THROUGH_MENUS } from './intents';
import { bindKeyboard } from './keyboard';

const LATER = Number.MAX_SAFE_INTEGER;

function harness() {
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const window = Object.assign(new EventTarget(), { document });
  const intents = createIntents();
  let bindings: Bindings = DEFAULT_BINDINGS;
  bindKeyboard(window as unknown as Window, intents, () => bindings);

  const key = (type: 'keydown' | 'keyup', code: string, init: object = {}) => {
    const event = new Event(type, { cancelable: true });
    for (const [name, value] of Object.entries({ code, ...init })) Object.defineProperty(event, name, { value });
    window.dispatchEvent(event);
    return event;
  };
  return { window, document, intents, key, rebind: (next: Bindings) => (bindings = next) };
}

describe('bindKeyboard', () => {
  it('follows a rebind at once, without rebinding the listener', () => {
    const h = harness();
    h.rebind(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyK'));
    expect(h.key('keydown', 'KeyK').defaultPrevented).toBe(true);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: true, jumpHeld: true });
    h.key('keyup', 'KeyK');
    expect(h.key('keydown', 'Space').defaultPrevented).toBe(false);
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: false, jumpHeld: false });
  });

  it('releases a key that was rebound while held', () => {
    const h = harness();
    h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpHeld: true });
    h.rebind(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyK'));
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

  it('ignores a repeat of jump or dash and keys pressed with a modifier', () => {
    const h = harness();
    h.key('keydown', 'Space', { repeat: true });
    h.key('keydown', 'KeyX', { repeat: true });
    h.key('keydown', 'KeyD', { metaKey: true });
    expect(h.intents.sampleFrame(LATER)).toEqual(IDLE_FRAME);
  });

  it('holds a direction again on its repeat, so a key still down picks up after its hold was dropped', () => {
    const h = harness();
    h.key('keydown', 'KeyD');
    h.intents.releaseAll(0);
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
    h.key('keydown', 'KeyD', { repeat: true });
    expect(h.intents.sampleFrame(LATER).move).toBe(1);
    h.key('keyup', 'KeyD');
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  it('presses a key again when it goes down without its keyup having come', () => {
    const h = harness();
    h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: true, jumpHeld: true });
    h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: false, jumpHeld: false });
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: true, jumpHeld: true });
    h.key('keyup', 'Space');
    expect(h.intents.sampleFrame(LATER)).toEqual(IDLE_FRAME);
  });

  it('stops when a direction goes down again without its keyup and then comes up', () => {
    const h = harness();
    h.key('keydown', 'KeyA');
    h.key('keydown', 'KeyD');
    h.key('keydown', 'KeyA');
    expect(h.intents.sampleFrame(LATER).move).toBe(-1);
    h.key('keyup', 'KeyA');
    expect(h.intents.sampleFrame(LATER).move).toBe(1);
  });

  it('jumps as high with a second jump key pressed mid-rise as with the first key alone', () => {
    const apexWith = (secondKeyAtMs: number | null) => {
      const h = harness();
      h.key('keydown', 'ArrowUp', { timeStamp: 0 });
      if (secondKeyAtMs !== null) h.key('keydown', 'Space', { timeStamp: secondKeyAtMs });
      let player = spawnPlayer(TEST_ROOM);
      let apex = 0;
      for (let step = 1; step <= 120; step++) {
        player = stepPlayer(player, h.intents.sampleFrame(step * STEP_SECONDS * 1000), TEST_ROOM, DEFAULT_TUNING);
        apex = Math.max(apex, player.pos.y - TEST_ROOM.spawn.y);
      }
      return apex;
    };
    expect(apexWith(null)).toBeGreaterThan(4);
    expect(apexWith(60)).toBe(apexWith(null));
  });

  it('writes only frames a key can make, whatever keyups go missing and whatever menus and focus do', () => {
    // One key a button: unpressableStep holds that a press needs the button up the step before, which is true of one
    // key, while a second key really can press a button another key holds.
    const codes = ['Space', 'KeyX', 'KeyA', 'KeyD'];
    let phantoms = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let state = seed;
      const random = (n: number) => ((state = (state * 48271) % 2147483647) % n);
      const h = harness();
      const frames: InputFrame[] = [];
      let now = 0;
      let stepTime = 0;
      for (let op = 0; op < 300; op++) {
        now += random(4);
        const code = codes[random(codes.length)] ?? 'Space';
        const roll = random(11);
        if (roll === 0) h.key('keydown', code, { timeStamp: now });
        else if (roll === 1) h.key('keydown', code, { timeStamp: now, repeat: true });
        else if (roll === 2) h.key('keyup', code, { timeStamp: now });
        else if (roll === 3) h.key('keydown', 'MetaLeft', { timeStamp: now, key: 'Meta', metaKey: true });
        else if (roll === 4) h.key('keyup', 'MetaLeft', { timeStamp: now, key: 'Meta' });
        else if (roll === 5) h.intents.releaseAll(now, KEPT_THROUGH_MENUS);
        else if (roll === 6) h.intents.drain(now);
        else if (roll === 7) h.window.dispatchEvent(Object.defineProperty(new Event('blur'), 'timeStamp', { value: now }));
        else {
          // A step can end before the newest event, as when the loop catches up on several steps in one frame.
          stepTime = Math.max(stepTime, now - random(6));
          frames.push(h.intents.sampleFrame(stepTime));
        }
      }
      if (unpressableStep(frames) !== null) phantoms++;
    }
    expect(phantoms).toBe(0);
  });

  it('releases a key whose code it went down with, whatever character Shift or Caps Lock makes it type', () => {
    const h = harness();
    h.key('keydown', 'KeyA', { key: 'a' });
    h.key('keyup', 'KeyA', { key: 'A', shiftKey: true });
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  // macOS sends no keyup for a key let go while Cmd is down, so Cmd+Shift+4 mid-run used to leave Umbo walking.
  it('lets go of held directions when Cmd goes down, since their keyup may never come, and keeps a jump in the air', () => {
    const h = harness();
    h.key('keydown', 'KeyA');
    h.key('keydown', 'Space');
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: -1, jumpHeld: true });
    h.key('keydown', 'MetaLeft', { key: 'Meta', metaKey: true });
    h.key('keyup', 'MetaLeft', { key: 'Meta' });
    expect(h.intents.sampleFrame(LATER)).toMatchObject({ move: 0, jumpHeld: true, jumpPressed: false });
    h.key('keydown', 'KeyA', { repeat: true });
    expect(h.intents.sampleFrame(LATER).move).toBe(-1);
  });

  it('knows Cmd by its key where an older browser names its code OSLeft', () => {
    const h = harness();
    h.key('keydown', 'KeyD');
    h.key('keydown', 'OSLeft', { key: 'Meta', metaKey: true });
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  it('keeps a direction still down held through a pause and a resume, with no repeat to hold it again', () => {
    const h = harness();
    h.key('keydown', 'KeyD');
    h.intents.releaseAll(0, KEPT_THROUGH_MENUS);
    h.intents.releaseAll(0, KEPT_THROUGH_MENUS);
    expect(h.intents.sampleFrame(LATER).move).toBe(1);
    h.key('keyup', 'KeyD');
    expect(h.intents.sampleFrame(LATER).move).toBe(0);
  });

  // main.ts's dispatch lets go of all but the kept buttons on every menu change, and drains latched presses on the way
  // back to play.
  const pause = (h: ReturnType<typeof harness>, at: number) => h.intents.releaseAll(at, KEPT_THROUGH_MENUS);
  const resume = (h: ReturnType<typeof harness>, at: number) => {
    h.intents.releaseAll(at, KEPT_THROUGH_MENUS);
    h.intents.drain(at);
  };

  it('does not dash on the first step after Resume for a dash tapped in the pause menu', () => {
    const h = harness();
    h.key('keydown', 'KeyX', { timeStamp: 1 });
    expect(h.intents.sampleFrame(2)).toMatchObject({ dashHeld: true, dashPressed: true });
    expect(h.intents.sampleFrame(3)).toMatchObject({ dashHeld: true, dashPressed: false });
    pause(h, 4);
    h.key('keyup', 'KeyX', { timeStamp: 5 });
    h.key('keydown', 'KeyX', { timeStamp: 6 });
    h.key('keyup', 'KeyX', { timeStamp: 7 });
    resume(h, 8);
    const frames = [h.intents.sampleFrame(9), h.intents.sampleFrame(10)];
    expect(frames).toEqual([IDLE_FRAME, IDLE_FRAME]);
  });

  it('does not show a jump held after Resume for a key the menu let through that went down while paused', () => {
    const h = harness();
    h.rebind(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyK'));
    expect(h.intents.sampleFrame(1)).toEqual(IDLE_FRAME);
    pause(h, 2);
    h.key('keydown', 'KeyK', { timeStamp: 3 });
    resume(h, 4);
    expect(h.intents.sampleFrame(5)).toEqual(IDLE_FRAME);
    h.key('keydown', 'KeyK', { timeStamp: 6 });
    expect(h.intents.sampleFrame(7)).toMatchObject({ jumpHeld: true, jumpPressed: true });
  });

  /** What main.ts does when New Climb or Continue starts a run. */
  const startRun = (h: ReturnType<typeof harness>, at: number) => {
    h.intents.releaseAll(at, KEPT_INTO_A_NEW_RUN);
    h.intents.drain(at);
  };

  it('starts a new run with jump up while a jump key from the last run is still down, and keeps a direction', () => {
    const h = harness();
    h.key('keydown', 'Space', { timeStamp: 1 });
    h.key('keydown', 'KeyD', { timeStamp: 1 });
    expect(h.intents.sampleFrame(2)).toMatchObject({ jumpHeld: true, jumpPressed: true });
    expect(h.intents.sampleFrame(3)).toMatchObject({ jumpHeld: true, jumpPressed: false });
    pause(h, 4);
    startRun(h, 5);
    expect(h.intents.sampleFrame(6)).toEqual({ ...IDLE_FRAME, move: 1 });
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
