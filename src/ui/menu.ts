import './menu.css';
import { ACTIONS, DEFAULT_BINDINGS, MAX_KEYS, PAUSE_ALWAYS, holderOf, isBindable, keyCapText, keyName, pausesWith, rebind, type Action, type Bindings, type KeyCode } from '../input/bindings';
import { TOUCH_OPACITY_RANGE, TOUCH_SCALE_RANGE } from '../input/touch';
import { COLUMN_WIDTH, type ColumnViewport } from '../render/layout';
import { VOLUME_RANGE, type QualitySetting, type Settings } from '../store/settings';
import type { RunMode } from '../sim/run-types';
import type { AppAction, AppState } from './app';
import { EMBLEM_SVG, iconSvg, type IconName } from './icons';

type Range = { readonly min: number; readonly max: number };

/** One focusable control. `label` is for screen readers only and never shows, except on a `caption` button. */
type Item =
  | { readonly kind: 'button'; readonly icon: IconName; readonly label: string; readonly action: AppAction; readonly primary?: boolean; readonly caption?: boolean }
  | {
      readonly kind: 'slider';
      readonly icon: IconName;
      readonly label: string;
      readonly range: Range;
      readonly get: (s: Settings) => number;
      readonly set: (s: Settings, value: number) => Settings;
    }
  | { readonly kind: 'quality'; readonly icon: IconName; readonly label: string; readonly value: QualitySetting }
  | { readonly kind: 'key'; readonly icon: IconName; readonly label: string; readonly action: Action; readonly slot: number; readonly key: KeyCode | null }
  | { readonly kind: 'reset'; readonly icon: IconName; readonly label: string };

/** A screen is rows of items. Up and down move between rows, left and right within one or along a slider. */
type Screen = readonly (readonly Item[])[];
type MenuKind = Exclude<AppState['kind'], 'playing' | 'scene' | 'finished' | 'crossing'>;

const SLIDER_STEPS = 10;

const button = (icon: IconName, label: string, action: AppAction, primary = false): Item => ({
  kind: 'button',
  icon,
  label,
  action,
  primary,
});

const BACK = button('back', 'Back', { kind: 'back' });

const ACTION_NAMES: Readonly<Record<Action, string>> = { left: 'Move left', right: 'Move right', jump: 'Jump', dash: 'Dash', pause: 'Pause' };

/** The label a screen reader hears for a key slot. */
const slotLabel = (action: Action, key: KeyCode | null): string => `${ACTION_NAMES[action]}: ${key === null ? 'empty' : keyName(key)}`;

const ACTION_ICONS: Readonly<Record<Action, IconName>> = { left: 'moveLeft', right: 'moveRight', jump: 'jump', dash: 'dash', pause: 'pause' };

/** The New Climb picker is the one place the operator allows words: each mode shows its name under its icon. */
const modeButton = (icon: IconName, label: string, mode: RunMode): Item => ({
  kind: 'button',
  icon,
  label,
  action: { kind: 'start', mode },
  primary: true,
  caption: true,
});

function screenFor(kind: MenuKind, touch: boolean, canContinue: boolean, bindings: Bindings): Screen {
  switch (kind) {
    case 'title':
      return [
        ...(canContinue ? [[button('play', 'Continue', { kind: 'continue' }, true)]] : []),
        [button('sprout', 'New climb', { kind: 'newClimb' }, !canContinue)],
        [button('gear', 'Settings', { kind: 'settings' })],
      ];
    case 'newClimb':
      return [
        [
          modeButton('lanternLit', 'Normal', 'normal'),
          modeButton('lanternHourglass', 'Gamer', 'gamer'),
        ],
        [BACK],
      ];
    case 'paused':
      return [
        [button('play', 'Resume', { kind: 'resume' }, true)],
        [button('restart', 'Restart', { kind: 'restart' })],
        [button('gear', 'Settings', { kind: 'settings' })],
        [button('door', 'Quit', { kind: 'quit' })],
      ];
    case 'settings':
      return [
        [{ kind: 'slider', icon: 'note', label: 'Music volume', range: VOLUME_RANGE, get: (s) => s.music, set: (s, music) => ({ ...s, music }) }],
        [{ kind: 'slider', icon: 'speaker', label: 'Sound effects volume', range: VOLUME_RANGE, get: (s) => s.sfx, set: (s, sfx) => ({ ...s, sfx }) }],
        [
          { kind: 'quality', icon: 'qualityAuto', label: 'Graphics automatic', value: 'auto' },
          { kind: 'quality', icon: 'qualityLow', label: 'Graphics low', value: 'low' },
          { kind: 'quality', icon: 'qualityHigh', label: 'Graphics high', value: 'high' },
        ],
        ...(touch
          ? [
              [{ kind: 'slider', icon: 'touchSize', label: 'Touch button size', range: TOUCH_SCALE_RANGE, get: (s: Settings) => s.touch.scale, set: (s: Settings, scale: number) => ({ ...s, touch: { ...s.touch, scale } }) } as const],
              [{ kind: 'slider', icon: 'touchOpacity', label: 'Touch button opacity', range: TOUCH_OPACITY_RANGE, get: (s: Settings) => s.touch.opacity, set: (s: Settings, opacity: number) => ({ ...s, touch: { ...s.touch, opacity } }) } as const],
            ]
          : []),
        ...(touch ? [] : [[button('keyboard', 'Controls', { kind: 'controls' })]]),
        [BACK],
      ];
    case 'controls':
      return [
        ...ACTIONS.map((action) => {
          const keys: readonly (KeyCode | null)[] = bindings[action].length < MAX_KEYS ? [...bindings[action], null] : bindings[action];
          return keys.map((key, slot): Item => ({ kind: 'key', icon: ACTION_ICONS[action], label: slotLabel(action, key), action, slot, key }));
        }),
        [{ kind: 'reset', icon: 'restart', label: 'Reset controls' }, BACK],
      ];
  }
}

export interface MenuDeps {
  readonly root: HTMLElement;
  readonly settings: Settings;
  readonly dispatch: (action: AppAction) => void;
  /** Whether the title offers Continue. Asked each time the title shows. */
  readonly canContinue: () => boolean;
  /** Volumes and the touch buttons, as they change. */
  readonly onSettings: (settings: Settings) => void;
  /** A quality pick rebuilds the renderer, so the page reloads. */
  readonly onQuality: (quality: QualitySetting) => void;
}

export interface Menu {
  readonly show: (state: AppState) => void;
  /** Keeps the touch pause button in the column's top-left corner. */
  readonly place: (viewport: ColumnViewport) => void;
}

const NAV_KEYS: Readonly<Record<string, 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back'>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'confirm',
  KeyZ: 'confirm',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Escape: 'back',
};

/** A key's cap. The code is a data attribute and the name is text, never markup. */
function keyCap(code: KeyCode | null): HTMLElement {
  const cap = document.createElement('span');
  cap.className = code === null ? 'menu-keycap empty' : 'menu-keycap';
  if (code === null) cap.textContent = '+';
  else {
    cap.dataset.code = code;
    cap.textContent = keyCapText(code);
  }
  return cap;
}

/** The row's action, drawn left of its caps. */
function actionIcon(item: Item): HTMLElement[] {
  if (item.kind !== 'key' || item.slot !== 0) return [];
  const icon = document.createElement('div');
  icon.className = 'menu-action';
  icon.innerHTML = iconSvg(item.icon);
  return [icon];
}

/** Pause also shows Escape, which always pauses and has no say in it. */
function fixedPauseKey(item: Item): HTMLElement[] {
  if (item.kind !== 'key' || item.action !== 'pause' || item.slot !== 0) return [];
  const fixed = document.createElement('div');
  fixed.className = 'menu-key fixed';
  fixed.append(keyCap(PAUSE_ALWAYS));
  return [fixed];
}

const fraction = (v: number, { min, max }: Range) => (v - min) / (max - min);
/** Sliders snap to tenths of their range, so a key press and a tap land on the same values. */
const notch = (f: number, { min, max }: Range) =>
  min + (Math.min(SLIDER_STEPS, Math.max(0, Math.round(f * SLIDER_STEPS))) / SLIDER_STEPS) * (max - min);

export function createMenu({ root, settings: initial, dispatch, canContinue, onSettings, onQuality }: MenuDeps): Menu {
  const coarse = window.matchMedia('(pointer: coarse)');
  const overlay = document.createElement('div');
  overlay.id = 'menu';
  const pauseButton = document.createElement('div');
  pauseButton.className = 'menu-pause';
  pauseButton.setAttribute('role', 'button');
  pauseButton.setAttribute('aria-label', 'Pause');
  pauseButton.innerHTML = iconSvg('pause');
  // Not click: Chromium fires click only for the primary pointer, so a tap during another finger's hold would be lost.
  pauseButton.addEventListener('pointerup', () => dispatch({ kind: 'pause' }));
  const live = document.createElement('div');
  live.className = 'menu-live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  root.append(overlay, pauseButton, live);
  /** Words for a screen reader only. The live region sits outside the overlay and is clipped to nothing. */
  const announce = (message: string): void => {
    live.textContent = '';
    live.textContent = message;
  };

  let settings = initial;
  let state: AppState = { kind: 'title' };
  let controls: HTMLElement[][] = [];
  let at = { row: 0, col: 0 };
  let refreshers: (() => void)[] = [];
  let items: Screen = [];
  /** The key slot waiting for a press. Every key goes to it until Escape cancels. */
  let capturing: { readonly action: Action; readonly slot: number } | null = null;
  const currentItem = (): Item | undefined => items[at.row]?.[at.col];

  function focus(row: number, col: number): void {
    const line = controls[row];
    if (!line) return;
    at = { row, col: Math.min(col, line.length - 1) };
    for (const el of controls.flat()) el.classList.remove('focused');
    const el = line[at.col];
    el?.classList.add('focused');
    el?.focus({ preventScroll: true });
  }

  function changeSettings(next: Settings): void {
    settings = next;
    for (const refresh of refreshers) refresh();
    onSettings(settings);
  }

  function activate(item: Item): void {
    capturing = item.kind === 'key' ? { action: item.action, slot: item.slot } : null;
    for (const refresh of refreshers) refresh();
    if (item.kind === 'key') announce(`${ACTION_NAMES[item.action]}: press a key. Escape cancels.`);
    else if (item.kind === 'reset') {
      changeSettings({ ...settings, bindings: DEFAULT_BINDINGS });
      render('controls', 'controls', { ...at });
      announce('Controls reset.');
    } else if (item.kind === 'button') dispatch(item.action);
    else if (item.kind === 'quality' && item.value !== settings.quality) {
      changeSettings({ ...settings, quality: item.value });
      onQuality(item.value);
    }
  }

  function nudge(item: Item, direction: -1 | 1): boolean {
    if (item.kind !== 'slider') return false;
    const f = fraction(item.get(settings), item.range) + direction / SLIDER_STEPS;
    changeSettings(item.set(settings, notch(f, item.range)));
    return true;
  }

  function control(item: Item, row: number, col: number): HTMLElement {
    const el = document.createElement('div');
    el.tabIndex = 0;
    el.setAttribute('aria-label', item.label);
    el.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse' && (at.row !== row || at.col !== col)) focus(row, col);
    });
    el.addEventListener('focus', () => {
      if (at.row !== row || at.col !== col) focus(row, col);
    });
    if (item.kind === 'key') {
      el.setAttribute('role', 'button');
      el.className = 'menu-button menu-key';
      el.addEventListener('click', () => activate(item));
      el.append(keyCap(item.key));
      refreshers.push(() => {
        const listening = capturing?.action === item.action && capturing.slot === item.slot;
        el.classList.toggle('listening', listening);
        el.setAttribute('aria-pressed', String(listening));
      });
      return el;
    }
    if (item.kind !== 'slider') {
      el.setAttribute('role', 'button');
      const caption = item.kind === 'button' && item.caption === true;
      el.className = `menu-button${item.kind === 'button' && item.primary ? ' primary' : ''}${caption ? ' captioned' : ''}`;
      el.innerHTML = iconSvg(item.icon);
      if (caption) {
        const label = document.createElement('span');
        label.className = 'menu-caption';
        label.textContent = item.label;
        el.append(label);
      }
      el.addEventListener('click', () => activate(item));
      if (item.kind === 'quality') {
        refreshers.push(() => el.classList.toggle('selected', settings.quality === item.value));
      }
      return el;
    }
    el.setAttribute('role', 'slider');
    el.className = 'menu-slider';
    el.innerHTML = `${iconSvg(item.icon)}<div class="menu-track"><div class="menu-fill"></div></div>`;
    const track = el.querySelector<HTMLElement>('.menu-track');
    const fill = el.querySelector<HTMLElement>('.menu-fill');
    refreshers.push(() => {
      const f = fraction(item.get(settings), item.range);
      if (fill) fill.style.width = `${f * 100}%`;
      el.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    });
    const drag = (event: PointerEvent) => {
      if (!track) return;
      const r = track.getBoundingClientRect();
      changeSettings(item.set(settings, notch((event.clientX - r.left) / r.width, item.range)));
    };
    el.addEventListener('pointerdown', (event) => {
      el.setPointerCapture(event.pointerId);
      focus(row, col);
      drag(event);
    });
    el.addEventListener('pointermove', (event) => {
      if (el.hasPointerCapture(event.pointerId)) drag(event);
    });
    return el;
  }

  function render(kind: MenuKind, from: AppState['kind'], focusAt?: { row: number; col: number }): void {
    const screen = screenFor(kind, coarse.matches, canContinue(), settings.bindings);
    items = screen;
    capturing = null;
    refreshers = [];
    overlay.replaceChildren();
    overlay.dataset.screen = kind;
    const panel = document.createElement('div');
    panel.className = 'menu-panel';
    if (kind === 'title') panel.insertAdjacentHTML('beforeend', EMBLEM_SVG);
    controls = screen.map((items, row) => {
      const line = document.createElement('div');
      line.className = 'menu-row';
      const els = items.map((item, col) => control(item, row, col));
      line.append(...(items[0] ? actionIcon(items[0]) : []), ...els, ...(items[0] ? fixedPauseKey(items[0]) : []));
      panel.append(line);
      return els;
    });
    overlay.append(panel);
    for (const refresh of refreshers) refresh();
    const cameFrom = screen.findIndex((items) => items.some((i) => i.kind === 'button' && i.action.kind === from));
    focus(focusAt?.row ?? Math.max(0, cameFrom), focusAt?.col ?? 0);
  }

  /** Says what a rebind did, in the words a screen reader reads. */
  function describeRebind(before: Bindings, target: { action: Action; slot: number }, code: KeyCode): string {
    const { action, slot } = target;
    const old = before[action][slot];
    const holder = holderOf(before, code);
    const set = `${ACTION_NAMES[action]}: ${keyName(code)}.`;
    if (!holder || old === code) return set;
    if (settings.bindings === before) return `${keyName(code)} stays with ${ACTION_NAMES[holder]}, which needs a key.`;
    if (holder === action) return `${set} ${old === undefined ? 'It moved to the end.' : `${keyName(old)} took its place.`}`;
    return `${set} ${old === undefined ? `${ACTION_NAMES[holder]} lost it.` : `${ACTION_NAMES[holder]} now has ${keyName(old)}.`}`;
  }

  /** Escape cancels, a key a rebind cannot use is ignored, and any other key takes the slot. */
  function captureKey(event: KeyboardEvent, target: { readonly action: Action; readonly slot: number }): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === PAUSE_ALWAYS) {
      capturing = null;
      for (const refresh of refreshers) refresh();
      announce('Cancelled.');
    } else if (isBindable(event.code)) {
      const before = settings.bindings;
      capturing = null;
      const next = rebind(before, target.action, target.slot, event.code);
      if (next !== before) changeSettings({ ...settings, bindings: next });
      announce(describeRebind(before, target, event.code));
      render('controls', 'controls', { ...at });
    }
  }

  function onKey(event: KeyboardEvent): void {
    if (state.kind === 'scene' || state.kind === 'finished' || state.kind === 'crossing') return;
    if (state.kind === 'playing') {
      if (pausesWith(settings.bindings, event.code) && !event.repeat) dispatch({ kind: 'pause' });
      return;
    }
    if (capturing) {
      captureKey(event, capturing);
      return;
    }
    const nav = NAV_KEYS[event.code] ?? (pausesWith(settings.bindings, event.code) ? 'back' : undefined);
    if (!nav || event.metaKey || event.ctrlKey || event.altKey) return;
    // The game never hears a key a menu took, so the press that confirms Resume is not a jump.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat && (nav === 'confirm' || nav === 'back')) return;
    const item = currentItem();
    if (nav === 'up') focus(Math.max(0, at.row - 1), at.col);
    else if (nav === 'down') focus(Math.min(controls.length - 1, at.row + 1), at.col);
    else if (nav === 'left' || nav === 'right') {
      const direction = nav === 'left' ? -1 : 1;
      if (!item || !nudge(item, direction)) focus(at.row, Math.max(0, at.col + direction));
    } else if (nav === 'confirm') {
      if (item) activate(item);
    } else dispatch({ kind: 'back' });
  }

  window.addEventListener('keydown', onKey, { capture: true });

  return {
    show(next) {
      const from = state.kind;
      state = next;
      root.dataset.app = next.kind;
      const bare = next.kind === 'playing' || next.kind === 'scene' || next.kind === 'finished' || next.kind === 'crossing';
      overlay.hidden = bare;
      if (bare) overlay.replaceChildren();
      else render(next.kind, from);
    },
    place(viewport) {
      const tilePx = root.clientWidth / viewport.visibleWidth;
      const columnLeft = (root.clientWidth - COLUMN_WIDTH * tilePx) / 2;
      pauseButton.style.setProperty('--column-left', `${Math.max(0, columnLeft)}px`);
      pauseButton.style.setProperty('--letterbox-top', `${viewport.letterbox.top}px`);
    },
  };
}
