import { sectionAt, type Section } from '../level/entities';

export type MusicKey = 'floor' | 'climb' | 'gauntlet' | 'crown';

export type Part = 'pluck' | 'voice' | 'bass';

export interface Note {
  readonly at: number;
  readonly stream: StreamId;
  readonly midi: number;
  readonly velocity: number;
}

interface Stream {
  readonly part: Part;
  readonly period: number;
  readonly jitter: number;
  readonly offset: number;
  readonly octaves: readonly [low: number, high: number];
  readonly velocity: number;
}

export const STREAMS = {
  low: { part: 'pluck', period: 2.75, jitter: 0.625, offset: 1, octaves: [1, 2], velocity: 0.7 },
  high: { part: 'pluck', period: 3.1, jitter: 0.6, offset: 2.3, octaves: [2, 3], velocity: 0.5 },
  voice: { part: 'voice', period: 5.5, jitter: 1, offset: 3.5, octaves: [1, 2], velocity: 0.6 },
  run: { part: 'pluck', period: 0.75, jitter: 0.06, offset: 0.375, octaves: [2, 3], velocity: 0.45 },
  pulse: { part: 'bass', period: 0.75, jitter: 0, offset: 0.1, octaves: [0, 0], velocity: 0.8 },
} as const satisfies Record<string, Stream>;

export type StreamId = keyof typeof STREAMS;

export const KEYS: Readonly<Record<MusicKey, readonly StreamId[]>> = {
  floor: ['low'],
  climb: ['low', 'high', 'voice'],
  gauntlet: ['low', 'run', 'voice', 'pulse'],
  crown: [],
};

export const ROOT = 38;
export const SCALE = [0, 3, 5, 7, 10] as const;
const PULSE_SEMITONES = [0, 0, 7, 5] as const;
export const SLICE_SECONDS = 0.2;

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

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
    const step = n % PULSE_SEMITONES.length;
    return { at, stream: streamId, midi: ROOT + PULSE_SEMITONES[step]!, velocity: step === 0 ? stream.velocity : stream.velocity * 0.7 };
  }
  const [low, high] = stream.octaves;
  const degrees = (high - low + 1) * SCALE.length;
  const degree = Math.floor(hash(seed, id, 2 * n + 1) * degrees);
  const midi = ROOT + 12 * (low + Math.floor(degree / SCALE.length)) + SCALE[degree % SCALE.length]!;
  return { at, stream: streamId, midi, velocity: stream.velocity };
}

export function notesIn(from: number, key: MusicKey, seed: number): Note[] {
  const to = from + SLICE_SECONDS;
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

export interface MusicSpan {
  readonly from: number;
  readonly key: MusicKey;
}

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

export function musicKeyAt(sections: readonly Section[], y: number): MusicKey {
  const section = sectionAt(sections, y);
  if (!section) return 'climb';
  let key: MusicKey = 'climb';
  for (const span of SECTION_MUSIC[section.id] ?? []) if (y >= section.bottom + span.from) key = span.key;
  return key;
}
