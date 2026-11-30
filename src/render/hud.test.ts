import { describe, expect, it } from 'vitest';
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
    [-5, '0:00.0'],
  ])('reads %i steps as %s', (steps, text) => {
    expect(timerText(steps)).toBe(text);
  });
});
