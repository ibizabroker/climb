import { BUTTONS, type Button } from './intents';

export const ACTIONS = ['left', 'right', 'jump', 'dash', 'pause'] as const;
export type Action = (typeof ACTIONS)[number];

/** A `KeyboardEvent.code`, the key's place on the board and not the character it types. */
export type KeyCode = string;
export const SLOTS = [0, 1] as const;
export type Slot = (typeof SLOTS)[number];
type Keys = readonly [KeyCode | null, KeyCode | null];

/** Each action holds up to two keys. No key sits under two actions. */
export type Bindings = { readonly [A in Action]: Keys };

export const DEFAULT_BINDINGS: Bindings = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp'],
  dash: ['KeyX', null],
  pause: ['KeyP', null],
};

/** Escape always pauses and backs out, so no menu can lock the player in. */
export const PAUSE_ALWAYS: KeyCode = 'Escape';

/** Keys a menu or the page keeps for itself, and modifiers, which the game ignores when held with another key. */
const RESERVED = /^(Escape|Enter|NumpadEnter|Backquote|Tab|(Shift|Control|Alt|Meta|OS)(Left|Right))$/;

export const isBindable = (code: KeyCode): boolean => code.length > 0 && code.length <= 24 && !RESERVED.test(code);

const BUTTON_ACTIONS: readonly Action[] = ['left', 'right', 'jump', 'dash'];

function parseKeys(value: unknown): Keys | null {
  if (!Array.isArray(value) || value.length > SLOTS.length) return null;
  const keys = SLOTS.map((slot) => {
    const key: unknown = value[slot] ?? null;
    return key === null || (typeof key === 'string' && isBindable(key)) ? key : undefined;
  });
  const [a, b] = keys;
  if (a === undefined || b === undefined || (a !== null && a === b)) return null;
  return [a, b];
}

const hasEmptyAction = (bindings: Bindings): boolean =>
  BUTTON_ACTIONS.some((action) => bindings[action].every((key) => key === null));

const hasSharedKey = (bindings: Bindings): boolean => {
  const keys = ACTIONS.flatMap((action) => bindings[action]).filter((key) => key !== null);
  return new Set(keys).size !== keys.length;
};

/** A corrupt or missing action falls back to its default. Keys shared between actions mean the file was edited by hand, so every default returns. */
export function parseBindings(value: unknown): Bindings {
  const stored = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const parsed = Object.fromEntries(
    ACTIONS.map((action) => {
      const keys = parseKeys(stored[action]);
      return [action, keys && (action === 'pause' || keys.some((key) => key !== null)) ? keys : DEFAULT_BINDINGS[action]];
    }),
  ) as Bindings;
  return hasSharedKey(parsed) ? DEFAULT_BINDINGS : parsed;
}

function ownerOf(bindings: Bindings, code: KeyCode): { action: Action; slot: Slot } | null {
  for (const action of ACTIONS) {
    for (const slot of SLOTS) if (bindings[action][slot] === code) return { action, slot };
  }
  return null;
}

/**
 * Puts `code` in the slot. A key another slot holds trades places with the slot's old key, so no two actions share a key.
 * A rebind that would leave a movement, jump or dash action with no key changes nothing.
 */
export function rebind(bindings: Bindings, action: Action, slot: Slot, code: KeyCode): Bindings {
  const old = bindings[action][slot];
  if (!isBindable(code) || old === code) return bindings;
  const next: { [A in Action]: [KeyCode | null, KeyCode | null] } = {
    left: [...bindings.left],
    right: [...bindings.right],
    jump: [...bindings.jump],
    dash: [...bindings.dash],
    pause: [...bindings.pause],
  };
  const owner = ownerOf(bindings, code);
  if (owner) next[owner.action][owner.slot] = old;
  next[action][slot] = code;
  return hasEmptyAction(next) ? bindings : next;
}

export function buttonFor(bindings: Bindings, code: KeyCode): Button | undefined {
  return BUTTONS.find((button) => bindings[button].includes(code));
}

export const pausesWith = (bindings: Bindings, code: KeyCode): boolean =>
  code === PAUSE_ALWAYS || bindings.pause.includes(code);

const SYMBOLS: Readonly<Record<string, string>> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'Space',
  Escape: 'Esc',
  Backspace: '⌫',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

/** What a key cap shows: the key's name, as printed on the key. */
export function keyCapText(code: KeyCode): string {
  return SYMBOLS[code] ?? code.replace(/^(Key|Digit|Numpad)/, (prefix) => (prefix === 'Numpad' ? 'N' : ''));
}
