import { describe, expect, it } from 'vitest';
import { createVoicePool, type Voice } from './voices';

function voice(endsAt: number, stopped: number[] = [], id = 0): Voice {
  return { endsAt, stop: () => void stopped.push(id) };
}

describe('createVoicePool', () => {
  it('never holds more than its cap when many cues arrive at once', () => {
    const pool = createVoicePool(15);
    for (let i = 0; i < 100; i++) pool.start(voice(10, [], i), 0);
    expect(pool.size(0)).toBe(15);
  });

  it('stops the oldest voice to make room', () => {
    const stopped: number[] = [];
    const pool = createVoicePool(3);
    for (let i = 0; i < 5; i++) pool.start(voice(10, stopped, i), 0);
    expect(stopped).toEqual([0, 1]);
  });

  it('frees the slot of a voice that has ended without stopping it', () => {
    const stopped: number[] = [];
    const pool = createVoicePool(2);
    pool.start(voice(1, stopped, 0), 0);
    pool.start(voice(10, stopped, 1), 0);
    pool.start(voice(10, stopped, 2), 2);
    expect(stopped).toEqual([]);
    expect(pool.size(2)).toBe(2);
    expect(pool.size(11)).toBe(0);
  });
});
