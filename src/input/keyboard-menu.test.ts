// @vitest-environment happy-dom
import GUI from 'lil-gui';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDLE_FRAME } from '../sim/types';
import { DEFAULT_SETTINGS } from '../store/settings';
import { PLAYING } from '../ui/app';
import { createMockClient } from '../standings/mock-client';
import { createMenu } from '../ui/menu';
import { createStandingsScreens } from '../ui/standings/screens';
import { DEFAULT_BINDINGS } from './bindings';
import { createIntents, KEPT_THROUGH_MENUS, type Intents } from './intents';
import { bindKeyboard } from './keyboard';

const LATER = Number.MAX_SAFE_INTEGER;
let root: HTMLElement;
let intents: Intents;
let menu: ReturnType<typeof createMenu>;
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
  intents = createIntents();
  // main.ts binds the keyboard before it builds the menu.
  bindKeyboard(window, intents, () => DEFAULT_BINDINGS);
  menu = createMenu({ root, settings: DEFAULT_SETTINGS, dispatch: () => {}, hasSave: () => false, climb: () => ({ biome: 'Biome 1', mode: 'normal', lanterns: [], umbo: 0 }), sound: () => {}, onSettings: () => {}, onQuality: () => {} });
  menu.show({ kind: 'paused' });
});

afterEach(() => {
  for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
  vi.restoreAllMocks();
  root.remove();
});

const key = (type: 'keydown' | 'keyup', code: string) => {
  const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
};
/** What main.ts does when the menu resumes the climb. */
const resume = () => intents.releaseAll(0, KEPT_THROUGH_MENUS);

it('walks on resume with a direction pressed in the pause menu and still down', () => {
  expect(key('keydown', 'KeyA').defaultPrevented).toBe(true);
  resume();
  expect(intents.sampleFrame(LATER).move).toBe(-1);
  key('keyup', 'KeyA');
  expect(intents.sampleFrame(LATER).move).toBe(0);
});

it('does not jump on resume with a jump the pause menu took', () => {
  key('keydown', 'Space');
  resume();
  expect(intents.sampleFrame(LATER)).toMatchObject({ jumpPressed: false, jumpHeld: false });
});

it.each([
  ['a text input', () => document.createElement('input')],
  ['a textarea', () => document.createElement('textarea')],
  ['an editable element', () => Object.assign(document.createElement('div'), { contentEditable: 'true' })],
])('does not walk or jump while the player types into %s, as in the debug panel', (_, make) => {
  const field = make();
  // lil-gui stops a key in its fields from reaching the window, after the capture phase has run.
  field.addEventListener('keydown', (event) => event.stopPropagation());
  root.append(field);
  menu.show(PLAYING);
  for (const code of ['KeyA', 'KeyX']) {
    const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  }
  resume();
  expect(intents.sampleFrame(LATER)).toEqual(IDLE_FRAME);
});

it('walks with a key pressed while a debug-panel checkbox has focus, and stops when it comes up', () => {
  const gui = new GUI({ container: root });
  gui.add({ on: false }, 'on');
  const box = gui.domElement.querySelector('input[type=checkbox]');
  if (!box) throw new Error('lil-gui made no checkbox');
  menu.show(PLAYING);
  box.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true, cancelable: true }));
  expect(intents.sampleFrame(LATER).move).toBe(-1);
  box.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true, cancelable: true }));
  expect(intents.sampleFrame(LATER).move).toBe(0);
  gui.destroy();
});

it('gives the standings screens every key while they are open, so the title under them does not act', () => {
  menu.show(PLAYING);
  const screens = createStandingsScreens({ root, client: createMockClient(), sound: () => {} });
  const dispatched: unknown[] = [];
  const title = createMenu({ root, settings: DEFAULT_SETTINGS, dispatch: (action) => void dispatched.push(action), hasSave: () => false, climb: () => ({ biome: 'Biome 1', mode: 'normal', lanterns: [], umbo: 0 }), sound: () => {}, onSettings: () => {}, onQuality: () => {}, onStandings: screens.open });
  title.show({ kind: 'title' });
  key('keydown', 'ArrowDown');
  key('keydown', 'Enter');
  expect(dispatched).toEqual([]);
  expect(root.querySelector<HTMLElement>('#standings')?.hidden).toBe(false);
  key('keydown', 'Enter');
  expect(dispatched).toEqual([]);
  key('keydown', 'Escape');
  expect(root.querySelector<HTMLElement>('#standings')?.hidden).toBe(true);
  expect(dispatched).toEqual([]);
  key('keydown', 'ArrowDown');
  key('keydown', 'Enter');
  expect(dispatched).toEqual([{ kind: 'settings' }]);
});
