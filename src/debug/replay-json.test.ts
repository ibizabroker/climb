import { describe, expect, it } from 'vitest';
import { parseReplay } from './replay-json';
import { DEFAULT_TUNING } from '../sim/tuning';

const valid = {
  tuning: DEFAULT_TUNING,
  spawn: { x: 2.5, y: 3 },
  frames: [{ move: 1, jumpHeld: true, jumpPressed: true }],
};

describe('parseReplay', () => {
  it('round-trips a replay', () => {
    expect(parseReplay(JSON.stringify(valid))).toEqual(valid);
  });

  it('rejects a missing tuning field', () => {
    const tuning = Object.fromEntries(
      Object.entries(DEFAULT_TUNING).filter(([key]) => key !== 'gravity'),
    );
    expect(() => parseReplay(JSON.stringify({ ...valid, tuning }))).toThrow(/gravity/);
  });

  it('rejects a bad frame', () => {
    const bad = { ...valid, frames: [{ move: 2, jumpHeld: false, jumpPressed: false }] };
    expect(() => parseReplay(JSON.stringify(bad))).toThrow(/frame 0/);
  });

  it('rejects a non-replay', () => {
    expect(() => parseReplay('[]')).toThrow();
  });
});
