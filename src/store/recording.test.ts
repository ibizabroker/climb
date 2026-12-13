import { describe, expect, it } from 'vitest';
import { parseRecording, type Recording } from './recording';

const recording: Recording = {
  chain: { mode: 'normal', first: [[30, 1, 0, 0, 0, 0], [1, 0, 1, 1, 0, 0]], rest: [{ link: 'gate', frames: [] }, { link: 'continue', frames: [[4, -1, 0, 0, 1, 1]] }] },
  world: 'biome-2',
  steps: 812,
  finished: false,
  deaths: 3,
  collectibles: 7,
};
const stored = (over: Record<string, unknown>) => JSON.stringify({ version: 1, ...recording, ...over });

describe('the stored recording', () => {
  it('reads back what was written', () => {
    expect(parseRecording(stored({}))).toEqual(recording);
  });

  it('reads nothing it did not write', () => {
    for (const bad of [null, '{', '7', 'null', stored({ version: 2 }), stored({ world: 'nowhere' }), stored({ steps: -1 }), stored({ finished: 'no' }), stored({ deaths: 1.5 })]) {
      expect(parseRecording(bad)).toBeNull();
    }
  });

  it('reads no chain with a broken row or link', () => {
    const chain = recording.chain;
    for (const broken of [
      { ...chain, mode: 'easy' },
      { ...chain, first: [[0, 1, 0, 0, 0, 0]] },
      { ...chain, first: [[3, 2, 0, 0, 0, 0]] },
      { ...chain, first: [[3, 1, 0, 0, 0]] },
      { ...chain, rest: [{ link: 'teleport', frames: [] }] },
      { ...chain, rest: [{ link: 'gate' }] },
    ]) {
      expect(parseRecording(stored({ chain: broken }))).toBeNull();
    }
  });
});
