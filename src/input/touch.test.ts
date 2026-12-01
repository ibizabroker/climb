// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIntents, type Intents } from './intents';
import { createTouchControls, type TouchControls } from './touch';

const STICK = { left: 0, top: 700, right: 210, bottom: 800 };
const JUMP = { left: 280, top: 680, right: 400, bottom: 800 };
const LAND = { clientX: 100, clientY: 750 };
const at = (clientX: number) => ({ clientX, clientY: 750 });
const jumpCentre = { clientX: 340, clientY: 740 };
const DASH = { left: 220, top: 700, right: 270, bottom: 780 };
const dashCentre = { clientX: 245, clientY: 740 };

const rectOf = (r: typeof STICK) => ({ ...r, width: 0, height: 0, x: 0, y: 0 }) as DOMRect;

function mockMatchMedia(coarse: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query === '(pointer: coarse)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function mockRects(from: HTMLElement): void {
  (from.querySelector('[data-stick]') as HTMLElement).getBoundingClientRect = () => rectOf(STICK);
  (from.querySelector('[data-button="jump"]') as HTMLElement).getBoundingClientRect = () => rectOf(JUMP);
  (from.querySelector('[data-button="dash"]') as HTMLElement).getBoundingClientRect = () => rectOf(DASH);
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
    mockRects(root);
  });

  afterEach(() => {
    controls.destroy();
    root.remove();
    vi.unstubAllGlobals();
  });

  it('reports move 1 and jumpHeld with a stick thumb and a jump thumb at once', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    send('pointerdown', 2, jumpCentre);
    expect(sample()).toMatchObject({ move: 1, jumpHeld: true });
    expect(sample()).toMatchObject({ move: 1, jumpHeld: true, jumpPressed: false });
  });

  it('holds nothing while the knob stays in the deadzone', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(106));
    expect(sample().move).toBe(0);
  });

  it('holds nothing for a small drag either way while the knob follows the thumb', () => {
    const knob = root.querySelector('.touch-stick-knob') as HTMLElement;
    const radius = Number.parseFloat((root.querySelector('.touch-stick-base') as HTMLElement).style.width) / 2;
    const knobLeft = () => Number.parseFloat(knob.style.left);
    send('pointerdown', 1, LAND);
    const centred = knobLeft();
    for (const sign of [1, -1]) {
      send('pointermove', 1, at(LAND.clientX + sign * 0.2 * radius));
      expect(sample().move).toBe(0);
      expect(knobLeft() - centred).toBeCloseTo(sign * 0.2 * radius);
    }
    send('pointermove', 1, at(LAND.clientX + 0.7 * radius));
    expect(sample().move).toBe(1);
  });

  it('keeps a held direction through a small drift back and does not flip on a wobble across the centre', () => {
    const radius = Number.parseFloat((root.querySelector('.touch-stick-base') as HTMLElement).style.width) / 2;
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(LAND.clientX + 0.7 * radius));
    expect(sample().move).toBe(1);
    send('pointermove', 1, at(LAND.clientX + 0.4 * radius));
    expect(sample().move).toBe(1);
    send('pointermove', 1, at(LAND.clientX - 0.2 * radius));
    expect(sample().move).toBe(0);
    send('pointermove', 1, at(LAND.clientX + 0.2 * radius));
    expect(sample().move).toBe(0);
  });

  it('lets a thumb that landed near the left screen edge still push left', () => {
    send('pointerdown', 1, at(18));
    send('pointermove', 1, at(0));
    expect(sample().move).toBe(-1);
  });

  it('drops a held stick direction when the intents are released, then steers again from a push', () => {
    const radius = Number.parseFloat((root.querySelector('.touch-stick-base') as HTMLElement).style.width) / 2;
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(LAND.clientX + 0.7 * radius));
    expect(sample().move).toBe(1);
    const now = performance.now() + 2000;
    intents.releaseAll(now);
    controls.releaseDirections(now);
    expect(intents.sampleFrame(now + 1)).toMatchObject({ move: 0 });
    send('pointermove', 1, at(LAND.clientX + 0.4 * radius));
    expect(sample().move).toBe(0);
    send('pointermove', 1, at(LAND.clientX + 0.7 * radius));
    expect(sample().move).toBe(1);
  });

  it('ignores a second thumb in the stick region while the first holds it, then lets it steer after the first lifts', () => {
    const base = root.querySelector('.touch-stick-base') as HTMLElement;
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    const baseLeft = base.style.left;
    send('pointerdown', 2, at(40));
    send('pointermove', 2, at(10));
    expect(sample().move).toBe(1);
    expect(base.style.left).toBe(baseLeft);
    send('pointerup', 1);
    expect(sample().move).toBe(0);
    send('pointermove', 2, at(60));
    expect(sample().move).toBe(0);
    send('pointermove', 2, at(120));
    expect(sample().move).toBe(1);
    send('pointermove', 2, at(10));
    expect(sample().move).toBe(-1);
  });

  it('runs right when dragged right and left when dragged left', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    expect(sample().move).toBe(1);
    send('pointerup', 1);
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(50));
    expect(sample().move).toBe(-1);
  });

  it('measures the drag from where the thumb landed', () => {
    send('pointerdown', 1, at(30));
    expect(sample().move).toBe(0);
    send('pointermove', 1, at(70));
    expect(sample().move).toBe(1);
  });

  it('flips from right to left across the centre without lifting', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    expect(sample().move).toBe(1);
    send('pointermove', 1, at(100));
    expect(sample().move).toBe(0);
    send('pointermove', 1, at(50));
    expect(sample().move).toBe(-1);
  });

  it('keeps Right held when the other thumb releases Jump', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    send('pointerdown', 2, jumpCentre);
    send('pointerup', 2);
    sample();
    expect(sample()).toMatchObject({ move: 1, jumpHeld: false });
  });

  it('keeps the stick held when its thumb drags past the region and onto Jump', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    send('pointermove', 1, jumpCentre);
    expect(sample()).toMatchObject({ move: 1, jumpHeld: false });
  });

  it('clears only the control of the pointer that was cancelled', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    send('pointerdown', 2, jumpCentre);
    send('pointercancel', 2);
    sample();
    expect(sample()).toMatchObject({ move: 1, jumpHeld: false });
    send('pointercancel', 1);
    expect(sample().move).toBe(0);
  });

  it('stops on lift', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    send('pointerup', 1);
    expect(sample().move).toBe(0);
  });

  it('ignores a press outside the stick region and Jump', () => {
    send('pointerdown', 1, { clientX: 250, clientY: 300 });
    send('pointermove', 1, at(150));
    expect(sample()).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('starts the stick when a thumb that landed above the region slides into it', () => {
    send('pointerdown', 1, { clientX: 100, clientY: 650 });
    send('pointermove', 1, at(100));
    send('pointermove', 1, at(150));
    expect(sample().move).toBe(1);
  });

  it('presses Jump when a thumb lands above it and slides down onto it', () => {
    send('pointerdown', 1, { clientX: 340, clientY: 660 });
    send('pointermove', 1, jumpCentre);
    expect(sample().jumpHeld).toBe(true);
  });

  it('releases the stick when its pointer capture is lost and the lift lands elsewhere', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    expect(sample().move).toBe(1);
    send('lostpointercapture', 1);
    document.body.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
    expect(sample().move).toBe(0);
  });

  it('keeps the stick held when capture moves from a child to the zone', () => {
    const region = root.querySelector('[data-stick]') as HTMLElement;
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    region.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1, bubbles: true }));
    expect(sample().move).toBe(1);
  });

  it('tells the press callback the event stamp of every new press', () => {
    const stamps: number[] = [];
    const other = document.createElement('div');
    document.body.append(other);
    const own = createTouchControls(other, intents, undefined, (stamp) => stamps.push(stamp));
    const zone = other.querySelector('.touch-controls') as HTMLElement;
    zone.setPointerCapture = () => {};
    mockRects(other);
    const fire = (type: string, where: { clientX: number; clientY: number }, timeStamp: number) => {
      const event = new PointerEvent(type, { ...where, pointerId: 5, bubbles: true, cancelable: true });
      Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      zone.dispatchEvent(event);
    };
    fire('pointerdown', LAND, 10);
    fire('pointermove', at(150), 20);
    fire('pointermove', at(160), 30);
    fire('pointermove', at(50), 40);
    expect(stamps).toEqual([20, 40]);
    own.destroy();
    other.remove();
  });

  it('releases everything on window blur', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(50));
    send('pointerdown', 2, jumpCentre);
    window.dispatchEvent(new Event('blur'));
    sample();
    expect(sample()).toMatchObject({ move: 0, jumpHeld: false });
  });

  it('releases everything when the page becomes hidden', () => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(50));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    expect(sample().move).toBe(0);
  });

  it.each([
    ['window blur', () => window.dispatchEvent(new Event('blur'))],
    [
      'the page becoming hidden',
      () => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      },
    ],
  ])('releases a held direction and Jump on %s, and the same fingers moving on do not hold them again', (_name, interrupt) => {
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(150));
    send('pointerdown', 2, jumpCentre);
    expect(sample()).toMatchObject({ move: 1, jumpHeld: true });
    interrupt();
    expect(sample()).toMatchObject({ move: 0, jumpHeld: false });
    expect(root.querySelector('[data-stick]')?.classList.contains('active')).toBe(false);
    send('pointermove', 1, at(160));
    send('pointermove', 2, jumpCentre);
    send('pointermove', 1, jumpCentre);
    expect(sample()).toMatchObject({ move: 0, jumpHeld: false });
    send('pointerdown', 1, LAND);
    send('pointermove', 1, at(160));
    expect(sample().move).toBe(1);
  });

  it('applies size settings to the control geometry and opacity as a CSS variable', () => {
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

  it('hides Dash and ignores a press on it before the unlock, then writes dash intents after', () => {
    const dash = root.querySelector('[data-button="dash"]') as HTMLElement;
    expect(dash.hidden).toBe(true);
    send('pointerdown', 1, dashCentre);
    expect(sample()).toMatchObject({ dashHeld: false, dashPressed: false });
    send('pointerup', 1, dashCentre);

    controls.showDash(true);
    expect(dash.hidden).toBe(false);
    send('pointerdown', 2, LAND);
    send('pointermove', 2, at(180));
    send('pointerdown', 3, dashCentre);
    expect(sample()).toMatchObject({ move: 1, dashHeld: true, dashPressed: true, jumpHeld: false });
    send('pointerup', 3, dashCentre);
    expect(sample()).toMatchObject({ move: 1, dashHeld: false });
  });

  it('releases a held Dash when the run loses the dash', () => {
    controls.showDash(true);
    send('pointerdown', 1, dashCentre);
    expect(sample()).toMatchObject({ dashHeld: true });
    controls.showDash(false);
    expect(sample()).toMatchObject({ dashHeld: false });
  });

  it('drops the dash glint when its ring has played, so showing the button again does not replay it', () => {
    controls.showDash(true);
    controls.glintDash();
    const dash = root.querySelector('[data-button="dash"]') as HTMLElement;
    expect(dash.classList.contains('glint')).toBe(true);
    const done = new Event('animationend');
    Object.assign(done, { animationName: 'touch-dash-glint' });
    dash.dispatchEvent(done);
    expect(dash.classList.contains('glint')).toBe(false);
  });
});
