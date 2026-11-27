import './touch.css';
import type { Button, Intents } from './intents';

export interface TouchSettings {
  /** Multiplier on the base button size. */
  size: number;
  /** Button opacity, 0 to 1. */
  opacity: number;
}

export const TOUCH_SIZE_RANGE = { min: 0.7, max: 1.5 } as const;
export const TOUCH_OPACITY_RANGE = { min: 0.2, max: 1 } as const;
export const DEFAULT_TOUCH_SETTINGS: TouchSettings = { size: 1, opacity: 0.6 };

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
  /** Called when a thumb lands on a button. */
  onPress?: () => void,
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
  root.append(container);

  /** Every pointer that started on a button, and the button it is over now, if any. */
  const pressed = new Map<number, Button | null>();
  const writerId = (pointerId: number) => `touch:${pointerId}`;

  function buttonAt(x: number, y: number): Button | null {
    for (const [button, el] of elements) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return button;
    }
    return null;
  }

  function setPressed(pointerId: number, next: Button | null): void {
    const current = pressed.get(pointerId) ?? null;
    if (current === next) return;
    if (current) {
      intents.release(current, writerId(pointerId));
      elements.get(current)?.classList.remove('active');
    }
    pressed.set(pointerId, next);
    if (next) {
      intents.hold(next, writerId(pointerId));
      elements.get(next)?.classList.add('active');
    }
  }

  function onDown(event: PointerEvent): void {
    const target = buttonAt(event.clientX, event.clientY);
    if (!target) return;
    event.preventDefault();
    container.setPointerCapture(event.pointerId);
    setPressed(event.pointerId, target);
    onPress?.();
  }

  function onMove(event: PointerEvent): void {
    if (!pressed.has(event.pointerId)) return;
    setPressed(event.pointerId, buttonAt(event.clientX, event.clientY));
  }

  function onEnd(event: PointerEvent): void {
    setPressed(event.pointerId, null);
    pressed.delete(event.pointerId);
  }

  function releaseEverything(): void {
    for (const pointerId of [...pressed.keys()]) setPressed(pointerId, null);
    pressed.clear();
    intents.releaseAll();
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') releaseEverything();
  }

  function applyVisibility(): void {
    container.hidden = !coarse.matches;
    if (container.hidden) releaseEverything();
  }

  function setSettings(next: TouchSettings): void {
    container.style.setProperty('--touch-scale', String(next.size));
    container.style.setProperty('--touch-opacity', String(next.opacity));
  }

  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onEnd);
  container.addEventListener('pointercancel', onEnd);
  container.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('blur', releaseEverything);
  document.addEventListener('visibilitychange', onVisibility);
  coarse.addEventListener('change', applyVisibility);

  setSettings(settings);
  applyVisibility();

  return {
    setSettings,
    destroy() {
      releaseEverything();
      window.removeEventListener('blur', releaseEverything);
      document.removeEventListener('visibilitychange', onVisibility);
      coarse.removeEventListener('change', applyVisibility);
      container.remove();
    },
  };
}
