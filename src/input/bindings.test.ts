import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  DEFAULT_BINDINGS,
  buttonFor,
  holderOf,
  isBindable,
  keyCapText,
  parseBindings,
  pausesWith,
  rebind,
  type Bindings,
} from './bindings';

const keysOf = (bindings: Bindings) => ACTIONS.flatMap((action) => bindings[action]).filter((key) => key !== null);

describe('DEFAULT_BINDINGS', () => {
  it('keeps every key the game has always had and shares none', () => {
    expect(new Set(keysOf(DEFAULT_BINDINGS)).size).toBe(keysOf(DEFAULT_BINDINGS).length);
    for (const code of ['Space', 'ArrowUp', 'KeyW', 'KeyZ']) expect(buttonFor(DEFAULT_BINDINGS, code)).toBe('jump');
    for (const code of ['ArrowLeft', 'KeyA']) expect(buttonFor(DEFAULT_BINDINGS, code)).toBe('left');
    for (const code of ['ArrowRight', 'KeyD']) expect(buttonFor(DEFAULT_BINDINGS, code)).toBe('right');
    expect(buttonFor(DEFAULT_BINDINGS, 'KeyX')).toBe('dash');
    expect(DEFAULT_BINDINGS.pause).toEqual(['KeyP']);
    expect(buttonFor(DEFAULT_BINDINGS, 'KeyP')).toBeUndefined();
  });
});

describe('parseBindings', () => {
  it.each([undefined, null, 'x', 7, [], {}])('defaults everything for %j', (value) => {
    expect(parseBindings(value)).toEqual(DEFAULT_BINDINGS);
  });

  it('keeps valid actions and defaults the corrupt ones', () => {
    const parsed = parseBindings({ jump: ['KeyJ'], left: 'KeyQ', dash: ['Enter'], right: [3, 'KeyD'], pause: ['KeyP', 'KeyP'], run: ['KeyR'] });
    expect(parsed).toEqual({ ...DEFAULT_BINDINGS, jump: ['KeyJ'] });
  });

  it('defaults an action left with no keys, except pause, which Escape covers', () => {
    expect(parseBindings({ jump: [], pause: [] })).toEqual({ ...DEFAULT_BINDINGS, pause: [] });
  });

  it('defaults every action when two share a key', () => {
    expect(parseBindings({ jump: ['KeyJ'], dash: ['KeyJ'] })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ jump: ['KeyA'] })).toEqual(DEFAULT_BINDINGS);
  });

  it('holds up to four keys, and rejects a fifth and keys the menus keep', () => {
    expect(parseBindings({ jump: ['KeyJ', 'KeyK', 'KeyL', 'KeyM'] }).jump).toEqual(['KeyJ', 'KeyK', 'KeyL', 'KeyM']);
    expect(parseBindings({ jump: ['KeyJ', 'KeyK', 'KeyL', 'KeyM', 'KeyN'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
    expect(parseBindings({ jump: ['Escape'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
    expect(parseBindings({ jump: ['Enter', 'KeyJ'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
  });

  it('rejects a code carrying markup, so a key cap never has to escape it', () => {
    const markup = '<img src=x onerror=alert(1)>';
    expect(parseBindings({ jump: [markup] })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ dash: ['KeyX', '"><b>'] }).dash).toEqual(DEFAULT_BINDINGS.dash);
    expect(isBindable(markup)).toBe(false);
    expect(isBindable('Key X')).toBe(false);
  });

  it('survives a round trip through JSON', () => {
    const custom = rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyJ');
    expect(parseBindings(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
  });
});

describe('rebind', () => {
  it('puts a free key in a slot, or adds it after the last key', () => {
    expect(rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyC').dash).toEqual(['KeyX', 'KeyC']);
    expect(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyJ').jump).toEqual(['KeyJ', 'ArrowUp', 'KeyW', 'KeyZ']);
  });

  it('refuses a fifth key and a slot beyond the next free one', () => {
    expect(rebind(DEFAULT_BINDINGS, 'jump', 4, 'KeyJ')).toBe(DEFAULT_BINDINGS);
    expect(rebind(DEFAULT_BINDINGS, 'dash', 2, 'KeyJ')).toBe(DEFAULT_BINDINGS);
  });

  it('swaps with the action that held the key', () => {
    const next = rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyX');
    expect(next.jump).toEqual(['KeyX', 'ArrowUp', 'KeyW', 'KeyZ']);
    expect(next.dash).toEqual(['Space']);
    expect(new Set(keysOf(next)).size).toBe(keysOf(next).length);
  });

  it('swaps two slots of one action', () => {
    expect(rebind(DEFAULT_BINDINGS, 'jump', 0, 'ArrowUp').jump).toEqual(['ArrowUp', 'Space', 'KeyW', 'KeyZ']);
  });

  it('moves a key from another action into a free slot', () => {
    const next = rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyZ');
    expect(next.dash).toEqual(['KeyX', 'KeyZ']);
    expect(next.jump).toEqual(['Space', 'ArrowUp', 'KeyW']);
    expect(rebind(DEFAULT_BINDINGS, 'pause', 1, 'KeyX').dash).toEqual(DEFAULT_BINDINGS.dash);
  });

  it('refuses a rebind that would leave an action with no key', () => {
    const lone = parseBindings({ jump: ['KeyJ'] });
    expect(rebind(lone, 'dash', 1, 'KeyJ')).toBe(lone);
  });

  it('lets pause lose its key, since Escape always pauses', () => {
    const next = rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyP');
    expect(next.pause).toEqual([]);
    expect(pausesWith(next, 'Escape')).toBe(true);
  });

  it('leaves bindings alone for a reserved key or the same key', () => {
    for (const code of ['Escape', 'Enter', 'Tab', 'ShiftLeft', 'Backquote', 'Space']) {
      expect(rebind(DEFAULT_BINDINGS, 'jump', 0, code)).toBe(DEFAULT_BINDINGS);
    }
  });

  it('never mutates its input', () => {
    const before = JSON.stringify(DEFAULT_BINDINGS);
    rebind(DEFAULT_BINDINGS, 'left', 0, 'KeyQ');
    rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyZ');
    expect(JSON.stringify(DEFAULT_BINDINGS)).toBe(before);
  });
});

describe('holderOf', () => {
  it('names the action that holds a key', () => {
    expect(holderOf(DEFAULT_BINDINGS, 'KeyZ')).toBe('jump');
    expect(holderOf(DEFAULT_BINDINGS, 'KeyQ')).toBeNull();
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
