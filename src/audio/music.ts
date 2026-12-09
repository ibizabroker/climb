import { sectionAt, type Section } from '../level/entities';

export type MusicKey = 'floor' | 'climb' | 'gauntlet' | 'crown' | 'shore' | 'sea' | 'vault' | 'ember' | 'gate' | 'skin' | 'folds' | 'storm' | 'thin' | 'cap' | 'open';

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
  tide: { part: 'voice', period: 4.4, jitter: 0.4, offset: 0.9, octaves: [0, 0], velocity: 0.8 },
} as const satisfies Record<string, Stream>;

export type StreamId = keyof typeof STREAMS;

const STREAM_IDS = Object.keys(STREAMS) as StreamId[];

export const KEYS: Readonly<Record<MusicKey, readonly StreamId[]>> = {
  floor: ['low'],
  climb: ['low', 'high', 'voice'],
  gauntlet: ['low', 'run', 'voice', 'pulse'],
  crown: [],
  shore: ['low', 'high', 'voice'],
  sea: ['low', 'high', 'voice', 'tide'],
  vault: ['low', 'run', 'voice', 'tide'],
  ember: ['high', 'run', 'voice', 'pulse'],
  gate: [],
  skin: ['low', 'voice'],
  folds: ['low', 'high', 'voice', 'tide'],
  storm: ['run', 'voice', 'tide', 'pulse'],
  thin: ['high', 'run', 'voice', 'pulse'],
  cap: [],
  open: ['low', 'high', 'voice'],
};

export const ROOT = 38;

/** The five semitones above the root that a key's melody picks from. */
export type Mode = readonly [0, number, number, number, number];

/** Biome 1's minor pentatonic, which its cues share. */
export const SCALE = [0, 3, 5, 7, 10] as const satisfies Mode;

/** The ember's mode. The gate keeps it, so the ember's streams stay in it while they fade out. */
const AMBER = [0, 1, 4, 5, 7] as const satisfies Mode;

/** The thin place's mode, the first major third that is not dark. The cap keeps it, as the gate keeps the ember's. */
const LYDIAN = [0, 2, 4, 6, 9] as const satisfies Mode;

/**
 * Biome 2 darkens step by step: the ninth for the fourth at dusk, then the minor sixth, then the flat second, then the major third over it for the amber finale.
 * Biome 3 earns its third: none in the skin, then minor with a bright sixth, then the storm's sharp fourth, then major.
 */
export const MODES: Readonly<Record<MusicKey, Mode>> = {
  floor: SCALE,
  climb: SCALE,
  gauntlet: SCALE,
  crown: SCALE,
  shore: [0, 2, 3, 7, 10],
  sea: [0, 2, 3, 7, 8],
  vault: [0, 1, 5, 7, 10],
  ember: AMBER,
  gate: AMBER,
  skin: [0, 2, 5, 7, 10],
  folds: [0, 2, 3, 7, 9],
  storm: [0, 3, 6, 7, 9],
  thin: LYDIAN,
  cap: LYDIAN,
  open: [0, 2, 4, 7, 9],
};

/** Biome 3 is heard through the giant's skin: the low-pass over its score and wind, in Hz, opening as Umbo climbs. A key with none is open. */
export const MUFFLE: Readonly<Partial<Record<MusicKey, number>>> = { skin: 1000, folds: 1400, storm: 1900, thin: 2500, cap: 2500 };

const PULSE_SEMITONES = [0, 0, 7, 5] as const;
export const SLICE_SECONDS = 0.2;
export const FADE_SECONDS = 4;

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function hash(seed: number, stream: number, n: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(stream + 1, 0xc2b2ae35) ^ Math.imul(n + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function noteOf(streamId: StreamId, id: number, n: number, mode: Mode, seed: number): Note {
  const stream: Stream = STREAMS[streamId];
  const at = stream.offset + n * stream.period + (hash(seed, id, 2 * n) * 2 - 1) * stream.jitter;
  if (stream.part === 'bass') {
    const step = n % PULSE_SEMITONES.length;
    const semitones = PULSE_SEMITONES[step]!;
    return { at, stream: streamId, midi: ROOT + (mode.includes(semitones) ? semitones : 0), velocity: step === 0 ? stream.velocity : stream.velocity * 0.7 };
  }
  const [low, high] = stream.octaves;
  const degrees = (high - low + 1) * mode.length;
  const degree = Math.floor(hash(seed, id, 2 * n + 1) * degrees);
  const midi = ROOT + 12 * (low + Math.floor(degree / mode.length)) + mode[degree % mode.length]!;
  return { at, stream: streamId, midi, velocity: stream.velocity };
}

export function notesIn(from: number, streams: readonly StreamId[], mode: Mode, seed: number): Note[] {
  const to = from + SLICE_SECONDS;
  const notes: Note[] = [];
  for (const streamId of streams) {
    const stream: Stream = STREAMS[streamId];
    const id = STREAM_IDS.indexOf(streamId);
    const first = Math.max(0, Math.floor((from - stream.offset - stream.jitter) / stream.period));
    const last = Math.ceil((to - stream.offset + stream.jitter) / stream.period);
    for (let n = first; n <= last; n++) {
      const note = noteOf(streamId, id, n, mode, seed);
      if (note.at >= from && note.at < to) notes.push(note);
    }
  }
  return notes.sort((a, b) => a.at - b.at);
}

/** When each stream stops getting notes: never while the key holds it, FADE_SECONDS after the key lets it go, so its gain fades over notes that keep coming. */
export type StreamEnds = Readonly<Record<StreamId, number>>;

export function retune(key: MusicKey, ends: StreamEnds | null, t: number): StreamEnds {
  const end = (id: StreamId) => (KEYS[key].includes(id) ? Infinity : Math.min(ends?.[id] ?? -Infinity, t + FADE_SECONDS));
  return Object.fromEntries(STREAM_IDS.map((id) => [id, end(id)])) as Record<StreamId, number>;
}

export const soundingAt = (ends: StreamEnds, t: number): StreamId[] => STREAM_IDS.filter((id) => ends[id] > t);

export interface MusicSpan {
  /** Tiles above the section's bottom, or, when negative, below its top. */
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
    { from: 247, key: 'crown' },
  ],
  '2a-shore': [{ from: 0, key: 'shore' }],
  '2b-sea': [{ from: 0, key: 'sea' }],
  '2c-vault': [{ from: 0, key: 'vault' }],
  '2d-gills': [{ from: 0, key: 'vault' }],
  '2e-ember': [
    { from: 0, key: 'ember' },
    { from: 142, key: 'gate' },
  ],
  '3a-skin': [{ from: 0, key: 'skin' }],
  '3b-folds': [{ from: 0, key: 'folds' }],
  '3c-echoes': [{ from: 0, key: 'folds' }],
  '3d-threads': [{ from: 0, key: 'folds' }],
  '3e-embers': [{ from: 0, key: 'folds' }],
  '3f-storm': [{ from: 0, key: 'storm' }],
  '3g-cracks': [{ from: 0, key: 'storm' }],
  '3h-veins': [{ from: 0, key: 'storm' }],
  '3i-hollows': [{ from: 0, key: 'storm' }],
  '3j-gale': [{ from: 0, key: 'thin' }],
  '3k-ruin': [{ from: 0, key: 'thin' }],
  '3l-cap': [
    { from: 0, key: 'thin' },
    { from: -18, key: 'cap' },
  ],
};

/** Tiles past a key's edge the player must be before the score leaves the key, so hopping on a seam does not toggle it. */
export const KEY_MARGIN = 2;

function keyAt(sections: readonly Section[], y: number): MusicKey {
  const section = sectionAt(sections, y);
  if (!section) return 'climb';
  let key: MusicKey = 'climb';
  for (const span of SECTION_MUSIC[section.id] ?? []) if (y >= (span.from < 0 ? section.top : section.bottom) + span.from) key = span.key;
  return key;
}

export function musicKeyAt(sections: readonly Section[], y: number, held: MusicKey | null): MusicKey {
  const here = keyAt(sections, y);
  if (held === null || here === held) return here;
  const near = keyAt(sections, y - KEY_MARGIN) === held || keyAt(sections, y + KEY_MARGIN) === held;
  return near ? held : here;
}
