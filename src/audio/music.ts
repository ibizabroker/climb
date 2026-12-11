import { sectionAt, type Section } from '../level/entities';

export type MusicKey = 'floor' | 'climb' | 'gauntlet' | 'crown' | 'shore' | 'sea' | 'vault' | 'ember' | 'gate' | 'skin' | 'folds' | 'storm' | 'thin' | 'cap' | 'open';

export type Part = 'pluck' | 'voice' | 'bass' | 'drive' | 'arp' | 'horn' | 'kick' | 'tick' | 'drum';

export interface Note {
  readonly at: number;
  readonly stream: StreamId;
  readonly midi: number;
  readonly velocity: number;
}

/** A stream whose notes wander: seeded times and pitches, with no beat. */
interface Drift {
  readonly part: Part;
  readonly period: number;
  readonly jitter: number;
  readonly offset: number;
  readonly octaves: readonly [low: number, high: number];
  readonly velocity: number;
}

/** A stream that repeats one line on the beat. */
interface Line {
  readonly part: Part;
  /** Seconds each character of the line lasts. */
  readonly step: number;
  /** A dot rests. A base-36 digit is a degree of the mode, 5 being the root an octave up. A drum has only 0. */
  readonly line: string;
  readonly velocity: number;
}

type Stream = Drift | Line;

/** An eighth note in Biome 2, at 100 beats a minute, and in Biome 3, at 128. A page plays one biome, so the two never overlap. */
const EIGHTH_2 = 0.3;
const EIGHTH_3 = 0.234375;

/** Keeps a line's notes off the edges of the 200 ms windows, where rounding could play one twice or drop it. */
const LINE_OFFSET = 0.013;

export const STREAMS = {
  low: { part: 'pluck', period: 2.75, jitter: 0.625, offset: 1, octaves: [1, 2], velocity: 0.7 },
  high: { part: 'pluck', period: 3.1, jitter: 0.6, offset: 2.3, octaves: [2, 3], velocity: 0.5 },
  voice: { part: 'voice', period: 5.5, jitter: 1, offset: 3.5, octaves: [1, 2], velocity: 0.6 },
  run: { part: 'pluck', period: 0.75, jitter: 0.06, offset: 0.375, octaves: [2, 3], velocity: 0.45 },
  pulse: { part: 'bass', period: 0.75, jitter: 0, offset: 0.1, octaves: [0, 0], velocity: 0.8 },
  tide: { part: 'voice', period: 4.4, jitter: 0.4, offset: 0.9, octaves: [0, 0], velocity: 0.8 },
  heart2: { part: 'kick', step: EIGHTH_2, line: '0.0.....', velocity: 0.6 },
  bass2: { part: 'drive', step: EIGHTH_2, line: '0.00.00.0.00.02.', velocity: 1 },
  kick2: { part: 'kick', step: EIGHTH_2, line: '0.0.0.0.', velocity: 0.8 },
  arp2: { part: 'arp', step: EIGHTH_2, line: '5758975857589a98', velocity: 1 },
  tick2: { part: 'tick', step: EIGHTH_2, line: '.0.0.0.0', velocity: 1 },
  drum2: { part: 'drum', step: EIGHTH_2, line: '..0...0.', velocity: 1 },
  heart3: { part: 'kick', step: EIGHTH_3, line: '0.0.....', velocity: 0.9 },
  bass3: { part: 'drive', step: EIGHTH_3, line: '0000002200000033', velocity: 0.9 },
  kick3: { part: 'kick', step: EIGHTH_3, line: '0.0.0.0.', velocity: 1 },
  arp3: { part: 'arp', step: EIGHTH_3, line: '5875987858759a98', velocity: 0.9 },
  tick3: { part: 'tick', step: EIGHTH_3, line: '.0.0.0.0', velocity: 1 },
  drum3: { part: 'drum', step: EIGHTH_3, line: '..0...0.', velocity: 1 },
  rush3: { part: 'arp', step: EIGHTH_3 / 2, line: 'a98ba98ca98bd98b', velocity: 0.7 },
  horn3: { part: 'horn', step: EIGHTH_3 * 8, line: '57895a98', velocity: 1 },
  roll3: { part: 'drum', step: EIGHTH_3 / 2, line: '0..00..00.0.0000', velocity: 0.6 },
} as const satisfies Record<string, Stream>;

export type StreamId = keyof typeof STREAMS;

const STREAM_IDS = Object.keys(STREAMS) as StreamId[];

export const KEYS: Readonly<Record<MusicKey, readonly StreamId[]>> = {
  floor: ['low'],
  climb: ['low', 'high', 'voice'],
  gauntlet: ['low', 'run', 'voice', 'pulse'],
  crown: [],
  shore: ['low', 'high', 'voice', 'heart2'],
  sea: ['low', 'high', 'voice', 'tide', 'heart2', 'bass2'],
  vault: ['low', 'voice', 'kick2', 'bass2', 'arp2'],
  ember: ['high', 'voice', 'kick2', 'bass2', 'arp2', 'tick2', 'drum2'],
  gate: ['tide', 'heart2'],
  skin: ['low', 'voice', 'tide', 'heart3', 'bass3'],
  folds: ['low', 'voice', 'kick3', 'bass3', 'arp3'],
  storm: ['voice', 'kick3', 'bass3', 'arp3', 'tick3', 'drum3'],
  thin: ['kick3', 'bass3', 'arp3', 'tick3', 'drum3', 'rush3', 'horn3'],
  cap: ['kick3', 'bass3', 'arp3', 'tick3', 'drum3', 'rush3', 'horn3', 'roll3'],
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
export const MUFFLE: Readonly<Partial<Record<MusicKey, number>>> = { skin: 1500, folds: 2500, storm: 4500, thin: 9000, cap: 12000 };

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

function driftNote(streamId: StreamId, stream: Drift, n: number, mode: Mode, seed: number): Note {
  const id = STREAM_IDS.indexOf(streamId);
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

/** The line's `n`th step, or null where it rests. The first of each four steps is the accent. */
function lineNote(streamId: StreamId, { step, line, velocity }: Line, n: number, mode: Mode): Note | null {
  const degree = Number.parseInt(line[n % line.length]!, 36);
  if (Number.isNaN(degree)) return null;
  const midi = ROOT + 12 * Math.floor(degree / mode.length) + mode[degree % mode.length]!;
  return { at: LINE_OFFSET + n * step, stream: streamId, midi, velocity: n % 4 === 0 ? velocity : velocity * 0.75 };
}

export function notesIn(from: number, streams: readonly StreamId[], mode: Mode, seed: number): Note[] {
  const to = from + SLICE_SECONDS;
  const notes: Note[] = [];
  for (const streamId of streams) {
    const stream: Stream = STREAMS[streamId];
    if ('line' in stream) {
      for (let n = Math.max(0, Math.ceil((from - LINE_OFFSET) / stream.step)); LINE_OFFSET + n * stream.step < to; n++) {
        const note = lineNote(streamId, stream, n, mode);
        if (note) notes.push(note);
      }
      continue;
    }
    const first = Math.max(0, Math.floor((from - stream.offset - stream.jitter) / stream.period));
    const last = Math.ceil((to - stream.offset + stream.jitter) / stream.period);
    for (let n = first; n <= last; n++) {
      const note = driftNote(streamId, stream, n, mode, seed);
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
    { from: -40, key: 'cap' },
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
