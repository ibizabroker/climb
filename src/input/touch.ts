import './touch.css';
import type { Intents } from './intents';
import { baseCentreX, clampKnobOffset, stickDirection, stickOriginX, type StickDirection } from './stick';
import { layoutTouchControls, type SafeInsets } from './touch-layout';

export interface TouchSettings {
  scale: number;
  opacity: number;
}

export const TOUCH_SCALE_RANGE = { min: 0.7, max: 1.5 } as const;
export const TOUCH_OPACITY_RANGE = { min: 0.2, max: 1 } as const;
export const DEFAULT_TOUCH_SETTINGS: TouchSettings = { scale: 1, opacity: 0.6 };

export interface TouchControls {
  setSettings: (settings: TouchSettings) => void;
  /** Shows Dash once the dash is unlocked, fading in with one pulse, and hides it again when the run loses it. */
  showDash: (shown: boolean) => void;
  /** Turns Dash the sick red while Umbo is sick. */
  setSick: (sick: boolean) => void;
  /** One brief ring of light on Dash, as its charge comes back. */
  glintDash: () => void;
  /** Forgets any held stick direction, for when something else has already released every intent. */
  releaseDirections: (at: number) => void;
  destroy: () => void;
}

type ButtonId = 'jump' | 'dash';

type Grip =
  | { readonly kind: 'none' }
  | { readonly kind: 'button'; readonly button: ButtonId }
  | { readonly kind: 'stick'; readonly originX: number; readonly baseX: number; readonly direction: StickDirection };

const NO_GRIP: Grip = { kind: 'none' };

/** Three streaks trailing a dot, drawn with no letters. */
const DASH_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h8M2 12h10M3 16h8" /><circle cx="17" cy="12" r="3.2" /></svg>';

export function createTouchControls(
  root: HTMLElement,
  intents: Intents,
  settings: TouchSettings = DEFAULT_TOUCH_SETTINGS,
  onPress?: (at: number) => void,
): TouchControls {
  const coarse = window.matchMedia('(pointer: coarse)');
  const container = document.createElement('div');
  container.className = 'touch-controls';
  const stickRegion = document.createElement('div');
  stickRegion.className = 'touch-stick-region';
  stickRegion.dataset.stick = 'region';
  stickRegion.setAttribute('aria-label', 'Move');
  const stickBase = document.createElement('div');
  stickBase.className = 'touch-stick-base';
  const stickKnob = document.createElement('div');
  stickKnob.className = 'touch-stick-knob';
  stickRegion.append(stickBase, stickKnob);
  const makeButton = (button: ButtonId, label: string): HTMLElement => {
    const el = document.createElement('div');
    el.className = `touch-button touch-${button}`;
    el.dataset.button = button;
    el.setAttribute('aria-label', label);
    return el;
  };
  const buttons: Record<ButtonId, HTMLElement> = { jump: makeButton('jump', 'Jump'), dash: makeButton('dash', 'Dash') };
  const { jump: jumpButton, dash: dashButton } = buttons;
  dashButton.hidden = true;
  dashButton.innerHTML = DASH_ICON;
  dashButton.addEventListener('animationend', (event) => {
    if (event.animationName === 'touch-dash-glint') dashButton.classList.remove('glint');
  });
  const insetProbe = document.createElement('div');
  insetProbe.className = 'touch-inset-probe';
  container.append(stickRegion, dashButton, jumpButton, insetProbe);
  root.append(container);
  let currentScale = settings.scale;
  let stickRadius = 0;

  const grips = new Map<number, Grip>();
  const writerId = (pointerId: number) => `touch:${pointerId}`;

  const within = (r: DOMRect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

  function safeInsets(): SafeInsets {
    const style = getComputedStyle(insetProbe);
    const px = (value: string) => Number.parseFloat(value) || 0;
    return { left: px(style.paddingLeft), right: px(style.paddingRight), bottom: px(style.paddingBottom) };
  }

  function applyLayout(): void {
    const layout = layoutTouchControls({
      width: window.innerWidth,
      height: window.innerHeight,
      insets: safeInsets(),
      scale: currentScale,
      dash: !dashButton.hidden,
    });
    stickRadius = layout.stickRadius;
    Object.assign(stickRegion.style, {
      left: `${layout.stickX}px`,
      bottom: `${layout.bottom}px`,
      width: `${layout.stickWidth}px`,
      height: `${layout.stickHeight}px`,
    });
    const centred = (el: HTMLElement, size: number) =>
      Object.assign(el.style, {
        width: `${size}px`,
        height: `${size}px`,
        top: `${(layout.stickHeight - size) / 2 - 2}px`,
      });
    centred(stickBase, 2 * layout.stickRadius);
    centred(stickKnob, layout.knobSize);
    const place = (el: HTMLElement, x: number, bottom: number, size: number) =>
      Object.assign(el.style, { left: `${x}px`, bottom: `${bottom}px`, width: `${size}px`, height: `${size}px` });
    place(jumpButton, layout.jumpX, layout.bottom, layout.jumpSize);
    place(dashButton, layout.dashX, layout.dashBottom, layout.dashSize);
    container.style.height = `${layout.zoneHeight}px`;
    document.documentElement.style.setProperty('--touch-zone-height', container.hidden ? '0px' : `${layout.zoneHeight}px`);
  }

  function setStickDirection(pointerId: number, grip: Extract<Grip, { kind: 'stick' }>, next: StickDirection, at: number): Grip {
    if (grip.direction === next) return grip;
    if (grip.direction) intents.release(grip.direction, writerId(pointerId), at);
    if (next) {
      intents.hold(next, writerId(pointerId), at);
      onPress?.(at);
    }
    return { ...grip, direction: next };
  }

  function showKnob(grip: Extract<Grip, { kind: 'stick' }>, x: number): void {
    const region = stickRegion.getBoundingClientRect();
    const knobSize = stickKnob.offsetWidth || Number.parseFloat(stickKnob.style.width) || 0;
    const baseLeft = grip.baseX - region.left - stickRadius - 2;
    stickBase.style.left = `${baseLeft}px`;
    stickKnob.style.left = `${grip.baseX - region.left - knobSize / 2 - 2 + clampKnobOffset(x - grip.originX, stickRadius)}px`;
  }

  function startStick(pointerId: number, x: number): void {
    const region = stickRegion.getBoundingClientRect();
    const baseX = baseCentreX(x, region.left, region.right, stickRadius);
    const grip = { kind: 'stick', originX: stickOriginX(x, stickRadius), baseX, direction: null } as const;
    stickRegion.classList.add('active');
    showKnob(grip, x);
    grips.set(pointerId, grip);
  }

  function dragStick(pointerId: number, grip: Extract<Grip, { kind: 'stick' }>, x: number, at: number): void {
    showKnob(grip, x);
    grips.set(pointerId, setStickDirection(pointerId, grip, stickDirection(x - grip.originX, stickRadius, grip.direction), at));
  }

  function pressButton(pointerId: number, button: ButtonId, at: number): void {
    grips.set(pointerId, { kind: 'button', button });
    intents.hold(button, writerId(pointerId), at);
    buttons[button].classList.add('active');
    onPress?.(at);
  }

  /** The shown button under the point. Jump wins, though the two never overlap. */
  function buttonAt(x: number, y: number): ButtonId | null {
    if (within(jumpButton.getBoundingClientRect(), x, y)) return 'jump';
    if (!dashButton.hidden && within(dashButton.getBoundingClientRect(), x, y)) return 'dash';
    return null;
  }

  function release(pointerId: number, at: number): void {
    const grip = grips.get(pointerId) ?? NO_GRIP;
    if (grip.kind === 'button') {
      intents.release(grip.button, writerId(pointerId), at);
      buttons[grip.button].classList.remove('active');
    } else if (grip.kind === 'stick') {
      setStickDirection(pointerId, grip, null, at);
      stickRegion.classList.remove('active');
    }
    grips.set(pointerId, NO_GRIP);
  }

  function follow(pointerId: number, x: number, y: number, at: number): void {
    const grip = grips.get(pointerId) ?? NO_GRIP;
    if (grip.kind === 'stick') return dragStick(pointerId, grip, x, at);
    const over = buttonAt(x, y);
    if (grip.kind === 'button') {
      if (over !== grip.button) release(pointerId, at);
      return;
    }
    if (over) pressButton(pointerId, over, at);
    else if (!stickRegion.classList.contains('active') && within(stickRegion.getBoundingClientRect(), x, y)) {
      startStick(pointerId, x);
    }
  }

  function onDown(event: PointerEvent): void {
    event.preventDefault();
    container.setPointerCapture(event.pointerId);
    grips.set(event.pointerId, NO_GRIP);
    follow(event.pointerId, event.clientX, event.clientY, event.timeStamp);
  }

  function onLostCapture(event: PointerEvent): void {
    if (event.target === container) onEnd(event);
  }

  function onMove(event: PointerEvent): void {
    if (!grips.has(event.pointerId)) return;
    follow(event.pointerId, event.clientX, event.clientY, event.timeStamp);
  }

  function onEnd(event: PointerEvent): void {
    release(event.pointerId, event.timeStamp);
    grips.delete(event.pointerId);
  }

  function releaseEverything(at: number): void {
    for (const pointerId of [...grips.keys()]) release(pointerId, at);
    grips.clear();
    intents.releaseAll(at);
  }

  function releaseDirections(at: number): void {
    for (const [pointerId, grip] of grips) if (grip.kind === 'stick') grips.set(pointerId, setStickDirection(pointerId, grip, null, at));
  }

  function onBlur(event: Event): void {
    releaseEverything(event.timeStamp);
  }

  function onVisibility(event: Event): void {
    if (document.visibilityState === 'hidden') releaseEverything(event.timeStamp);
  }

  function applyVisibility(): void {
    container.hidden = !coarse.matches;
    if (container.hidden) releaseEverything(performance.now());
    applyLayout();
  }

  function setSettings(next: TouchSettings): void {
    currentScale = next.scale;
    container.style.setProperty('--touch-opacity', String(next.opacity));
    applyLayout();
  }

  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onEnd);
  container.addEventListener('pointercancel', onEnd);
  container.addEventListener('lostpointercapture', onLostCapture);
  container.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', applyLayout);
  document.addEventListener('visibilitychange', onVisibility);
  coarse.addEventListener('change', applyVisibility);

  setSettings(settings);
  applyVisibility();

  function showDash(shown: boolean): void {
    if (dashButton.hidden === !shown) return;
    dashButton.hidden = !shown;
    applyLayout();
    if (!shown) {
      for (const [pointerId, grip] of grips) if (grip.kind === 'button' && grip.button === 'dash') release(pointerId, performance.now());
    }
  }

  function glintDash(): void {
    if (dashButton.hidden) return;
    dashButton.classList.remove('glint');
    void dashButton.offsetWidth;
    dashButton.classList.add('glint');
  }

  return {
    setSettings,
    showDash,
    setSick: (sick) => dashButton.classList.toggle('sick', sick),
    glintDash,
    releaseDirections,
    destroy() {
      releaseEverything(performance.now());
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', applyLayout);
      document.documentElement.style.removeProperty('--touch-zone-height');
      document.removeEventListener('visibilitychange', onVisibility);
      coarse.removeEventListener('change', applyVisibility);
      container.remove();
    },
  };
}
