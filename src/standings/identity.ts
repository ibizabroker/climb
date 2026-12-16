import type { PlayerKey, PlayerName } from './contract.js';

export const NAME_MIN = 3;
export const NAME_MAX = 16;
/** The most a player can type, in UTF-16 code units: checked before anything else reads the name, so its size is bounded. */
export const NAME_MAX_TYPED = 64;
/** The most a name can hold once normalised, in code units: NFKC can turn one character into many. */
const NAME_MAX_UNITS = NAME_MAX * 4;

const NAME_CHARS = /^[\p{L}\p{M}\p{N} _-]+$/u;
const HIDDEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const LONE_MARK = /(?:^|[ _-])\p{M}/u;
const MARK_STACK = /\p{M}{5}/u;

/** NFKC, except Korean letters typed alone (ㅋㅋㅋ), which NFKC would join into one syllable. */
const normalized = (text: string): string => text.replace(/[^\u3131-\u318E]+/g, (part) => part.normalize('NFKC'));

/** Why the board refuses a name, one reason for each rule, in the order they are checked. */
export type NameFault =
  | 'too-long'
  | 'too-short'
  | 'hidden'
  | 'characters'
  | 'no-letter'
  | 'lone-mark'
  | 'marks';

export type NameCheck = { readonly ok: true; readonly name: PlayerName } | { readonly ok: false; readonly fault: NameFault };

const refuse = (fault: NameFault): NameCheck => ({ ok: false, fault });

/**
 * What a player counts as one character: a letter with its marks is one, so a short name in Kannada is not cut short.
 * Without `Intl.Segmenter` each code point counts. Where the browser and the server count differently, the server decides.
 */
const seen = (text: string): number =>
  typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter().segment(text)].length : [...text].length;

/**
 * Checks a name as the board will show it. NFKC folds width and compatibility forms, the ends are trimmed, and a run
 * of spaces is one space. Korean letters typed alone (ㅋㅋㅋ) are kept as typed: NFKC would join them into one. The rules, in the order they are checked, so a name that breaks several hears of the first:
 * 1. at most 64 code units as typed, and 64 once normalised (too-long);
 * 2. not empty (too-short);
 * 3. no hidden or control character, the joiners some Indic scripts use among them (hidden);
 * 4. only letters, marks, numbers, space, `-` and `_` (characters);
 * 5. a letter or number somewhere (no-letter);
 * 6. 3 to 16 characters as seen (too-short, too-long);
 * 7. no mark at the start or on a space, `-` or `_` (lone-mark);
 * 8. at most 4 marks in a row, which full Hebrew pointing needs (marks).
 */
export function checkName(raw: string): NameCheck {
  if (raw.length > NAME_MAX_TYPED) return refuse('too-long');
  const name = normalized(raw).trim().replace(/ +/g, ' ');
  if (name.length > NAME_MAX_UNITS) return refuse('too-long');
  if (name === '') return refuse('too-short');
  if (HIDDEN.test(name)) return refuse('hidden');
  if (!NAME_CHARS.test(name)) return refuse('characters');
  if (!/[\p{L}\p{N}]/u.test(name)) return refuse('no-letter');
  const length = seen(name);
  if (length < NAME_MIN) return refuse('too-short');
  if (length > NAME_MAX) return refuse('too-long');
  if (LONE_MARK.test(name)) return refuse('lone-mark');
  if (MARK_STACK.test(name)) return refuse('marks');
  return { ok: true, name: name as PlayerName };
}

/** A name as the board shows it, or null for one the board refuses. */
export function parseName(raw: string): PlayerName | null {
  const check = checkName(raw);
  return check.ok ? check.name : null;
}

/**
 * Two names with one key are the same name, and the board holds one of them. Case, width, spaces, `-` and `_` do not
 * tell names apart, so "Mossy Rock", "MossyRock" and "mossy_rock" are one. Every other difference in characters does:
 * Bıll is not Bill, and ㅎㅏㅎㅏ is not 하하. Greek ς is σ, which lowercasing picks by where the letter sits in a word.
 */
export const nameKey = (name: PlayerName): string =>
  normalized(name.toLowerCase()).replace(/[ _-]/g, '').replace(/ς/g, 'σ');

/** Crockford's base 32: no I, L, O or U, so a code read aloud or typed by hand has no lookalikes. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const KEY = new RegExp(`^UMBO-[${ALPHABET}]{4}-[${ALPHABET}]{4}$`);

/**
 * The secret that owns a name, made in the browser before its first submission. It is also the "keep my name" code:
 * the player reads it off one device and types it into another. 40 random bits.
 */
export function newPlayerKey(random: Uint8Array = crypto.getRandomValues(new Uint8Array(8))): PlayerKey {
  const chars = [...random.subarray(0, 8)].map((byte) => ALPHABET[byte & 31]);
  return `UMBO-${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}` as PlayerKey;
}

/** Reads a key as a player types it: any case, with or without the dashes and `UMBO`, and O, I and L for 0, 1 and 1. */
export function parsePlayerKey(raw: string): PlayerKey | null {
  const typed = raw.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^UMBO/, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  const key = `UMBO-${typed.slice(0, 4)}-${typed.slice(4)}`;
  return KEY.test(key) ? (key as PlayerKey) : null;
}
