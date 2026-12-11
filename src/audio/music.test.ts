import { describe, expect, it } from 'vitest';
import { BIOME_1 } from '../level/biome-1';
import { BIOME_2 } from '../level/biome-2';
import { worldOf } from '../sim/world';
import { FADE_SECONDS, KEYS, MODES, musicKeyAt, notesIn, retune, ROOT, SCALE, soundingAt, STREAMS, SLICE_SECONDS, type MusicKey } from './music';

const MUSIC_KEYS = Object.keys(KEYS) as MusicKey[];
const SEED = 7;

function play(key: MusicKey, seconds: number, seed = SEED) {
  const notes = [];
  for (let t = 0; t < seconds; t += SLICE_SECONDS) notes.push(...notesIn(t, KEYS[key], MODES[key], seed));
  return notes;
}

describe('notesIn', () => {
  it('gives the same notes for the same seed and time, and different ones for another seed', () => {
    expect(notesIn(41.3, KEYS.gauntlet, SCALE, SEED)).toEqual(notesIn(41.3, KEYS.gauntlet, SCALE, SEED));
    expect(play('climb', 60, 1)).not.toEqual(play('climb', 60, 2));
  });

  it("keeps every note in its key's mode above the root, and Biome 1's keys in the minor pentatonic", () => {
    for (const key of MUSIC_KEYS) {
      for (const note of play(key, 300)) {
        expect(note.midi).toBeGreaterThanOrEqual(ROOT);
        expect(MODES[key]).toContain((note.midi - ROOT) % 12);
      }
    }
    for (const key of ['floor', 'climb', 'gauntlet', 'crown'] as const) expect(MODES[key]).toBe(SCALE);
  });

  it('never schedules more than 4 wandering notes, or 12 with the beat, in any 200 ms window, aligned or not', () => {
    for (const key of MUSIC_KEYS) {
      const most = KEYS[key].some((id) => 'line' in STREAMS[id]) ? 12 : 4;
      for (let t = 0; t < 300; t += 0.037) expect(notesIn(t, KEYS[key], MODES[key], SEED).length).toBeLessThanOrEqual(most);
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

  it("keeps Biome 1 free of a beat, starts one in Biome 2, and grows busier all the way to Biome 3's crown", () => {
    const beats = (key: MusicKey) => play(key, 120).filter((note) => 'line' in STREAMS[note.stream]).length;
    for (const key of ['floor', 'climb', 'gauntlet', 'crown'] as const) expect(beats(key)).toBe(0);
    for (const climb of [['shore', 'sea', 'vault', 'ember'], ['sea', 'skin', 'folds', 'storm', 'thin', 'cap'], ['ember', 'storm']] as const) {
      climb.slice(1).forEach((key, i) => expect(beats(key), key).toBeGreaterThan(beats(climb[i]!)));
    }
  });

  it('plays a line on its beat for as long as it runs', () => {
    const kicks = play('storm', 60).filter(({ stream }) => stream === 'kick3');
    expect(kicks).toHaveLength(128);
    expect(new Set(kicks.map(({ at }) => at)).size).toBe(128);
  });
});

describe('retune', () => {
  const streamsOf = (key: MusicKey, from: number, to: number, ends = retune(key, null, 0)) => {
    const heard = new Set<string>();
    for (let t = from; t < to; t += SLICE_SECONDS) for (const note of notesIn(t, soundingAt(ends, t), MODES[key], SEED)) heard.add(note.stream);
    return heard;
  };

  it('keeps the outgoing streams playing for the whole fade, then stops them', () => {
    const ends = retune('crown', retune('gauntlet', null, 0), 30);
    expect(streamsOf('crown', 30, 30 + FADE_SECONDS, ends)).toEqual(new Set(KEYS.gauntlet));
    expect(streamsOf('crown', 30 + FADE_SECONDS, 60, ends).size).toBe(0);
  });

  it('starts only the new key on a first tune and keeps a stream that both keys share', () => {
    expect(soundingAt(retune('floor', null, 0), 0)).toEqual(KEYS.floor);
    const ends = retune('gauntlet', retune('climb', null, 0), 10);
    expect(soundingAt(ends, 10 + FADE_SECONDS + 1).sort()).toEqual([...KEYS.gauntlet].sort());
  });

  it('does not restart the fade of a stream already leaving when the key changes again', () => {
    const ends = retune('crown', retune('floor', retune('climb', null, 0), 10), 12);
    expect(soundingAt(ends, 14.1)).not.toContain('high');
    expect(soundingAt(ends, 13.9)).toContain('high');
  });
});

describe('musicKeyAt', () => {
  const { sections } = worldOf(...BIOME_1).entities;

  it("follows Biome 1's sections from the floor to the crown", () => {
    expect(musicKeyAt(sections, 5, null)).toBe('floor');
    expect(musicKeyAt(sections, 200, null)).toBe('climb');
    expect(musicKeyAt(sections, 600, null)).toBe('gauntlet');
    expect(musicKeyAt(sections, 826, null)).toBe('crown');
  });

  it('holds the key while the player hops on a seam and changes it once they are clear of it', () => {
    const seam = sections[1]!.bottom;
    let key: MusicKey = 'floor';
    for (const y of [seam + 1, seam - 1, seam + 1.5, seam - 0.5, seam + 1]) {
      key = musicKeyAt(sections, y, key);
      expect(key).toBe('floor');
    }
    key = musicKeyAt(sections, seam + 2.5, key);
    expect(key).toBe('climb');
    for (const y of [seam - 1, seam + 1, seam - 1.5]) {
      key = musicKeyAt(sections, y, key);
      expect(key).toBe('climb');
    }
    expect(musicKeyAt(sections, seam - 2.5, key)).toBe('floor');
  });

  it('follows a respawn far from the held key at once', () => {
    expect(musicKeyAt(sections, 5, 'gauntlet')).toBe('floor');
  });

  it('plays the climb in a world with no sections or an unnamed one', () => {
    expect(musicKeyAt([], 10, null)).toBe('climb');
    expect(musicKeyAt([{ id: 'test-tower', bottom: 0, top: 250 }], 10, null)).toBe('climb');
  });

  it("gives each of Biome 2's light bands its own key, and the calm climb past the ember's finale to the gate", () => {
    const biome2 = worldOf(...BIOME_2).entities.sections;
    const heard = [5, 140, 200, 330, 400, 600, 715, 730, 855, 870, 898].map((y) => [y, musicKeyAt(biome2, y, null)]);
    expect(heard).toEqual([
      [5, 'shore'],
      [140, 'shore'],
      [200, 'sea'],
      [330, 'sea'],
      [400, 'vault'],
      [600, 'vault'],
      [715, 'vault'],
      [730, 'ember'],
      [855, 'ember'],
      [870, 'gate'],
      [898, 'gate'],
    ]);
  });
});
