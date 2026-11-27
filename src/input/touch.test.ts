// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIntents, type Intents } from './intents';
import { createTouchControls, type TouchControls } from './touch';

const RECTS = {
  left: { left: 0, top: 700, right: 100, bottom: 800 },
  right: { left: 110, top: 700, right: 210, bottom: 800 },
  jump: { left: 280, top: 680, right: 400, bottom: 800 },
} as const;

function centre(button: keyof typeof RECTS): { clientX: number; clientY: number } {
  const r = RECTS[button];
  return { clientX: (r.left + r.right) / 2, clientY: (r.top + r.bottom) / 2 };
}

function mockMatchMedia(coarse: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query === '(pointer: coarse)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('createTouchControls', () => {
  let root: HTMLElement;
  let intents: Intents;
  let controls: TouchControls;
  let surface: HTMLElement;
  const sample = () => intents.sampleFrame(performance.now() + 1000);

  function send(
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
    pointerId: number,
    at = { clientX: 0, clientY: 0 },
  ): void {
    surface.dispatchEvent(new PointerEvent(type, { ...at, pointerId, bubbles: true, cancelable: true }));
  }

  beforeEach(() => {
    mockMatchMedia(true);
    root = document.createElement('div');
    document.body.append(root);
    intents = createIntents();
    controls = createTouchControls(root, intents);
    surface = root.querySelector('.touch-controls') as HTMLElement;
    surface.setPointerCapture = () => {};
    for (const [button, rect] of Object.entries(RECTS)) {
      const el = root.querySelector(`[data-button="${button}"]`) as HTMLElement;
      el.getBoundingClientRect = () => ({ ...rect, width: 0, height: 0, x: 0, y: 0 }) as DOMRect;
    }
  });

  afterEach(() => {
    controls.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });

  it('reports move 1 and jumpHeld with two simultaneous pointers', () => {
    send('pointerdown', 1, centre('right'));
    send('pointerdown', 2, centre('jump'));
    expect(sample()).toMatchObject({ move: 1, jumpHeld: true });
    expect(sample()).toMatchObject({ move: 1, jumpHeld: true, jumpPressed: false });
  });

  it('keeps Right held when the other thumb releases Jump', () => {
    send('pointerdown', 1, centre('right'));
    send('pointerdown', 2, centre('jump'));
    send('pointerup', 2);
    sample();
    expect(sample()).toMatchObject({ move: 1, jumpHeld: false });
  });

  it('flips move from -1 to 1 when a thumb slides from Left to Right', () => {
    send('pointerdown', 1, centre('left'));
    expect(sample().move).toBe(-1);
    send('pointermove', 1, centre('right'));
    expect(sample().move).toBe(1);
    send('pointermove', 1, { clientX: 150, clientY: 300 });
    expect(sample().move).toBe(0);
  });

  it('keeps tracking a thumb that crosses the gap between buttons', () => {
    send('pointerdown', 1, centre('left'));
    send('pointermove', 1, { clientX: 105, clientY: 750 });
    expect(sample().move).toBe(0);
    send('pointermove', 1, centre('right'));
    expect(sample().move).toBe(1);
  });

  it('clears only the button of the pointer that was cancelled', () => {
    send('pointerdown', 1, centre('right'));
    send('pointerdown', 2, centre('jump'));
    send('pointercancel', 2);
    sample();
    expect(sample()).toMatchObject({ move: 1, jumpHeld: false });
    send('pointercancel', 1);
    expect(sample().move).toBe(0);
  });

  it('ignores a press outside every button', () => {
    send('pointerdown', 1, { clientX: 150, clientY: 300 });
    expect(sample()).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('presses a button when a thumb that landed beside it slides onto it', () => {
    send('pointerdown', 1, { clientX: 105, clientY: 750 });
    expect(sample().move).toBe(0);
    send('pointermove', 1, centre('right'));
    expect(sample().move).toBe(1);
  });

  it('presses Jump when a thumb lands above the buttons and slides down onto it', () => {
    send('pointerdown', 1, { clientX: 340, clientY: 660 });
    send('pointermove', 1, centre('jump'));
    expect(sample().jumpHeld).toBe(true);
  });

  it('releases a button when its pointer capture is lost and the lift lands elsewhere', () => {
    send('pointerdown', 1, centre('right'));
    expect(sample().move).toBe(1);
    send('lostpointercapture', 1);
    document.body.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
    expect(sample().move).toBe(0);
  });

  it('keeps a button held when capture moves from the button to the zone', () => {
    const button = root.querySelector('[data-button="right"]') as HTMLElement;
    send('pointerdown', 1, centre('right'));
    button.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1, bubbles: true }));
    expect(sample().move).toBe(1);
  });

  it('tells the press callback the event stamp of every new press', () => {
    const stamps: number[] = [];
    const other = document.createElement('div');
    document.body.append(other);
    const own = createTouchControls(other, intents, undefined, (at) => stamps.push(at));
    const zone = other.querySelector('.touch-controls') as HTMLElement;
    zone.setPointerCapture = () => {};
    for (const [button, rect] of Object.entries(RECTS)) {
      (other.querySelector(`[data-button="${button}"]`) as HTMLElement).getBoundingClientRect = () =>
        ({ ...rect, width: 0, height: 0, x: 0, y: 0 }) as DOMRect;
    }
    const fire = (type: string, at: { clientX: number; clientY: number }, timeStamp: number) => {
      const event = new PointerEvent(type, { ...at, pointerId: 5, bubbles: true, cancelable: true });
      Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      zone.dispatchEvent(event);
    };
    fire('pointerdown', { clientX: 105, clientY: 750 }, 10);
    fire('pointermove', centre('right'), 20);
    fire('pointermove', centre('right'), 30);
    fire('pointermove', centre('jump'), 40);
    expect(stamps).toEqual([20, 40]);
    own.destroy();
    other.remove();
  });

  it('releases everything on window blur', () => {
    send('pointerdown', 1, centre('left'));
    send('pointerdown', 2, centre('jump'));
    window.dispatchEvent(new Event('blur'));
    sample();
    expect(sample()).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('releases everything when the page becomes hidden', () => {
    send('pointerdown', 1, centre('left'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    expect(sample().move).toBe(0);
  });

  it('applies size settings to the button geometry and opacity as a CSS variable', () => {
    const jump = root.querySelector('[data-button="jump"]') as HTMLElement;
    const small = Number.parseFloat(jump.style.width);
    controls.setSettings({ scale: 1.5, opacity: 0.2 });
    expect(Number.parseFloat(jump.style.width)).toBeGreaterThan(small);
    expect(surface.style.getPropertyValue('--touch-opacity')).toBe('0.2');
  });

  it('is hidden when the primary pointer is not coarse', () => {
    expect(surface.hidden).toBe(false);
    mockMatchMedia(false);
    const other = document.createElement('div');
    const fine = createTouchControls(other, intents);
    expect(other.querySelector<HTMLElement>('.touch-controls')?.hidden).toBe(true);
    fine.destroy();
  });
});
