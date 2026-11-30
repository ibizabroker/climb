import { describe, expect, it } from 'vitest';
import { parseReplay } from './replay-json';
import { IDLE_FRAME } from '../sim/types';
import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from '../sim/tuning';
import { TEST_ROOM } from '../sim/world';

const valid = {
  tuning: DEFAULT_TUNING,
  spawn: { x: 2.5, y: 3 },
  frames: [{ move: 1, jumpHeld: true, jumpPressed: true, dashHeld: true, dashPressed: false }],
};

describe('parseReplay', () => {
  it('round-trips a replay', () => {
    expect(parseReplay(JSON.stringify(valid), TEST_ROOM)).toEqual(valid);
  });

  it('reads a frame recorded before the dash existed as no dash', () => {
    const old = { ...valid, frames: [{ move: -1, jumpHeld: true, jumpPressed: false }] };
    expect(parseReplay(JSON.stringify(old), TEST_ROOM).frames).toEqual([
      { move: -1, jumpHeld: true, jumpPressed: false, dashHeld: false, dashPressed: false },
    ]);
  });

  it('rejects a dash field that is not a boolean', () => {
    const bad = { ...valid, frames: [IDLE_FRAME, { ...IDLE_FRAME, dashPressed: 1 }] };
    expect(() => parseReplay(JSON.stringify(bad), TEST_ROOM)).toThrow(/frame 1/);
  });

  it('rejects a missing tuning field', () => {
    const tuning = Object.fromEntries(
      Object.entries(DEFAULT_TUNING).filter(([key]) => key !== 'gravity'),
    );
    expect(() => parseReplay(JSON.stringify({ ...valid, tuning }), TEST_ROOM)).toThrow(/gravity/);
  });

  it('rejects a bad frame', () => {
    const bad = { ...valid, frames: [{ move: 2, jumpHeld: false, jumpPressed: false }] };
    expect(() => parseReplay(JSON.stringify(bad), TEST_ROOM)).toThrow(/frame 0/);
  });

  it('rejects a non-replay', () => {
    expect(() => parseReplay('[]', TEST_ROOM)).toThrow();
  });

  it.each([
    ['maxFallSpeed', -5],
    ['coyoteMs', 1e12],
    ['gravity', 0],
    ['runSpeed', 1e9],
  ] as const)('rejects tuning.%s = %s, outside the panel range', (key, value) => {
    const bad = { ...valid, tuning: { ...DEFAULT_TUNING, [key]: value } };
    expect(() => parseReplay(JSON.stringify(bad), TEST_ROOM)).toThrow(new RegExp(key));
  });

  it('accepts tuning at both ends of every panel range', () => {
    for (const edge of ['min', 'max'] as const) {
      const tuning = Object.fromEntries(
        Object.entries(TUNING_RANGES).map(([key, range]) => [key, range[edge]]),
      ) as unknown as Tuning;
      expect(() => parseReplay(JSON.stringify({ ...valid, tuning }), TEST_ROOM)).not.toThrow();
    }
  });

  it('rejects a spawn inside a solid', () => {
    const bad = { ...valid, spawn: { x: 2.5, y: 2 } };
    expect(() => parseReplay(JSON.stringify(bad), TEST_ROOM)).toThrow(/solid/);
  });

  it('accepts a spawn resting on a solid', () => {
    expect(() => parseReplay(JSON.stringify(valid), TEST_ROOM)).not.toThrow();
  });
});
