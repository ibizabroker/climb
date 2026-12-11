import { describe, expect, it } from 'vitest';
import { seedDotsHtml } from '../ui/cards';
import { timerText } from './hud';

describe('timerText', () => {
  it.each([
    [0, '0:00.0'],
    [11, '0:00.0'],
    [12, '0:00.1'],
    [7800, '1:05.0'],
    [7811, '1:05.0'],
    [7812, '1:05.1'],
    [72000, '10:00.0'],
    [431_999, '59:59.9'],
    [432_000, '1:00:00.0'],
    [1_359_852, '3:08:52.1'],
    [4_320_000, '10:00:00.0'],
    [-5, '0:00.0'],
  ])('reads %i steps as %s', (steps, text) => {
    expect(timerText(steps)).toBe(text);
  });
});

describe('seedDotsHtml', () => {
  const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

  it('draws one dot per seed in the world, filled for each one taken', () => {
    const html = seedDotsHtml([true, false, true, false, false, true, false, false, false, false]);
    expect(count(html, /<i /g)).toBe(10);
    expect(count(html, /taken/g)).toBe(3);
  });

  it('draws no dots for a world without seeds', () => {
    expect(seedDotsHtml([])).toBe('');
  });
});
