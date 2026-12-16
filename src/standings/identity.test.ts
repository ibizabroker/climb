import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkName, nameKey, newPlayerKey, parseName, parsePlayerKey } from './identity';

describe('a name', () => {
  it.each(['Umb', 'Stipe the 2nd', 'a-b_c', 'ಗೌಡ ಗೌಡ', '0123456789abcdef', '_Gamer_', '-abc-'])('takes %s', (raw) => {
    expect(parseName(raw)).toBe(raw);
  });

  it.each([
    ['two characters', 'ab', 'too-short'],
    ['seventeen characters', '0123456789abcdefg', 'too-long'],
    ['a full stop', 'a.b.c', 'characters'],
    ['an emoji', 'abc🙂', 'characters'],
    ['a line break', 'ab\ncd', 'hidden'],
    ['a zero-width space', 'ab\u200Bcd', 'hidden'],
    ['a zero-width joiner', 'ab\u200Dcd', 'hidden'],
    ['a soft hyphen', 'ab\u00ADcd', 'hidden'],
    ['a Hangul filler', 'ab\u3164cd', 'hidden'],
    ['only spaces', '     ', 'too-short'],
    ['only underscores', '___', 'no-letter'],
    ['dashes and a space', '- -', 'no-letter'],
    ['more than 64 code units as typed', 'abc' + ' '.repeat(62), 'too-long'],
    ['a few characters that hold thousands of code units', '\u1100'.repeat(5000) + 'ab', 'too-long'],
    ['characters that grow past 64 code units in NFKC', '\uFDFA'.repeat(4), 'too-long'],
    ['a lone mark', '\u0301abc', 'lone-mark'],
    ['a mark on a space', 'ab \u0301cd', 'lone-mark'],
    ['a mark on an underscore', 'ab_\u0301cd', 'lone-mark'],
    ['a stack of five marks on a letter', 'x\u0305\u0306\u0309\u030A\u030Bbc', 'marks'],
  ] as const)('refuses %s', (_, raw, fault) => {
    expect(checkName(raw)).toEqual({ ok: false, fault });
    expect(parseName(raw)).toBeNull();
  });

  it('names the first rule a name breaks, in the documented order', () => {
    expect(checkName('a\u200B!')).toEqual({ ok: false, fault: 'hidden' });
    expect(checkName('!\u0301')).toEqual({ ok: false, fault: 'characters' });
    expect(checkName('_\u0301')).toEqual({ ok: false, fault: 'no-letter' });
    expect(checkName('a\u0301')).toEqual({ ok: false, fault: 'too-short' });
    expect(checkName(' \u0301ab\u0305\u0306\u0309\u030A\u030B')).toEqual({ ok: false, fault: 'lone-mark' });
    expect(checkName('x\u0305\u0306\u0309\u030A\u030B M\u043E')).toEqual({ ok: false, fault: 'marks' });
  });

  it('takes Hebrew with full pointing: four marks on one letter', () => {
    expect(parseName('\u05E9\u05BC\u05C1\u05B8\u05BD\u05DC\u05D5\u05DD')).not.toBeNull();
  });

  it('counts what a player sees: marks do not make a name longer, and 16 letters with accents still fit', () => {
    expect(parseName('e\u0301'.repeat(16))).not.toBeNull();
    expect(checkName('e\u0301'.repeat(17))).toEqual({ ok: false, fault: 'too-long' });
    expect(parseName('\u0C95\u0CCD\u0CB7\u0CC6')).toBeNull();
    expect(checkName('\u0C95\u0CCD\u0CB7\u0CC6 \u0C97')).toMatchObject({ ok: true });
  });

  describe('without Intl.Segmenter', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('counts code points', () => {
      vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
      expect(parseName('x\u0301'.repeat(8))).not.toBeNull();
      expect(checkName('x\u0301'.repeat(9))).toEqual({ ok: false, fault: 'too-long' });
    });
  });

  it('takes a whole name in one other script, and one of those beside Latin', () => {
    expect(parseName('\u041C\u043E\u0441\u043A\u0432\u0430')).not.toBeNull();
    expect(parseName('Umbo \u0C97\u0CCC\u0CA1')).not.toBeNull();
  });

  it('trims its ends and joins a run of spaces', () => {
    expect(parseName('  Umbo   the  Great ')).toBe('Umbo the Great');
  });

  it('is the same name in another case or width', () => {
    const plain = parseName('Umbo');
    const wide = parseName('ＵＭＢＯ');
    expect(plain && wide && nameKey(plain) === nameKey(wide)).toBe(true);
  });

  it.each(['MossyRock', 'mossy rock', 'Mossy_Rock', 'mossy-rock', 'MOSSY  ROCK', '\uFF2D\uFF4F\uFF53\uFF53\uFF59 Rock'])(
    'is the same name as "Mossy Rock" written as %s',
    (raw) => {
      const a = parseName('Mossy Rock');
      const b = parseName(raw);
      expect(a && b && nameKey(a) === nameKey(b)).toBe(true);
    },
  );

  it.each(['\u0391\u03A3 \u0392\u0391', '\u03B1\u03C2_\u03B2\u03B1', '\u03B1\u03C3\u03B2\u03B1'])('is the same name as "ΑΣΒΑ" written as %s', (raw) => {
    const a = parseName('\u0391\u03A3\u0392\u0391');
    const b = parseName(raw);
    expect(a && b && nameKey(a) === nameKey(b)).toBe(true);
  });

  it('counts Korean letters typed alone one by one, and keeps them as typed', () => {
    expect(checkName('\u314B\u314B\u314B')).toEqual({ ok: true, name: '\u314B\u314B\u314B' });
    expect(checkName('\u314B\u314B')).toEqual({ ok: false, fault: 'too-short' });
    expect(checkName('\u314B'.repeat(17))).toEqual({ ok: false, fault: 'too-long' });
  });

  it.each([
    ['Umbo', 'Umbi'],
    ['Mili', 'Mill'],
    ['Bill', 'BiII'],
    ['Bob', 'B0b'],
    ['MOCC', '\u041C\u041E\u0421\u0421'],
    ['Jose', 'Jos\u00E9'],
    ['Bill', 'B\u0131ll'],
    ['Strasse', 'Stra\u00DFe'],
    ['\u314E\u314F\u314E\u314F\u314E\u314F', '\uD558\uD558\uD558'],
  ])('is another name with another character: %s and %s', (x, y) => {
    const a = parseName(x);
    const b = parseName(y);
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
