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

  function send(
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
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
    expect(intents.sampleFrame()).toMatchObject({ move: 1, jumpHeld: true });
    expect(intents.sampleFrame()).toMatchObject({ move: 1, jumpHeld: true, jumpPressed: false });
  });

  it('keeps Right held when the other thumb releases Jump', () => {
    send('pointerdown', 1, centre('right'));
    send('pointerdown', 2, centre('jump'));
    send('pointerup', 2);
    intents.sampleFrame();
    expect(intents.sampleFrame()).toMatchObject({ move: 1, jumpHeld: false });
  });

  it('flips move from -1 to 1 when a thumb slides from Left to Right', () => {
    send('pointerdown', 1, centre('left'));
    expect(intents.sampleFrame().move).toBe(-1);
    send('pointermove', 1, centre('right'));
    expect(intents.sampleFrame().move).toBe(1);
    send('pointermove', 1, { clientX: 150, clientY: 300 });
    expect(intents.sampleFrame().move).toBe(0);
  });

  it('keeps tracking a thumb that crosses the gap between buttons', () => {
    send('pointerdown', 1, centre('left'));
    send('pointermove', 1, { clientX: 105, clientY: 750 });
    expect(intents.sampleFrame().move).toBe(0);
    send('pointermove', 1, centre('right'));
    expect(intents.sampleFrame().move).toBe(1);
  });

  it('clears only the button of the pointer that was cancelled', () => {
    send('pointerdown', 1, centre('right'));
    send('pointerdown', 2, centre('jump'));
    send('pointercancel', 2);
    intents.sampleFrame();
    expect(intents.sampleFrame()).toMatchObject({ move: 1, jumpHeld: false });
    send('pointercancel', 1);
    expect(intents.sampleFrame().move).toBe(0);
  });

  it('ignores a press outside every button', () => {
    send('pointerdown', 1, { clientX: 150, clientY: 300 });
    expect(intents.sampleFrame()).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('releases everything on window blur', () => {
    send('pointerdown', 1, centre('left'));
    send('pointerdown', 2, centre('jump'));
    window.dispatchEvent(new Event('blur'));
    intents.sampleFrame();
    expect(intents.sampleFrame()).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('releases everything when the page becomes hidden', () => {
    send('pointerdown', 1, centre('left'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    expect(intents.sampleFrame().move).toBe(0);
  });

  it('applies size and opacity settings as CSS variables', () => {
    controls.setSettings({ size: 1.5, opacity: 0.2 });
    expect(surface.style.getPropertyValue('--touch-scale')).toBe('1.5');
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
