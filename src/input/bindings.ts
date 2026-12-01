import { BUTTONS, type Button } from './intents';

export const ACTIONS = ['left', 'right', 'jump', 'dash', 'pause'] as const;
export type Action = (typeof ACTIONS)[number];

/** A `KeyboardEvent.code`, the key's place on the board and not the character it types. */
export type KeyCode = string;
/** The most keys one action holds. */
export const MAX_KEYS = 4;
type Keys = readonly KeyCode[];

/** Each action holds up to four keys. No key sits under two actions. */
export type Bindings = { readonly [A in Action]: Keys };

export const DEFAULT_BINDINGS: Bindings = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW', 'KeyZ'],
  dash: ['KeyX'],
  pause: ['KeyP'],
};

/** Escape always pauses and backs out, so no menu can lock the player in. */
export const PAUSE_ALWAYS: KeyCode = 'Escape';

/** Keys a menu or the page keeps for itself, and modifiers, which the game ignores when held with another key. */
const RESERVED = /^(Escape|Enter|NumpadEnter|Backquote|Tab|(Shift|Control|Alt|Meta|OS)(Left|Right))$/;

/** Letters and digits only, so a code from a hand-edited save can never carry markup. */
export const isBindable = (code: KeyCode): boolean => /^[A-Za-z0-9]{1,24}$/.test(code) && !RESERVED.test(code);

const BUTTON_ACTIONS: readonly Action[] = ['left', 'right', 'jump', 'dash'];

function parseKeys(value: unknown): Keys | null {
  if (!Array.isArray(value) || value.length > MAX_KEYS) return null;
  const keys: unknown[] = value;
  const valid = keys.every((key) => typeof key === 'string' && isBindable(key));
  return valid && new Set(keys).size === keys.length ? (keys as string[]) : null;
}

const hasEmptyAction = (bindings: Bindings): boolean => BUTTON_ACTIONS.some((action) => bindings[action].length === 0);

const hasSharedKey = (bindings: Bindings): boolean => {
  const keys = ACTIONS.flatMap((action) => bindings[action]);
  return new Set(keys).size !== keys.length;
};

/** A corrupt or missing action falls back to its default. Keys shared between actions mean the file was edited by hand, so every default returns. */
export function parseBindings(value: unknown): Bindings {
  const stored = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const parsed = Object.fromEntries(
    ACTIONS.map((action) => {
      const keys = parseKeys(stored[action]);
      return [action, keys && (action === 'pause' || keys.length > 0) ? keys : DEFAULT_BINDINGS[action]];
    }),
  ) as Bindings;
  return hasSharedKey(parsed) ? DEFAULT_BINDINGS : parsed;
}

/** The action that holds `code`, if any. */
export const holderOf = (bindings: Bindings, code: KeyCode): Action | null =>
  ACTIONS.find((action) => bindings[action].includes(code)) ?? null;

/**
 * Puts `code` in the action's slot, where the slot just past its last key adds one. A key another slot holds trades
 * places with the slot's old key, or, when the slot was empty, moves out of its old action. A rebind that would leave
 * a movement, jump or dash action with no key changes nothing.
 */
export function rebind(bindings: Bindings, action: Action, slot: number, code: KeyCode): Bindings {
  const old = bindings[action][slot];
  if (!isBindable(code) || old === code || slot > bindings[action].length || slot >= MAX_KEYS) return bindings;
  const next: { [A in Action]: KeyCode[] } = {
    left: [...bindings.left],
    right: [...bindings.right],
    jump: [...bindings.jump],
    dash: [...bindings.dash],
    pause: [...bindings.pause],
  };
  const holder = holderOf(bindings, code);
  if (holder) {
    const at = next[holder].indexOf(code);
    if (old === undefined) next[holder].splice(at, 1);
    else next[holder][at] = old;
  }
  if (old === undefined) next[action].push(code);
  else next[action][slot] = code;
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

const SPOKEN: Readonly<Record<string, string>> = {
  ArrowLeft: 'Left arrow',
  ArrowRight: 'Right arrow',
  ArrowUp: 'Up arrow',
  ArrowDown: 'Down arrow',
};

/** What a screen reader says for a key. */
export const keyName = (code: KeyCode): string => SPOKEN[code] ?? (code === 'Space' ? 'Space' : keyCapText(code));
