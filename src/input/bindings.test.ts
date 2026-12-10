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
    for (const code of ['KeyX', 'KeyJ']) expect(buttonFor(DEFAULT_BINDINGS, code)).toBe('dash');
    expect(DEFAULT_BINDINGS.pause).toEqual(['KeyP']);
    expect(buttonFor(DEFAULT_BINDINGS, 'KeyP')).toBeUndefined();
  });
});

describe('parseBindings', () => {
  it.each([undefined, null, 'x', 7, [], {}])('defaults everything for %j', (value) => {
    expect(parseBindings(value)).toEqual(DEFAULT_BINDINGS);
  });

  it('keeps valid actions and defaults the corrupt ones', () => {
    const parsed = parseBindings({ jump: ['KeyK', 'ArrowUp', 'KeyW', 'KeyZ'], left: 'KeyQ', dash: ['Enter'], right: [3, 'KeyD'], pause: ['KeyP', 'KeyP'], run: ['KeyR'] });
    expect(parsed).toEqual({ ...DEFAULT_BINDINGS, jump: ['KeyK', 'ArrowUp', 'KeyW', 'KeyZ'] });
  });

  it('defaults an action left with too few keys, pause included', () => {
    expect(parseBindings({ jump: [], pause: [], dash: ['KeyX'] })).toEqual(DEFAULT_BINDINGS);
  });

  it('defaults every action when two share a key', () => {
    expect(parseBindings({ jump: ['KeyK'], dash: ['KeyK'] })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ jump: ['KeyA'] })).toEqual(DEFAULT_BINDINGS);
  });

  it('drops keys past an action\'s default count, so a save can never widen one', () => {
    expect(parseBindings({ jump: ['KeyK', 'KeyL', 'KeyM', 'KeyN'] }).jump).toEqual(['KeyK', 'KeyL', 'KeyM', 'KeyN']);
    expect(parseBindings({ jump: ['KeyK', 'KeyL', 'KeyM', 'KeyN', 'KeyB', 'KeyV'] }).jump).toEqual(['KeyK', 'KeyL', 'KeyM', 'KeyN']);
    expect(parseBindings({ dash: ['KeyX', 'KeyJ', 'KeyC', 'KeyV'] }).dash).toEqual(['KeyX', 'KeyJ']);
    expect(parseBindings({ pause: ['KeyP', 'KeyO'] }).pause).toEqual(['KeyP']);
    expect(parseBindings({ jump: ['Escape'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
    expect(parseBindings({ jump: ['Enter', 'KeyK', 'KeyL', 'KeyM'] }).jump).toEqual(DEFAULT_BINDINGS.jump);
  });

  it('rejects a code carrying markup, so a key cap never has to escape it', () => {
    const markup = '<img src=x onerror=alert(1)>';
    expect(parseBindings({ jump: [markup] })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ dash: ['KeyX', '"><b>'] }).dash).toEqual(DEFAULT_BINDINGS.dash);
    expect(isBindable(markup)).toBe(false);
    expect(isBindable('Key X')).toBe(false);
  });

  it('survives a round trip through JSON', () => {
    const custom = rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyK');
    expect(parseBindings(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
  });
});

describe('rebind', () => {
  it('puts a free key in a slot', () => {
    expect(rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyC').dash).toEqual(['KeyX', 'KeyC']);
    expect(rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyK').jump).toEqual(['KeyK', 'ArrowUp', 'KeyW', 'KeyZ']);
  });

  it('never adds a key: a slot past the last changes nothing', () => {
    expect(rebind(DEFAULT_BINDINGS, 'jump', 4, 'KeyK')).toBe(DEFAULT_BINDINGS);
    expect(rebind(DEFAULT_BINDINGS, 'dash', 2, 'KeyK')).toBe(DEFAULT_BINDINGS);
    expect(rebind(DEFAULT_BINDINGS, 'pause', 1, 'KeyK')).toBe(DEFAULT_BINDINGS);
  });

  it('swaps with the action that held the key', () => {
    const next = rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyX');
    expect(next.jump).toEqual(['KeyX', 'ArrowUp', 'KeyW', 'KeyZ']);
    expect(next.dash).toEqual(['Space', 'KeyJ']);
    expect(new Set(keysOf(next)).size).toBe(keysOf(next).length);
  });

  it('swaps two slots of one action', () => {
    expect(rebind(DEFAULT_BINDINGS, 'jump', 0, 'ArrowUp').jump).toEqual(['ArrowUp', 'Space', 'KeyW', 'KeyZ']);
  });

  it('keeps every action at its default key count through any rebind', () => {
    const next = rebind(rebind(DEFAULT_BINDINGS, 'dash', 1, 'KeyZ'), 'pause', 0, 'KeyD');
    for (const action of ACTIONS) expect(next[action]).toHaveLength(DEFAULT_BINDINGS[action].length);
    expect(new Set(keysOf(next)).size).toBe(keysOf(next).length);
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
