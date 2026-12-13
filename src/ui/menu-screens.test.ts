// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BINDINGS, rebind } from '../input/bindings';
import type { ColumnViewport } from '../render/layout';
import { DEFAULT_SETTINGS, type QualitySetting, type Settings } from '../store/settings';
import type { AppAction, AppState } from './app';
import { createMenu, type Menu } from './menu';
import type { ClimbView } from './menu-model';

const CLIMB: ClimbView = {
  biome: 'Biome 2',
  mode: 'normal',
  lanterns: [
    { at: 0.1, passed: true, checkpoint: false },
    { at: 0.3, passed: true, checkpoint: true },
    { at: 0.6, passed: false, checkpoint: false },
  ],
  umbo: 0.35,
};
const DESKTOP = { visibleWidth: 50.4, visibleHeight: 90, letterbox: { top: 0, bottom: 0 } } as ColumnViewport;

interface Opts {
  touch?: boolean;
  room?: boolean;
  hasSave?: boolean;
  climb?: ClimbView;
  settings?: Settings;
  onStandings?: () => void;
}

let root: HTMLElement;
let listeners: [string, EventListener, AddEventListenerOptions | boolean | undefined][] = [];

function mount(state: AppState, { touch = false, room = false, hasSave = false, climb = CLIMB, settings = DEFAULT_SETTINGS, onStandings }: Opts = {}) {
  if (!vi.isMockFunction(window.addEventListener)) {
    const add = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      listeners.push([type, listener as EventListener, options]);
      add(type, listener, options);
    });
  }
  window.matchMedia = ((query: string) => ({ matches: touch && query.includes('coarse'), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  root = document.createElement('div');
  Object.defineProperty(root, 'clientWidth', { value: 1440 });
  document.body.append(root);
  const dispatched: AppAction[] = [];
  const saved: Settings[] = [];
  const qualities: QualitySetting[] = [];
  const menu: Menu = createMenu({
    root,
    settings,
    dispatch: (action) => void dispatched.push(action),
    hasSave: () => hasSave,
    climb: () => climb,
    sound: () => {},
    onSettings: (next) => void saved.push(next),
    onQuality: (quality) => void qualities.push(quality),
    onStandings,
  });
  if (room) menu.place(DESKTOP);
  menu.show(state);
  return { menu, dispatched, saved, qualities };
}

afterEach(() => {
  for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
  listeners = [];
  vi.restoreAllMocks();
  root.remove();
});

const press = (code: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { code, cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
};
const byId = (id: string) => root.querySelector<HTMLElement>(`#menu [data-id="${id}"]`);
const focused = () => root.querySelector<HTMLElement>('#menu .focused')?.dataset['id'];
const words = (selector: string) => [...root.querySelectorAll(selector)].map((n) => n.textContent);
const TITLE: AppState = { kind: 'title' };

describe('the title', () => {
  it('opens on New Climb, and moves the choice with the arrows', () => {
    mount(TITLE);
    expect(focused()).toBe('new-climb');
    press('ArrowDown');
    expect(focused()).toBe('settings');
    press('ArrowUp');
    expect(focused()).toBe('new-climb');
  });

  it('lists Global Standings between New Climb and Settings, opens it from Enter or a tap without a menu action, and keeps the Enter hint', () => {
    const onStandings = vi.fn();
    const { dispatched } = mount(TITLE, { onStandings });
    expect(words('.menu-shelf .menu-label')).toEqual(['New Climb', 'Global Standings', 'Settings']);
    expect(words('.menu-hintgroup')).toEqual(['↑↓choose', 'Enterselect']);
    press('ArrowDown');
    expect(focused()).toBe('standings');
    expect(press('Enter').defaultPrevented).toBe(true);
    byId('standings')?.click();
    expect(onStandings).toHaveBeenCalledTimes(2);
    expect(dispatched).toEqual([]);
  });

  it('shows no Global Standings item when the game cannot open it', () => {
    mount(TITLE);
    expect(byId('standings')).toBeNull();
  });

  it('draws no Umbo on a shelf and no description under a button', () => {
    mount(TITLE, { hasSave: true });
    expect(root.querySelector('.menu-umbo')).toBeNull();
    expect(root.querySelector('.menu-note')).toBeNull();
  });

  it('puts Continue first and opens on it', () => {
    mount(TITLE, { hasSave: true });
    expect(words('.menu-shelf .menu-label')).toEqual(['Continue', 'New Climb', 'Settings']);
    expect(focused()).toBe('continue');
    expect(byId('continue')?.textContent).toBe('Continue');
  });

  it('acts on Enter and on a click, and the key never reaches the game', () => {
    const { dispatched } = mount(TITLE);
    expect(press('Enter').defaultPrevented).toBe(true);
    byId('settings')?.click();
    expect(dispatched).toEqual([{ kind: 'newClimb' }, { kind: 'settings' }]);
  });

  it('is made of real buttons that name themselves', () => {
    mount(TITLE);
    for (const id of ['new-climb', 'settings']) {
      const shelf = byId(id);
      expect(shelf?.tagName).toBe('BUTTON');
      expect(shelf?.getAttribute('aria-label')).toBe(shelf?.querySelector('.menu-label')?.textContent);
    }
    expect(root.querySelector('h1')?.getAttribute('aria-label')).toBe('Umbo');
    const ids = [...root.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('spends the release of Space so a focused button never clicks twice', () => {
    mount(TITLE);
    const up = new KeyboardEvent('keyup', { code: 'Space', cancelable: true });
    window.dispatchEvent(up);
    expect(up.defaultPrevented).toBe(true);
  });
});

describe('New Climb', () => {
  const NEW: AppState = { kind: 'newClimb' };

  it('shows only Normal, Gamer and Back, opening on Normal, with a save too', () => {
    for (const hasSave of [false, true]) {
      mount(NEW, { hasSave });
      expect(focused()).toBe('normal');
      expect(words('.menu-label')).toEqual(['Normal', 'Gamer']);
      expect([...root.querySelectorAll('#menu button')].map((b) => b.getAttribute('data-id'))).toEqual(['normal', 'gamer', 'back']);
      expect(root.querySelector('.menu-note, .menu-footnote')).toBeNull();
      root.remove();
    }
  });

  it('starts the mode on Enter, and Escape goes back', () => {
    const { dispatched } = mount(NEW);
    press('ArrowRight');
    expect(focused()).toBe('gamer');
    press('Enter');
    press('Escape');
    expect(dispatched).toEqual([{ kind: 'start', mode: 'gamer' }, { kind: 'back' }]);
  });

  it('goes back from the Back button', () => {
    const { dispatched } = mount(NEW);
    byId('back')?.click();
    expect(dispatched).toEqual([{ kind: 'back' }]);
  });
});

describe('the pause menu', () => {
  const PAUSED: AppState = { kind: 'paused' };

  it('heads the screen with the biome and mode, and offers the four shelves', () => {
    mount(PAUSED);
    expect(root.querySelector('.menu-title')?.textContent).toBe('Paused');
    expect(root.querySelector('.menu-headnote')?.textContent).toBe('Biome 2 · Normal');
    expect(words('.menu-shelf .menu-label')).toEqual(['Resume', 'Back to last lantern', 'Settings', 'Quit to title']);
    expect(focused()).toBe('resume');
  });

  it('shows Gamer as Start over', () => {
    mount(PAUSED, { climb: { ...CLIMB, mode: 'gamer', lanterns: [], } });
    expect(words('.menu-shelf .menu-label')).toContain('Start over');
  });

  it('draws the climb and keys panels where there is room, from the live data', () => {
    mount(PAUSED, { room: true, settings: { ...DEFAULT_SETTINGS, bindings: rebind(DEFAULT_BINDINGS, 'dash', 0, 'KeyC') } });
    expect(root.querySelector('.menu-side-climb .menu-sidenote')?.textContent).toBe('2 of 3 lanterns passed');
    expect(root.querySelectorAll('.menu-side-climb circle').length).toBeGreaterThanOrEqual(3);
    const dash = [...root.querySelectorAll('.menu-keyline')].find((line) => line.querySelector('b')?.textContent === 'Dash');
    expect([...(dash?.querySelectorAll('.menu-keycap') ?? [])].map((c) => c.getAttribute('data-code'))).toEqual(['KeyC', 'KeyJ']);
    expect(root.querySelector('.menu-side-keys')?.textContent).toContain('hold Jump in the air');
  });

  it('opens the controls screen from the keys panel, and reaches that button by keyboard', () => {
    const { dispatched } = mount(PAUSED, { room: true });
    for (let i = 0; i < 4; i++) press('ArrowDown');
    expect(focused()).toBe('change-keys');
    press('Enter');
    expect(dispatched).toEqual([{ kind: 'controls' }]);
  });

  it('draws no panels and no Change keys button without room, or on a touch screen', () => {
    for (const opts of [{}, { room: true, touch: true }]) {
      mount(PAUSED, opts);
      expect(root.querySelector('.menu-side')).toBeNull();
      expect(byId('change-keys')).toBeNull();
      root.remove();
    }
  });
});

describe('settings', () => {
  const SETTINGS: AppState = { kind: 'settings', from: 'title' };

  it('moves a volume a tenth on each arrow, and saves it', () => {
    const { saved } = mount(SETTINGS);
    press('ArrowLeft');
    expect(saved.at(-1)?.music).toBeCloseTo(0.6);
    press('ArrowRight');
    press('ArrowRight');
    expect(saved.at(-1)?.music).toBeCloseTo(0.8);
    expect(byId('music')?.getAttribute('aria-valuetext')).toBe('80%');
  });

  it('picks a graphics tier, once', () => {
    const { qualities } = mount(SETTINGS);
    byId('quality-low')?.click();
    byId('quality-low')?.click();
    expect(qualities).toEqual(['low']);
    expect(byId('quality-low')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('quality-auto')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('offers Controls on a keyboard screen and the touch buttons on a touch one', () => {
    mount(SETTINGS);
    expect(byId('controls')).not.toBeNull();
    expect(byId('touch-size')).toBeNull();
    root.remove();
    mount(SETTINGS, { touch: true });
    expect(byId('controls')).toBeNull();
    expect(words('.menu-slider .menu-label')).toEqual(['Music', 'Sound effects', 'Button size', 'Button opacity']);
  });

  it('returns focus to the shelf it was opened from', () => {
    const { menu } = mount(TITLE);
    menu.show({ kind: 'settings', from: 'title' });
    menu.show(TITLE);
    expect(focused()).toBe('settings');
  });
});

describe('leaving a menu for play', () => {
  it('draws nothing while playing', () => {
    const { menu } = mount(TITLE);
    menu.show({ kind: 'playing' });
    expect(root.querySelector('#menu')?.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector('.menu-shelf')).toBeNull();
  });
});
