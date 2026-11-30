import { describe, expect, it } from 'vitest';
import { BIOME_1 } from '../level/biome-1';
import { worldOf } from '../sim/world';
import { KEYS, musicKeyAt, notesIn, ROOT, SCALE, STREAMS, WINDOW, type MusicKey } from './music';

const MUSIC_KEYS = Object.keys(KEYS) as MusicKey[];
const SEED = 7;

/** Every note from 0 to `seconds`, window by window, the way the player asks for them. */
function play(key: MusicKey, seconds: number, seed = SEED) {
  const notes = [];
  for (let t = 0; t < seconds; t += WINDOW) notes.push(...notesIn(t, key, seed));
  return notes;
}

describe('notesIn', () => {
  it('gives the same notes for the same seed and time, and different ones for another seed', () => {
    expect(notesIn(41.3, 'gauntlet', SEED)).toEqual(notesIn(41.3, 'gauntlet', SEED));
    expect(play('climb', 60, 1)).not.toEqual(play('climb', 60, 2));
  });

  it('keeps every note in the minor pentatonic above the root', () => {
    for (const key of MUSIC_KEYS) {
      for (const note of play(key, 300)) {
        expect(note.midi).toBeGreaterThanOrEqual(ROOT);
        expect(SCALE).toContain((note.midi - ROOT) % 12);
      }
    }
  });

  it('never schedules more than 4 notes in any 200 ms window, aligned or not', () => {
    for (const key of MUSIC_KEYS) {
      for (let t = 0; t < 300; t += 0.037) expect(notesIn(t, key, SEED).length).toBeLessThanOrEqual(4);
    }
  });

  it('hands each note to exactly one window', () => {
    const notes = play('gauntlet', 120);
    expect(new Set(notes.map((note) => `${note.stream}@${note.at}`)).size).toBe(notes.length);
  });

  it('spaces the floor plucks 1.5 to 4 seconds apart', () => {
    const times = play('floor', 300).map((note) => note.at);
    for (let i = 1; i < times.length; i++) {
      expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(1.5);
      expect(times[i]! - times[i - 1]!).toBeLessThanOrEqual(4);
    }
  });

  it('grows busier from the floor to the gauntlet, adds the bass only there, and leaves the crown to the pad', () => {
    const count = (key: MusicKey) => play(key, 120).length;
    expect(count('floor')).toBeLessThan(count('climb'));
    expect(count('climb')).toBeLessThan(count('gauntlet'));
    expect(play('climb', 120).some((note) => STREAMS[note.stream].part === 'bass')).toBe(false);
    expect(play('gauntlet', 120).some((note) => STREAMS[note.stream].part === 'bass')).toBe(true);
    expect(count('crown')).toBe(0);
  });
});

describe('musicKeyAt', () => {
  const { sections } = worldOf(...BIOME_1).entities;

  it("follows Biome 1's sections from the floor to the crown", () => {
    expect(musicKeyAt(sections, 5)).toBe('floor');
    expect(musicKeyAt(sections, 200)).toBe('climb');
    expect(musicKeyAt(sections, 600)).toBe('gauntlet');
    expect(musicKeyAt(sections, 690)).toBe('crown');
  });

  it('plays the climb in a world with no sections or an unnamed one', () => {
    expect(musicKeyAt([], 10)).toBe('climb');
    expect(musicKeyAt([{ id: 'test-tower', bottom: 0, top: 250 }], 10)).toBe('climb');
  });
});
