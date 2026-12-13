import { describe, expect, it } from 'vitest';
import { nameKey, newPlayerKey, parseName, parsePlayerKey } from './identity';

describe('a name', () => {
  it.each(['Umb', 'Stipe the 2nd', 'a-b_c', 'ಗೌಡ ಗೌಡ', '0123456789abcdef'])('takes %s', (raw) => {
    expect(parseName(raw)).toBe(raw);
  });

  it.each([
    ['two characters', 'ab'],
    ['seventeen characters', '0123456789abcdefg'],
    ['a full stop', 'a.b.c'],
    ['an emoji', 'abc🙂'],
    ['a line break', 'ab\ncd'],
    ['only spaces', '     '],
  ])('refuses %s', (_, raw) => {
    expect(parseName(raw)).toBeNull();
  });

  it('trims its ends and joins a run of spaces', () => {
    expect(parseName('  Umbo   the  Great ')).toBe('Umbo the Great');
  });

  it('is the same name in another case or in a lookalike form', () => {
    const plain = parseName('Umbo');
    const wide = parseName('ＵＭＢＯ');
    expect(plain && wide && nameKey(plain) === nameKey(wide)).toBe(true);
  });

  it('is another name with another letter', () => {
    const a = parseName('Umbo');
    const b = parseName('Umbi');
    expect(a && b && nameKey(a) === nameKey(b)).toBe(false);
  });
});

describe('a player key', () => {
  it('reads as a keep-my-name code', () => {
    expect(newPlayerKey(new Uint8Array([7, 23, 19, 2, 20, 9, 29, 15]))).toBe('UMBO-7QK2-M9XF');
  });

  it('reads back as itself', () => {
    const key = newPlayerKey();
    expect(parsePlayerKey(key)).toBe(key);
  });

  it.each(['umbo-7qk2-m9xf', '7QK2 M9XF', ' UMBO7QK2M9XF ', 'umbo-7qk2-m9xf\n'])('reads %j as a player typed it', (typed) => {
    expect(parsePlayerKey(typed)).toBe('UMBO-7QK2-M9XF');
  });

  it('reads O, I and L as the digits they look like', () => {
    expect(parsePlayerKey('UMBO-OIL0-1111')).toBe('UMBO-0110-1111');
  });

  it.each(['', 'UMBO-7QK2', 'UMBO-7QK2-M9XF-AAAA', 'UMBO-7QK2-M9XU'])('refuses %j', (typed) => {
    expect(parsePlayerKey(typed)).toBeNull();
  });
});
