// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS, DEFAULT_BINDINGS } from '../input/bindings';
import { DEFAULT_SETTINGS, type Settings } from '../store/settings';
import type { AppAction } from './app';
import { createMenu, type Menu } from './menu';
import type { ClimbView } from './menu-model';

const CLIMB: ClimbView = { biome: 'Biome 1', mode: 'normal', lanterns: [], umbo: 0, quitSaves: false };

let root: HTMLElement;
let menu: Menu;
let dispatched: AppAction[];
let saved: Settings[];
let listeners: [string, EventListener, AddEventListenerOptions | boolean | undefined][];

beforeEach(() => {
  listeners = [];
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    listeners.push([type, listener as EventListener, options]);
    add(type, listener, options);
  });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  root = document.createElement('div');
  document.body.append(root);
  dispatched = [];
  saved = [];
  mount(DEFAULT_SETTINGS);
});

function mount(settings: Settings) {
  root.replaceChildren();
  menu = createMenu({
    root,
    settings,
    dispatch: (action) => void dispatched.push(action),
    continueView: () => null,
    climb: () => CLIMB,
    sound: () => {},
    onSettings: (settings) => void saved.push(settings),
    onQuality: () => {},
  });
  menu.show({ kind: 'controls', from: 'title', direct: false });
}

afterEach(() => {
  for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
  vi.restoreAllMocks();
  root.remove();
});

const press = (code: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { code, cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
};
const slot = (label: string) => root.querySelector<HTMLElement>(`#menu [aria-label="${label}"]`);
const bindings = () => saved.at(-1)?.bindings ?? DEFAULT_BINDINGS;
const said = () => root.querySelector('.menu-live')?.textContent;

/** Opens the slot by clicking it, the way a pointer does. */
const listenOn = (label: string) => {
  slot(label)?.click();
  expect(slot(label)?.getAttribute('aria-pressed')).toBe('true');
};

describe('the Controls screen', () => {
  it('labels every slot with its action and key, and offers no spare slot', () => {
    expect(slot('Jump: Space')).not.toBeNull();
    expect(slot('Jump: Up arrow')).not.toBeNull();
    expect(slot('Jump: W')).not.toBeNull();
    expect(slot('Jump: Z')).not.toBeNull();
    expect(slot('Dash: X')).not.toBeNull();
    expect(slot('Dash: J')).not.toBeNull();
    expect(root.querySelectorAll('#menu [aria-label$=": empty"]')).toHaveLength(0);
    expect(root.querySelectorAll('#menu .menu-key:not(.fixed)')).toHaveLength(ACTIONS.reduce((n, a) => n + DEFAULT_BINDINGS[a].length, 0));
  });

  it('builds key caps from text and a data attribute, never markup', () => {
    const cap = root.querySelector<HTMLElement>('.menu-keycap[data-code="Space"]');
    expect(cap?.textContent).toBe('Space');
    expect(root.querySelector('#menu .menu-key *:not(.menu-keycap)')).toBeNull();
  });
});

describe('capturing a key', () => {
  it('marks the waiting slot as pressed and announces it', () => {
    listenOn('Dash: J');
    expect(slot('Dash: X')?.getAttribute('aria-pressed')).toBe('false');
    expect(said()).toContain('Dash: press a key');
  });

  it('binds the next key in place and adds no slot', () => {
    listenOn('Dash: J');
    const event = press('KeyC');
    expect(event.defaultPrevented).toBe(true);
    expect(bindings().dash).toEqual(['KeyX', 'KeyC']);
    expect(slot('Dash: C')?.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelectorAll('#menu [aria-label^="Dash"]')).toHaveLength(2);
    expect(said()).toBe('Dash: C.');
  });

  it('cancels on Escape without rebinding or leaving the screen', () => {
    listenOn('Jump: Space');
    press('Escape');
    expect(saved).toEqual([]);
    expect(dispatched).toEqual([]);
    expect(slot('Jump: Space')?.getAttribute('aria-pressed')).toBe('false');
    expect(said()).toBe('Cancelled.');
  });

  it('ignores reserved keys and keeps waiting', () => {
    listenOn('Jump: Space');
    for (const code of ['Enter', 'Tab', 'ShiftLeft', 'Backquote']) press(code);
    expect(saved).toEqual([]);
    expect(slot('Jump: Space')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('ignores auto-repeat', () => {
    listenOn('Jump: Space');
    press('KeyK', { repeat: true });
    expect(saved).toEqual([]);
    expect(slot('Jump: Space')?.getAttribute('aria-pressed')).toBe('true');
    press('KeyK');
    expect(bindings().jump[0]).toBe('KeyK');
  });

  it('announces a swap', () => {
    listenOn('Jump: Space');
    press('KeyX');
    expect(bindings().dash).toEqual(['Space', 'KeyJ']);
    expect(said()).toBe('Jump: X. Dash now has Space.');
    listenOn('Dash: Space');
    press('KeyX');
    expect(said()).toBe('Dash: X. Jump now has Space.');
  });
});

describe('leaving the screen', () => {
  it('backs out with the pause key when no slot is waiting', () => {
    const event = press('KeyP');
    expect(event.defaultPrevented).toBe(true);
    expect(dispatched).toEqual([{ kind: 'back' }]);
  });

  it('takes the pause key as a binding while a slot waits', () => {
    listenOn('Dash: J');
    press('KeyP');
    expect(dispatched).toEqual([]);
    expect(bindings().pause).toEqual(['KeyJ']);
    expect(bindings().dash).toEqual(['KeyX', 'KeyP']);
  });

  it('resets every key to its default', () => {
    listenOn('Jump: Space');
    press('KeyK');
    expect(bindings().jump[0]).toBe('KeyK');
    slot('Reset controls')?.click();
    expect(bindings()).toEqual(DEFAULT_BINDINGS);
    expect(slot('Jump: Space')).not.toBeNull();
    expect(said()).toBe('Controls reset.');
  });
});
