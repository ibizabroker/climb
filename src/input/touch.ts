import './touch.css';
import type { Button, Intents } from './intents';
import { layoutTouchButtons, type SafeInsets } from './touch-layout';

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

const BUTTONS: readonly { button: Button; label: string }[] = [
  { button: 'left', label: 'Left' },
  { button: 'right', label: 'Right' },
  { button: 'jump', label: 'Jump' },
];

export function createTouchControls(
  root: HTMLElement,
  intents: Intents,
  settings: TouchSettings = DEFAULT_TOUCH_SETTINGS,
  onPress?: (at: number) => void,
): TouchControls {
  const coarse = window.matchMedia('(pointer: coarse)');
  const container = document.createElement('div');
  container.className = 'touch-controls';
  const elements = new Map<Button, HTMLElement>();
  for (const { button, label } of BUTTONS) {
    const el = document.createElement('div');
    el.className = `touch-button touch-${button}`;
    el.dataset.button = button;
    el.setAttribute('aria-label', label);
    elements.set(button, el);
    container.append(el);
  }
  const insetProbe = document.createElement('div');
  insetProbe.className = 'touch-inset-probe';
  container.append(insetProbe);
  root.append(container);
  let currentScale = settings.scale;

  const buttonUnderPointer = new Map<number, Button | null>();
  const writerId = (pointerId: number) => `touch:${pointerId}`;

  function buttonAt(x: number, y: number): Button | null {
    for (const [button, el] of elements) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return button;
    }
    return null;
  }

  function safeInsets(): SafeInsets {
    const style = getComputedStyle(insetProbe);
    const px = (value: string) => Number.parseFloat(value) || 0;
    return { left: px(style.paddingLeft), right: px(style.paddingRight), bottom: px(style.paddingBottom) };
  }

  function applyLayout(): void {
    const layout = layoutTouchButtons({
      width: window.innerWidth,
      height: window.innerHeight,
      insets: safeInsets(),
      scale: currentScale,
    });
    const place = (button: Button, x: number, size: number) => {
      const style = elements.get(button)?.style;
      if (!style) return;
      style.left = `${x}px`;
      style.bottom = `${layout.bottom}px`;
      style.width = style.height = `${size}px`;
    };
    place('left', layout.leftX, layout.unit);
    place('right', layout.rightX, layout.unit);
    place('jump', layout.jumpX, layout.jumpSize);
    container.style.height = `${layout.zoneHeight}px`;
    document.documentElement.style.setProperty('--touch-zone-height', container.hidden ? '0px' : `${layout.zoneHeight}px`);
  }

  function moveTo(pointerId: number, next: Button | null, at: number): void {
    const current = buttonUnderPointer.get(pointerId) ?? null;
    if (current === next) return;
    if (current) {
      intents.release(current, writerId(pointerId), at);
      elements.get(current)?.classList.remove('active');
    }
    buttonUnderPointer.set(pointerId, next);
    if (next) {
      intents.hold(next, writerId(pointerId), at);
      elements.get(next)?.classList.add('active');
      onPress?.(at);
    }
  }

  function onDown(event: PointerEvent): void {
    event.preventDefault();
    container.setPointerCapture(event.pointerId);
    buttonUnderPointer.set(event.pointerId, null);
    moveTo(event.pointerId, buttonAt(event.clientX, event.clientY), event.timeStamp);
  }

  function onLostCapture(event: PointerEvent): void {
    if (event.target === container) onEnd(event);
  }

  function onMove(event: PointerEvent): void {
    if (!buttonUnderPointer.has(event.pointerId)) return;
    moveTo(event.pointerId, buttonAt(event.clientX, event.clientY), event.timeStamp);
  }

  function onEnd(event: PointerEvent): void {
    moveTo(event.pointerId, null, event.timeStamp);
    buttonUnderPointer.delete(event.pointerId);
  }

  function releaseEverything(at: number): void {
    for (const pointerId of [...buttonUnderPointer.keys()]) moveTo(pointerId, null, at);
    buttonUnderPointer.clear();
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
