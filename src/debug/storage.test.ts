import { describe, expect, it } from 'vitest';
import { parseStoredTouch, parseStoredTuning } from './storage';
import { DEFAULT_TOUCH_SETTINGS } from '../input/touch';
import { DEFAULT_TUNING } from '../sim/tuning';

describe('parseStoredTuning', () => {
  it('returns defaults when nothing is stored', () => {
    expect(parseStoredTuning(null)).toEqual(DEFAULT_TUNING);
  });

  it('loads every valid field and defaults the corrupt one', () => {
    const stored = JSON.stringify({ ...DEFAULT_TUNING, gravity: 60, runSpeed: 'fast', coyoteMs: 150 });
    expect(parseStoredTuning(stored)).toEqual({
      ...DEFAULT_TUNING,
      gravity: 60,
      coyoteMs: 150,
    });
  });

  it('defaults a missing field and non-finite numbers', () => {
    const stored = '{"gravity":1e999,"jumpVelocity":22}';
    expect(parseStoredTuning(stored)).toEqual({ ...DEFAULT_TUNING, jumpVelocity: 22 });
  });

  it.each(['not json', '[1,2]', '42', 'null', '"x"'])('defaults everything for %s', (raw) => {
    expect(parseStoredTuning(raw)).toEqual(DEFAULT_TUNING);
  });

  it('ignores unknown keys', () => {
    expect(parseStoredTuning('{"bogus":1}')).toEqual(DEFAULT_TUNING);
  });

  it.each([
    ['gravity', 0],
    ['gravity', -48],
    ['maxFallSpeed', -5],
    ['runSpeed', 1e9],
    ['coyoteMs', 1e12],
  ] as const)('falls back for %s = %s, outside the panel range', (key, value) => {
    expect(parseStoredTuning(JSON.stringify({ [key]: value }))[key]).toBe(DEFAULT_TUNING[key]);
  });

  it('keeps a value at the edge of its range', () => {
    expect(parseStoredTuning('{"coyoteMs":300,"airControl":0}')).toEqual({
      ...DEFAULT_TUNING,
      coyoteMs: 300,
      airControl: 0,
    });
  });
});

describe('parseStoredTouch', () => {
  it('returns defaults when nothing is stored or the value is corrupt', () => {
    expect(parseStoredTouch(null)).toEqual(DEFAULT_TOUCH_SETTINGS);
    expect(parseStoredTouch('not json')).toEqual(DEFAULT_TOUCH_SETTINGS);
  });

  it('keeps a valid field and defaults an out-of-range one', () => {
    expect(parseStoredTouch('{"scale":1.5,"opacity":7}')).toEqual({
      scale: 1.5,
      opacity: DEFAULT_TOUCH_SETTINGS.opacity,
    });
  });
});
