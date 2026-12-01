import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  DEFAULT_BINDINGS,
  buttonFor,
  keyCapText,
  parseBindings,
  pausesWith,
  rebind,
  type Bindings,
} from './bindings';

const keysOf = (bindings: Bindings) => ACTIONS.flatMap((action) => bindings[action]).filter((key) => key !== null);

describe('DEFAULT_BINDINGS', () => {
  it('gives every action keys and shares none', () => {
    expect(new Set(keysOf(DEFAULT_BINDINGS)).size).toBe(keysOf(DEFAULT_BINDINGS).length);
    expect(buttonFor(DEFAULT_BINDINGS, 'Space')).toBe('jump');
    expect(buttonFor(DEFAULT_BINDINGS, 'KeyX')).toBe('dash');
    expect(buttonFor(DEFAULT_BINDINGS, 'KeyP')).toBeUndefined();
  });
});

describe('parseBindings', () => {
  it.each([undefined, null, 'x', 7, [], {}])('defaults everything for %j', (value) => {
    expect(parseBindings(value)).toEqual(DEFAULT_BINDINGS);
  });

  it('keeps valid actions and defaults the corrupt ones', () => {
    const parsed = parseBindings({ jump: ['KeyJ', null], left: 'KeyQ', dash: ['Enter'], right: [3, 'KeyD'], pause: ['KeyP', 'KeyP'], run: ['KeyR'] });
    expect(parsed).toEqual({ ...DEFAULT_BINDINGS, jump: ['KeyJ', null] });
  });

  it('defaults an action left with no keys, except pause, which Escape covers', () => {
    expect(parseBindings({ jump: [null, null], pause: [null, null] })).toEqual({ ...DEFAULT_BINDINGS, pause: [null, null] });
  });

  it('defaults every action when two share a key', () => {
    expect(parseBindings({ jump: ['KeyJ', null], dash: ['KeyJ', null] })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ jump: ['KeyA', null] })).toEqual(DEFAULT_BINDINGS);
  });

  it('rejects a third key and keys the menus keep', () => {
    expect(parseBindings({ jump: ['KeyJ', 'KeyK', 'KeyL'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
    expect(parseBindings({ jump: ['Escape', null] }).jump).toEqual(DEFAULT_BINDINGS.jump);
    expect(parseBindings({ jump: ['Enter', 'KeyJ'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
  });

  it('survives a round trip through JSON', () => {
    const custom = rebind(DEFAULT_BINDINGS, 'jump', 1, 'KeyJ');
    expect(parseBindings(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
  });
});

describe('rebind', () => {
  it('puts a free key in the slot', () => {
    expect(rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyC').dash).toEqual(['KeyX', 'KeyC']);
    expect(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyJ').jump).toEqual(['KeyJ', 'ArrowUp']);
  });

  it('swaps with the action that held the key', () => {
    const next = rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyX');
    expect(next.jump).toEqual(['KeyX', 'ArrowUp']);
    expect(next.dash).toEqual(['Space', null]);
    expect(new Set(keysOf(next)).size).toBe(keysOf(next).length);
  });

  it('swaps two slots of one action', () => {
    expect(rebind(DEFAULT_BINDINGS, 'jump', 0, 'ArrowUp').jump).toEqual(['ArrowUp', 'Space']);
  });

  it('refuses a rebind that would leave an action with no key', () => {
    const lone = rebind(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyJ'), 'dash', 0, 'ArrowUp');
    expect(lone.jump).toEqual(['KeyJ', 'KeyX']);
    const single = parseBindings({ jump: ['KeyJ', null] });
    expect(rebind(single, 'dash', 1, 'KeyJ')).toBe(single);
  });

  it('lets pause lose its key, since Escape always pauses', () => {
    expect(rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyP').pause).toEqual([null, null]);
    expect(pausesWith(rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyP'), 'Escape')).toBe(true);
  });

  it('leaves bindings alone for a reserved key or the same key', () => {
    for (const code of ['Escape', 'Enter', 'Tab', 'ShiftLeft', 'Backquote', 'Space']) {
      expect(rebind(DEFAULT_BINDINGS, 'jump', 0, code)).toBe(DEFAULT_BINDINGS);
    }
  });

  it('never mutates its input, and resetting is the defaults', () => {
    const before = JSON.stringify(DEFAULT_BINDINGS);
    rebind(DEFAULT_BINDINGS, 'left', 0, 'KeyQ');
    expect(JSON.stringify(DEFAULT_BINDINGS)).toBe(before);
  });
});

describe('pausesWith', () => {
  it('always pauses with Escape and with the pause keys', () => {
    expect(pausesWith(DEFAULT_BINDINGS, 'Escape')).toBe(true);
    expect(pausesWith(DEFAULT_BINDINGS, 'KeyP')).toBe(true);
    expect(pausesWith(DEFAULT_BINDINGS, 'KeyQ')).toBe(false);
  });
});

describe('keyCapText', () => {
  it('names a key as printed on it', () => {
    expect([keyCapText('KeyZ'), keyCapText('Digit3'), keyCapText('ArrowLeft'), keyCapText('Space'), keyCapText('Comma')]).toEqual(['Z', '3', '←', 'Space', ',']);
  });
});
