import { describe, expect, it } from 'vitest';
import { parseStoredTuning } from './storage';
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
});
