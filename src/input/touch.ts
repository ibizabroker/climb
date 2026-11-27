import './touch.css';
import type { Intents } from './intents';
import { baseCentreX, clampKnobOffset, stickDirection, type StickDirection } from './stick';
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
  destroy: () => void;
}

type Grip =
  | { readonly kind: 'none' }
  | { readonly kind: 'jump' }
  | { readonly kind: 'stick'; readonly originX: number; readonly baseX: number; readonly direction: StickDirection };

const NO_GRIP: Grip = { kind: 'none' };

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
  const jumpButton = document.createElement('div');
  jumpButton.className = 'touch-button touch-jump';
  jumpButton.dataset.button = 'jump';
  jumpButton.setAttribute('aria-label', 'Jump');
  const insetProbe = document.createElement('div');
  insetProbe.className = 'touch-inset-probe';
  container.append(stickRegion, jumpButton, insetProbe);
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
    Object.assign(jumpButton.style, {
      left: `${layout.jumpX}px`,
      bottom: `${layout.bottom}px`,
      width: `${layout.jumpSize}px`,
      height: `${layout.jumpSize}px`,
    });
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

  function startStick(pointerId: number, x: number, at: number): void {
    const region = stickRegion.getBoundingClientRect();
    const baseX = baseCentreX(x, region.left, region.right, stickRadius);
    const grip = { kind: 'stick', originX: x, baseX, direction: null } as const;
    stickRegion.classList.add('active');
    showKnob(grip, x);
    grips.set(pointerId, grip);
  }

  function dragStick(pointerId: number, grip: Extract<Grip, { kind: 'stick' }>, x: number, at: number): void {
    showKnob(grip, x);
    grips.set(pointerId, setStickDirection(pointerId, grip, stickDirection(x - grip.originX, stickRadius), at));
  }

  function pressJump(pointerId: number, at: number): void {
    grips.set(pointerId, { kind: 'jump' });
    intents.hold('jump', writerId(pointerId), at);
    jumpButton.classList.add('active');
    onPress?.(at);
  }

  function release(pointerId: number, at: number): void {
    const grip = grips.get(pointerId) ?? NO_GRIP;
    if (grip.kind === 'jump') {
      intents.release('jump', writerId(pointerId), at);
      jumpButton.classList.remove('active');
    } else if (grip.kind === 'stick') {
      setStickDirection(pointerId, grip, null, at);
      stickRegion.classList.remove('active');
    }
    grips.set(pointerId, NO_GRIP);
  }

  function follow(pointerId: number, x: number, y: number, at: number): void {
    const grip = grips.get(pointerId) ?? NO_GRIP;
    if (grip.kind === 'stick') return dragStick(pointerId, grip, x, at);
    const overJump = within(jumpButton.getBoundingClientRect(), x, y);
    if (grip.kind === 'jump') {
      if (!overJump) release(pointerId, at);
      return;
    }
    if (overJump) pressJump(pointerId, at);
    else if (!stickRegion.classList.contains('active') && within(stickRegion.getBoundingClientRect(), x, y)) {
      startStick(pointerId, x, at);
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

  return {
    setSettings,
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
