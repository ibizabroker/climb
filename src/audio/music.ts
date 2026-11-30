import { sectionAt, type Section } from '../level/entities';

/** The score's mood, keyed by where the player is. The crown leaves only the pad. */
export type MusicKey = 'floor' | 'climb' | 'gauntlet' | 'crown';

export type Part = 'pluck' | 'voice' | 'bass';

export interface Note {
  /** Seconds of music time. */
  readonly at: number;
  readonly stream: StreamId;
  readonly midi: number;
  /** 0..1. */
  readonly velocity: number;
}

/**
 * A loose clock: note `n` falls at `offset + n * period`, moved by up to `jitter` either way, so the gap between
 * two notes is `period ± 2 * jitter`. Each note's pitch is a scale degree inside `octaves`, above the root.
 */
interface Stream {
  readonly part: Part;
  readonly period: number;
  readonly jitter: number;
  readonly offset: number;
  readonly octaves: readonly [low: number, high: number];
  readonly velocity: number;
}

export const STREAMS = {
  /** Sparse and low, 1.5 to 4 seconds apart. */
  low: { part: 'pluck', period: 2.75, jitter: 0.625, offset: 1, octaves: [1, 2], velocity: 0.7 },
  /** A higher answer between the low notes. */
  high: { part: 'pluck', period: 3.1, jitter: 0.6, offset: 2.3, octaves: [2, 3], velocity: 0.5 },
  /** The second voice: long, slow notes. */
  voice: { part: 'voice', period: 5.5, jitter: 1, offset: 3.5, octaves: [1, 2], velocity: 0.6 },
  /** The gauntlet's faster plucks, against the pulse. */
  run: { part: 'pluck', period: 0.75, jitter: 0.06, offset: 0.375, octaves: [2, 3], velocity: 0.45 },
  /** The gauntlet's bass pulse, steady. */
  pulse: { part: 'bass', period: 0.75, jitter: 0, offset: 0.1, octaves: [0, 0], velocity: 0.8 },
} as const satisfies Record<string, Stream>;

export type StreamId = keyof typeof STREAMS;

export const KEYS: Readonly<Record<MusicKey, readonly StreamId[]>> = {
  floor: ['low'],
  climb: ['low', 'high', 'voice'],
  gauntlet: ['low', 'run', 'voice', 'pulse'],
  crown: [],
};

/** D2, the pad's note. Every note is a minor pentatonic degree above it. */
export const ROOT = 38;
export const SCALE = [0, 3, 5, 7, 10] as const;
/** The bass walks root, root, fifth, fourth. */
const PULSE_DEGREES = [0, 0, 7, 5] as const;
/** How far ahead the player schedules notes, in seconds. */
export const WINDOW = 0.2;

/** A uniform number in [0, 1) from three integers, the same on every machine. */
function hash(seed: number, stream: number, n: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(stream + 1, 0xc2b2ae35) ^ Math.imul(n + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function noteOf(streamId: StreamId, id: number, n: number, seed: number): Note {
  const stream: Stream = STREAMS[streamId];
  const at = stream.offset + n * stream.period + (hash(seed, id, 2 * n) * 2 - 1) * stream.jitter;
  if (stream.part === 'bass') {
    const step = n % PULSE_DEGREES.length;
    return { at, stream: streamId, midi: ROOT + PULSE_DEGREES[step]!, velocity: step === 0 ? stream.velocity : stream.velocity * 0.7 };
  }
  const [low, high] = stream.octaves;
  const degrees = (high - low + 1) * SCALE.length;
  const degree = Math.floor(hash(seed, id, 2 * n + 1) * degrees);
  const midi = ROOT + 12 * (low + Math.floor(degree / SCALE.length)) + SCALE[degree % SCALE.length]!;
  return { at, stream: streamId, midi, velocity: stream.velocity };
}

/** The notes of `key` that fall in `[from, from + WINDOW)` of music time. The same arguments give the same notes. */
export function notesIn(from: number, key: MusicKey, seed: number): Note[] {
  const to = from + WINDOW;
  const notes: Note[] = [];
  for (const streamId of KEYS[key]) {
    const stream: Stream = STREAMS[streamId];
    const id = Object.keys(STREAMS).indexOf(streamId);
    const first = Math.max(0, Math.floor((from - stream.offset - stream.jitter) / stream.period));
    const last = Math.ceil((to - stream.offset + stream.jitter) / stream.period);
    for (let n = first; n <= last; n++) {
      const note = noteOf(streamId, id, n, seed);
      if (note.at >= from && note.at < to) notes.push(note);
    }
  }
  return notes.sort((a, b) => a.at - b.at);
}

/** Where a key starts, in tiles above its section's bottom. */
export interface MusicSpan {
  readonly from: number;
  readonly key: MusicKey;
}

/** Biome 1's score by section id, bottom first inside each. M3-15 tunes these against the assembled climb. */
export const SECTION_MUSIC: Readonly<Record<string, readonly MusicSpan[]>> = {
  'a-floor': [{ from: 0, key: 'floor' }],
  'b-hollow': [{ from: 0, key: 'climb' }],
  'c-shrine': [{ from: 0, key: 'climb' }],
  'd-roots': [{ from: 0, key: 'climb' }],
  'e-crown': [
    { from: 0, key: 'gauntlet' },
    { from: 110, key: 'crown' },
  ],
};

/** A world with no sections, or a section the table does not name, plays the climb. */
export function musicKeyAt(sections: readonly Section[], y: number): MusicKey {
  const section = sectionAt(sections, y);
  if (!section) return 'climb';
  let key: MusicKey = 'climb';
  for (const span of SECTION_MUSIC[section.id] ?? []) if (y >= section.bottom + span.from) key = span.key;
  return key;
}
