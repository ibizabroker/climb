import type { PlayerKey, PlayerName } from './contract.js';

export const NAME_MIN = 3;
export const NAME_MAX = 16;

/** Letters with their marks, numbers, space, `-` and `_`. */
const NAME = /^[\p{L}\p{M}\p{N} _-]+$/u;

/**
 * A name as the board shows it, or null for one the board refuses. Lookalike forms fold to one with NFKC, the ends
 * are trimmed, and a run of spaces is one space. The length is 3 to 16 characters after that.
 */
export function parseName(raw: string): PlayerName | null {
  const name = raw.normalize('NFKC').trim().replace(/ +/g, ' ');
  const length = [...name].length;
  return length >= NAME_MIN && length <= NAME_MAX && NAME.test(name) ? (name as PlayerName) : null;
}

/** Two names with one key are the same name: the board holds one of them. */
export const nameKey = (name: PlayerName): string => name.toUpperCase().toLowerCase().normalize('NFKC');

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
