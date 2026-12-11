import './menu.css';
import type { MenuCue } from '../audio/cues';
import { DEFAULT_BINDINGS, PAUSE_ALWAYS, holderOf, isBindable, keyCapText, keyName, pausesWith, rebind, type Action, type Bindings, type KeyCode } from '../input/bindings';
import { COLUMN_WIDTH, type ColumnViewport } from '../render/layout';
import type { QualitySetting, Settings } from '../store/settings';
import type { AppAction, AppState } from './app';
import { iconSvg } from './icons';
import { DEATH_CAP_SVG, UMBO_SVG, vineSvg } from './menu-art';
import { WORDMARK_SVG } from './menu-logo';
import { ACTION_NAMES, SCREENS, keyLines, type ClimbView, type ContinueView, type Item, type MenuKind, type Range, type ScreenModel } from './menu-model';

const SLIDER_STEPS = 10;
const isMenu = (state: AppState): state is Extract<AppState, { readonly kind: MenuKind }> =>
  !['playing', 'learning', 'scene', 'finished', 'crossing'].includes(state.kind);
const SIDE_PANEL_ROOM_PX = 300;

export interface MenuDeps {
  readonly root: HTMLElement;
  readonly settings: Settings;
  readonly dispatch: (action: AppAction) => void;
  readonly continueView: () => ContinueView | null;
  readonly climb: () => ClimbView;
  /** Hears the menu: a highlight that moved, an item chosen, a step back. */
  readonly sound: (cue: MenuCue) => void;
  /** Volumes and the touch buttons, as they change. */
  readonly onSettings: (settings: Settings) => void;
  /** A quality pick rebuilds the renderer, so the page reloads. */
  readonly onQuality: (quality: QualitySetting) => void;
}

export interface Menu {
  readonly show: (state: AppState) => void;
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

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** A key's cap. The code is a data attribute and the name is text, never markup. */
function keyCap(code: KeyCode): HTMLElement {
  const cap = el('span', 'menu-keycap', keyCapText(code));
  cap.dataset['code'] = code;
  return cap;
}

const fraction = (v: number, { min, max }: Range) => (v - min) / (max - min);
/** Sliders snap to tenths of their range, so a key press and a tap land on the same values. */
const notch = (f: number, { min, max }: Range) =>
  min + (Math.min(SLIDER_STEPS, Math.max(0, Math.round(f * SLIDER_STEPS))) / SLIDER_STEPS) * (max - min);

export function createMenu({ root, settings: initial, dispatch, continueView, climb, sound, onSettings, onQuality }: MenuDeps): Menu {
  const coarse = window.matchMedia('(pointer: coarse)');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const overlay = el('div', '');
  overlay.id = 'menu';
  const pauseButton = el('div', 'menu-pause');
  pauseButton.setAttribute('role', 'button');
  pauseButton.setAttribute('aria-label', 'Pause');
  pauseButton.innerHTML = iconSvg('pause');
  // Not click: Chromium fires click only for the primary pointer, so a tap during another finger's hold would be lost.
  pauseButton.addEventListener('pointerup', () => dispatch({ kind: 'pause' }));
  const live = el('div', 'menu-live');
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
  let room = false;
  let controls: HTMLElement[][] = [];
  let at = { row: 0, col: 0 };
  let refreshers: (() => void)[] = [];
  let items: readonly (readonly Item[])[] = [];
  let umbo: HTMLElement | null = null;
  let column: HTMLElement | null = null;
  /** The key slot waiting for a press. Every key goes to it until Escape cancels. */
  let capturing: { readonly action: Action; readonly slot: number } | null = null;
  /** A press that moves focus by itself, a tap or a click, is heard as the choice it is, not as a hover first. */
  let pointerFocus = false;
  const currentItem = (): Item | undefined => items[at.row]?.[at.col];

  function placeUmbo(hop: boolean): void {
    const target = controls[at.row]?.[at.col]?.closest<HTMLElement>('[data-shelf]');
    if (!umbo || !column || !target) return;
    const [c, t, u] = [column.getBoundingClientRect(), target.getBoundingClientRect(), umbo.getBoundingClientRect()];
    const side = target.closest<HTMLElement>('.menu-row')?.dataset['side'];
    const kind = target.dataset['shelf'];
    // A wide shelf's rounded end faces the room, so he stands toward it. A key row's caps leave room at its far end.
    const share = kind === 'wide' ? (side === 'right' ? 0.36 : 0.64) : kind === 'row' ? 0.9 : 0.5;
    const x = t.left - c.left + t.width * share - u.width / 2;
    const y = t.top - c.top - u.height + 5;
    const to = `translate(${x}px, ${y}px)`;
    const from = umbo.style.transform;
    umbo.dataset['on'] = target.dataset['id'] ?? '';
    umbo.style.transform = to;
    if (!hop || from === '' || from === to || reduceMotion.matches || typeof umbo.animate !== 'function') return;
    const [fx = x, fy = y] = from.match(/-?[\d.]+/g)?.map(Number) ?? [];
    umbo.animate(
      [{ transform: from }, { transform: `translate(${(fx + x) / 2}px, ${Math.min(fy, y) - 34}px)`, offset: 0.5 }, { transform: to }],
      { duration: 300, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
    );
  }

  function focus(row: number, col: number, hop = true): void {
    const line = controls[row];
    if (!line) return;
    const before = at;
    at = { row, col: Math.min(col, line.length - 1) };
    if (hop && !pointerFocus && (at.row !== before.row || at.col !== before.col)) sound('move');
    for (const node of controls.flat()) node.classList.remove('focused');
    const node = line[at.col];
    node?.classList.add('focused');
    node?.focus({ preventScroll: true });
    placeUmbo(hop);
  }

  function changeSettings(next: Settings): void {
    settings = next;
    for (const refresh of refreshers) refresh();
    onSettings(settings);
  }

  function activate(item: Item): void {
    const unchanged = item.kind === 'choice' && item.value === settings.quality;
    const leaves = (item.kind === 'shelf' || item.kind === 'card' || item.kind === 'pill') && item.action.kind === 'back';
    if (!unchanged) sound(leaves ? 'back' : 'select');
    capturing = item.kind === 'key' ? { action: item.action, slot: item.slot } : null;
    for (const refresh of refreshers) refresh();
    if (item.kind === 'key') announce(`${ACTION_NAMES[item.action]}: press a key. Escape cancels.`);
    else if (item.kind === 'reset') {
      changeSettings({ ...settings, bindings: DEFAULT_BINDINGS });
      render('controls', 'controls', { ...at });
      announce('Controls reset.');
    } else if (item.kind === 'shelf' || item.kind === 'card' || item.kind === 'pill') dispatch(item.action);
    else if (item.kind === 'choice' && item.value !== settings.quality) {
      changeSettings({ ...settings, quality: item.value });
      onQuality(item.value);
    }
  }

  function nudge(item: Item, direction: -1 | 1): boolean {
    if (item.kind !== 'slider') return false;
    const f = fraction(item.get(settings), item.range) + direction / SLIDER_STEPS;
    const next = item.set(settings, notch(f, item.range));
    const moved = item.get(next) !== item.get(settings);
    changeSettings(next);
    if (moved) sound('move');
    return true;
  }

  function slider(item: Extract<Item, { kind: 'slider' }>, row: number, col: number): HTMLElement {
    const node = el('div', 'menu-slider');
    node.setAttribute('role', 'slider');
    node.setAttribute('aria-valuemin', '0');
    node.setAttribute('aria-valuemax', '100');
    node.tabIndex = 0;
    const value = el('span', 'menu-value');
    const track = el('div', 'menu-track');
    track.append(el('div', 'menu-vine'), el('div', 'menu-fill'), el('div', 'menu-bud'));
    node.append(el('span', 'menu-label', item.label), value, track);
    refreshers.push(() => {
      const f = fraction(item.get(settings), item.range);
      node.style.setProperty('--fill', `${f * 100}%`);
      value.textContent = item.show(settings);
      node.setAttribute('aria-valuenow', String(Math.round(f * 100)));
      node.setAttribute('aria-valuetext', item.show(settings));
    });
    const drag = (event: PointerEvent) => {
      const r = track.getBoundingClientRect();
      changeSettings(item.set(settings, notch((event.clientX - r.left) / r.width, item.range)));
    };
    node.addEventListener('pointerdown', (event) => {
      node.setPointerCapture(event.pointerId);
      focus(row, col);
      drag(event);
    });
    node.addEventListener('pointermove', (event) => {
      if (node.hasPointerCapture(event.pointerId)) drag(event);
    });
    node.dataset['shelf'] = 'wide';
    return node;
  }

  function button(item: Exclude<Item, { kind: 'slider' }>): HTMLElement {
    const node = el('button', `menu-button menu-${item.kind}`);
    node.type = 'button';
    if (item.kind === 'shelf' || item.kind === 'card') {
      node.append(el('span', 'menu-label', item.label), el('span', 'menu-note', item.note), el('span', 'menu-gills'));
      node.dataset['shelf'] = item.kind === 'shelf' ? 'wide' : 'card';
      if (item.kind === 'card' && item.id === 'gamer') {
        const emblem = el('span', 'menu-death');
        emblem.innerHTML = DEATH_CAP_SVG;
        node.prepend(emblem);
      }
    } else if (item.kind === 'key') {
      node.append(keyCap(item.key));
      refreshers.push(() => {
        const listening = capturing?.action === item.action && capturing.slot === item.slot;
        node.classList.toggle('listening', listening);
        node.setAttribute('aria-pressed', String(listening));
      });
    } else if (item.kind === 'choice') {
      node.textContent = item.label;
      node.dataset['shelf'] = 'choice';
      refreshers.push(() => {
        const selected = settings.quality === item.value;
        node.classList.toggle('selected', selected);
        node.setAttribute('aria-pressed', String(selected));
      });
    } else {
      node.textContent = item.label;
      if (item.kind === 'pill' && item.id !== 'change-keys') node.dataset['shelf'] = 'pill';
    }
    node.addEventListener('click', () => activate(item));
    return node;
  }

  function control(item: Item, row: number, col: number): HTMLElement {
    const node = item.kind === 'slider' ? slider(item, row, col) : button(item);
    node.dataset['id'] = item.id;
    node.setAttribute('aria-label', item.kind === 'choice' ? item.name : item.label);
    node.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse' && (at.row !== row || at.col !== col)) focus(row, col);
    });
    node.addEventListener('focus', () => {
      if (at.row !== row || at.col !== col) focus(row, col);
    });
    return node;
  }

  function wordmark(): HTMLElement {
    const h1 = el('h1', 'menu-wordmark');
    h1.setAttribute('aria-label', 'Umbo');
    h1.innerHTML = WORDMARK_SVG;
    return h1;
  }

  function head(model: ScreenModel): HTMLElement {
    const header = el('header', 'menu-head');
    if (model.head.kind === 'wordmark') header.append(wordmark());
    else header.append(el('h1', 'menu-title', model.head.title), el('p', 'menu-headnote', model.head.note));
    return header;
  }

  function hints(model: ScreenModel, touch: boolean): HTMLElement {
    const line = el('div', 'menu-hint');
    if (touch) {
      if (model.touchHint) line.append(el('span', 'menu-hinttext', model.touchHint));
      return line;
    }
    for (const hint of model.hints) {
      const group = el('span', 'menu-hintgroup');
      for (const cap of hint.caps) group.append(el('span', 'menu-hintcap', cap));
      group.append(el('span', 'menu-hinttext', hint.text));
      line.append(group);
    }
    return line;
  }

  function sidePanel(kind: 'climb' | 'keys', view: ClimbView): HTMLElement {
    const panel = el('section', `menu-side menu-side-${kind}`);
    const heading = el('h2', 'menu-sidehead', kind === 'climb' ? 'Your climb' : 'Your keys');
    heading.id = `menu-side-${kind}`;
    panel.setAttribute('aria-labelledby', heading.id);
    panel.append(heading);
    if (kind === 'climb') {
      const passed = view.lanterns.filter((l) => l.passed).length;
      panel.append(el('p', 'menu-sidenote', view.mode === 'gamer' ? 'No lanterns in Gamer' : `${passed} of ${view.lanterns.length} lanterns passed`));
      const vine = el('div', 'menu-vine-art');
      vine.innerHTML = vineSvg(view);
      panel.append(vine);
      return panel;
    }
    for (const line of keyLines(settings.bindings)) {
      const lineEl = el('div', 'menu-keyline');
      lineEl.append(el('b', '', line.name));
      for (const code of line.caps) lineEl.append(keyCap(code));
      if (line.words) lineEl.append(el('span', 'menu-keywords', line.words));
      panel.append(lineEl);
    }
    panel.append(el('div', 'menu-keys-action'));
    return panel;
  }

  function render(kind: MenuKind, from: AppState['kind'], focusAt?: { row: number; col: number }): void {
    const touch = coarse.matches;
    const view = climb();
    const model = SCREENS[kind]({ touch, room, continue: continueView(), climb: view, bindings: settings.bindings });
    items = model.rows.map((row) => row.items);
    capturing = null;
    refreshers = [];
    overlay.replaceChildren();
    overlay.dataset['screen'] = kind;
    column = el('div', 'menu-column');
    const list = el('div', 'menu-rows');
    const panels = model.panels.map((p) => sidePanel(p, view));
    const keysAction = panels.find((p) => p.classList.contains('menu-side-keys'))?.querySelector('.menu-keys-action');
    let shelfIndex = 0;
    controls = model.rows.map((row, r) => {
      const els = row.items.map((item, col) => control(item, r, col));
      const first = row.items[0];
      if (first?.kind === 'pill' && first.id === 'change-keys' && keysAction) {
        keysAction.append(...els);
        return els;
      }
      const line = el('div', 'menu-row');
      line.dataset['kind'] = first?.kind ?? '';
      line.dataset['side'] = shelfIndex++ % 2 === 0 ? 'left' : 'right';
      if (row.caption) line.append(el('span', 'menu-caption', row.caption));
      if (first?.kind === 'key') line.dataset['shelf'] = 'row';
      line.append(...els);
      if (first?.kind === 'key' && first.action === 'pause') {
        const fixed = el('div', 'menu-key fixed');
        fixed.append(keyCap(PAUSE_ALWAYS));
        line.append(fixed);
      }
      list.append(line);
      return els;
    });
    umbo = el('div', 'menu-umbo');
    umbo.innerHTML = UMBO_SVG;
    column.append(head(model), list);
    if (model.footnote) column.append(el('p', 'menu-footnote', model.footnote));
    column.append(umbo, hints(model, touch));
    for (const panel of panels) column.append(panel);
    overlay.append(column);
    for (const refresh of refreshers) refresh();
    const start = model.rows.findIndex((row) => row.items.some((i) => i.id === model.start));
    const cameFrom = model.rows.findIndex((row) => row.items.some((i) => (i.kind === 'shelf' || i.kind === 'pill') && i.action.kind === from));
    focus(focusAt?.row ?? Math.max(0, start, cameFrom), focusAt?.col ?? 0, false);
  }

  /** Says what a rebind did, in the words a screen reader reads. */
  function describeRebind(before: Bindings, target: { action: Action; slot: number }, code: KeyCode): string {
    const { action, slot } = target;
    const old = before[action][slot];
    const holder = holderOf(before, code);
    const set = `${ACTION_NAMES[action]}: ${keyName(code)}.`;
    if (!holder || old === undefined || old === code) return set;
    if (holder === action) return `${set} ${keyName(old)} took its place.`;
    return `${set} ${ACTION_NAMES[holder]} now has ${keyName(old)}.`;
  }

  /** Escape cancels, a key a rebind cannot use is ignored, and any other key takes the slot. */
  function captureKey(event: KeyboardEvent, target: { readonly action: Action; readonly slot: number }): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === PAUSE_ALWAYS) {
      capturing = null;
      sound('back');
      for (const refresh of refreshers) refresh();
      announce('Cancelled.');
    } else if (isBindable(event.code)) {
      const before = settings.bindings;
      capturing = null;
      sound('select');
      const next = rebind(before, target.action, target.slot, event.code);
      if (next !== before) changeSettings({ ...settings, bindings: next });
      announce(describeRebind(before, target, event.code));
      render('controls', 'controls', { ...at });
    }
  }

  function onKey(event: KeyboardEvent): void {
    pointerFocus = false;
    if (state.kind === 'scene' || state.kind === 'finished' || state.kind === 'crossing' || state.kind === 'learning') return;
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
    } else {
      if (state.kind !== 'title') sound('back');
      dispatch({ kind: 'back' });
    }
  }

  /** A focused button clicks when Space comes up, so the menu spends that release too, and a press it handled never acts twice. */
  function onKeyUp(event: KeyboardEvent): void {
    if (isMenu(state) && NAV_KEYS[event.code] === 'confirm') event.preventDefault();
  }

  overlay.addEventListener('pointerdown', () => (pointerFocus = true), { capture: true });
  const pointerUp = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') pointerFocus = false;
  };
  overlay.addEventListener('pointerup', pointerUp, { capture: true });
  overlay.addEventListener('pointercancel', pointerUp, { capture: true });
  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });

  void document.fonts?.ready.then(() => placeUmbo(false));

  return {
    show(next) {
      const from = state.kind;
      state = next;
      root.dataset['app'] = next.kind;
      overlay.hidden = !isMenu(next);
      if (isMenu(next)) render(next.kind, from);
      else overlay.replaceChildren();
    },
    place(viewport) {
      const tilePx = root.clientWidth / viewport.visibleWidth;
      const columnLeft = Math.max(0, (root.clientWidth - COLUMN_WIDTH * tilePx) / 2);
      root.style.setProperty('--column-left', `${columnLeft}px`);
      root.style.setProperty('--column-width', `${COLUMN_WIDTH * tilePx}px`);
      pauseButton.style.setProperty('--letterbox-top', `${viewport.letterbox.top}px`);
      const roomy = columnLeft >= SIDE_PANEL_ROOM_PX;
      if (roomy !== room) {
        room = roomy;
        if (state.kind === 'paused') return render('paused', 'paused', { ...at });
      }
      placeUmbo(false);
    },
  };
}
