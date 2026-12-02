import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { script } from '../sim/testkit';
import { encodeFrames, MAX_REPLAY_STEPS, parseFrameRows, unpressableStep } from './replay-frames';

const frames = script({ steps: 300, move: 1 }, { steps: 40, move: 1, jump: true }, { steps: 2, dash: true }, { steps: 500, move: -1 });

describe('replay frame rows', () => {
  it('write one row per run of equal frames', () => {
    expect(encodeFrames(frames)).toEqual([
      [300, 1, 0, 0, 0, 0],
      [1, 1, 1, 1, 0, 0],
      [39, 1, 1, 0, 0, 0],
      [1, 0, 0, 0, 1, 1],
      [1, 0, 0, 0, 1, 0],
      [500, -1, 0, 0, 0, 0],
    ]);
    expect(encodeFrames([])).toEqual([]);
  });

  it('read back as the same frames, through JSON', () => {
    const rows: unknown = JSON.parse(JSON.stringify(encodeFrames(frames)));
    expect(parseFrameRows(rows)).toEqual(frames);
  });

  it('hold the 68-second tower clear in a fiftieth of its one-object-per-step file', () => {
    const text = readFileSync('scripts/replays/test-tower-clear.json', 'utf8');
    const clear = (JSON.parse(text) as { frames: { move: -1 | 0 | 1; jumpHeld: boolean; jumpPressed: boolean }[] }).frames;
    const rows = JSON.stringify(encodeFrames(clear.map((frame) => ({ ...frame, dashHeld: false, dashPressed: false }))));
    expect(rows.length * 50).toBeLessThan(text.length);
  });

  it.each([
    ['a row that is not an array', [{ steps: 1 }]],
    ['a short row', [[1, 0, 0, 0, 0]]],
    ['a row of no steps', [[0, 0, 0, 0, 0, 0]]],
    ['a fractional step count', [[1.5, 0, 0, 0, 0, 0]]],
    ['a move of 2', [[1, 2, 0, 0, 0, 0]]],
    ['a boolean flag', [[1, 0, true, 0, 0, 0]]],
  ])('reject %s, naming the row', (_, rows) => {
    expect(() => parseFrameRows([[3, 1, 0, 0, 0, 0], ...rows])).toThrow(/row 1/);
  });

  it('reject frames that are not a list, and a replay longer than two hours', () => {
    expect(() => parseFrameRows({})).toThrow(/not an array/);
    expect(() => parseFrameRows([[MAX_REPLAY_STEPS, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0]])).toThrow(/longer/);
  });
});

describe('unpressableStep', () => {
  it('passes frames a keyboard makes: each press after the key is up', () => {
    expect(unpressableStep(frames)).toBeNull();
    expect(unpressableStep(parseFrameRows([[1, 1, 1, 1, 0, 0], [8, 1, 1, 0, 0, 0], [1, -1, 0, 0, 0, 0], [1, -1, 1, 1, 0, 0]]))).toBeNull();
  });

  it('finds a jump pressed again while held, a held key with no press, and a press with the key up', () => {
    expect(unpressableStep(parseFrameRows([[1, 1, 1, 1, 0, 0], [9, 1, 1, 0, 0, 0], [1, -1, 1, 1, 0, 0]]))).toBe(10);
    expect(unpressableStep(parseFrameRows([[3, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1, 0]]))).toBe(3);
    expect(unpressableStep(parseFrameRows([[1, 0, 0, 1, 0, 0]]))).toBe(0);
  });
});
