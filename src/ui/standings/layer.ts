import './standings.css';
import type { MenuCue } from '../../audio/cues';

const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Meta', 'Alt', 'Control', 'Shift']);
const NAV: Readonly<Record<string, 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back'>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Space: 'confirm',
  KeyZ: 'confirm',
  Escape: 'back',
};
/** The keys that still act while a field has focus. Every other key types, W and S included. */
const LEAVE_FIELD: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown', 'Escape']);
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [data-focus]';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const typing = (target: EventTarget | null): boolean => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/**
 * The one overlay the standings screens draw into. It registers its listeners where `createStandingsScreens` runs,
 * ahead of the end card and the menu, so while it is open it hears every key and press first and keeps it from them.
 */
export interface Layer {
  readonly isOpen: () => boolean;
  /** Replaces the screen. `back` runs on Escape. `focus` takes focus, the first control by default. */
  readonly show: (screen: HTMLElement, back: () => void, focus?: HTMLElement | null) => void;
  readonly close: () => void;
  /** The screen's controls that can take focus, in reading order. */
  readonly controls: () => HTMLElement[];
}

export function createLayer(root: HTMLElement, sound: (cue: MenuCue) => void): Layer {
  const overlay = el('div');
  overlay.id = 'standings';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  root.append(overlay);
  let back: () => void = () => {};
  /** What had focus before the layer opened, so a menu under it gets its place back. */
  let before: Element | null = null;

  const controls = (): HTMLElement[] => [...overlay.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => !node.closest('[hidden]'));
  const mark = (): void => {
    for (const node of overlay.querySelectorAll('.focused')) node.classList.remove('focused');
    const at = document.activeElement;
    if (at instanceof HTMLElement && overlay.contains(at)) at.classList.add('focused');
  };
  const focusOn = (node: HTMLElement | undefined, heard = true): void => {
    if (!node) return;
    if (heard && node !== document.activeElement) sound('move');
    node.focus();
    mark();
  };

  /** Left and right walk the controls that share a line, such as the tabs. Up and down walk the whole screen. */
  function move(direction: 'up' | 'down' | 'left' | 'right'): void {
    const all = controls();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const here = all[at];
    if (direction === 'left' || direction === 'right') {
      const line = here?.closest<HTMLElement>('[data-line]');
      const mates = line ? all.filter((node) => line.contains(node)) : [];
      const next = mates[mates.indexOf(here as HTMLElement) + (direction === 'left' ? -1 : 1)];
      return focusOn(next);
    }
    focusOn(all[Math.min(all.length - 1, Math.max(0, at + (direction === 'up' ? -1 : 1)))]);
  }

  function onKey(event: KeyboardEvent): void {
    if (overlay.hidden) return;
    event.stopImmediatePropagation();
    if (MODIFIER_KEYS.has(event.key) || event.metaKey || event.ctrlKey || event.altKey) return;
    const nav = NAV[event.code];
    if (!nav || (typing(event.target) && !LEAVE_FIELD.has(event.code))) return;
    event.preventDefault();
    if (event.repeat && (nav === 'confirm' || nav === 'back')) return;
    if (nav === 'back') {
      sound('back');
      back();
    } else if (nav === 'confirm') {
      const at = document.activeElement;
      if (at instanceof HTMLElement && overlay.contains(at)) at.click();
    } else move(nav);
  }

  /** A focused button clicks when Space comes up, so the layer spends that release too. */
  function onKeyUp(event: KeyboardEvent): void {
    if (overlay.hidden) return;
    event.stopImmediatePropagation();
    if (!typing(event.target) && NAV[event.code] === 'confirm') event.preventDefault();
  }

  /** The end card closes on a press, and the menu may act on one. A tap still reaches the controls as a click. */
  function onPress(event: Event): void {
    if (!overlay.hidden) event.stopImmediatePropagation();
  }

  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(type, onPress, { capture: true });
  overlay.addEventListener('focusin', mark);
  overlay.addEventListener('pointermove', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null;
    if (event.pointerType === 'mouse' && target && target !== document.activeElement) focusOn(target, false);
  });
  overlay.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button:not([data-quiet])')) sound('select');
  });

  return {
    isOpen: () => !overlay.hidden,
    show(screen, onBack, focus) {
      back = onBack;
      if (overlay.hidden) before = document.activeElement;
      overlay.hidden = false;
      overlay.replaceChildren(screen);
      focusOn(focus === undefined ? controls()[0] : (focus ?? undefined), false);
    },
    close() {
      overlay.hidden = true;
      overlay.replaceChildren();
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
      before = null;
    },
    controls,
  };
}
