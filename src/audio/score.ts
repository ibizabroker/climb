import {
  FADE_SECONDS,
  hz,
  KEYS,
  MODES,
  notesIn,
  retune,
  ROOT,
  SLICE_SECONDS,
  soundingAt,
  STREAMS,
  type MusicKey,
  type Note,
  type Part,
  type StreamEnds,
  type StreamId,
} from './music';
import { SILENCE, TAIL, whiteNoise } from './synth';

const STOP_FADE = 2;
const LOOKAHEAD = 0.2;
const SEED = 1;
const WET = 0.6;

const PAD = {
  wave: 'sawtooth',
  detune: 7,
  gain: { floor: 0.08, climb: 0.07, gauntlet: 0.065, crown: 0.095, shore: 0.075, sea: 0.07, vault: 0.065, ember: 0.07, gate: 0.06, skin: 0.065, folds: 0.068, storm: 0.072, thin: 0.078, cap: 0.088, open: 0.09 },
  cutoff: { floor: 380, climb: 620, gauntlet: 900, crown: 520, shore: 480, sea: 560, vault: 760, ember: 1100, gate: 640, skin: 500, folds: 640, storm: 900, thin: 1100, cap: 760, open: 1400 },
} as const;

interface Instrument {
  readonly wave: OscillatorType | 'noise';
  readonly gain: number;
  readonly attack: number;
  readonly release: number;
  /** A filter every note of the stream shares. */
  readonly filter?: readonly [type: BiquadFilterType, hz: number];
  /** Pitch in Hz, from and to, in place of the note's own. */
  readonly drop?: readonly [from: number, to: number];
  /** Skips the cave's reverb, so a beat stays sharp. */
  readonly dry?: true;
}

const PARTS: Readonly<Record<Part, Instrument>> = {
  pluck: { wave: 'triangle', gain: 0.16, attack: 0.008, release: 2.4 },
  voice: { wave: 'sine', gain: 0.11, attack: 0.9, release: 3.4 },
  bass: { wave: 'sine', gain: 0.3, attack: 0.02, release: 0.5 },
  drive: { wave: 'sawtooth', gain: 0.17, attack: 0.008, release: 0.26, filter: ['lowpass', 520], dry: true },
  arp: { wave: 'sawtooth', gain: 0.08, attack: 0.006, release: 0.34, filter: ['lowpass', 1800] },
  horn: { wave: 'sawtooth', gain: 0.13, attack: 0.18, release: 1.9, filter: ['lowpass', 1200] },
  kick: { wave: 'sine', gain: 0.42, attack: 0.004, release: 0.26, drop: [150, 46], dry: true },
  tick: { wave: 'noise', gain: 0.065, attack: 0.002, release: 0.06, filter: ['highpass', 6000], dry: true },
  drum: { wave: 'noise', gain: 0.2, attack: 0.002, release: 0.18, filter: ['bandpass', 1300] },
};

interface Band {
  key: MusicKey;
  ends: StreamEnds;
  readonly startedAt: number;
  scheduledUntil: number;
  readonly out: GainNode;
  readonly dryOut: GainNode;
  readonly send: GainNode;
  readonly pad: {
    readonly oscs: readonly OscillatorNode[];
    readonly filter: BiquadFilterNode;
    readonly gain: GainNode;
  };
  readonly streams: Readonly<Record<StreamId, GainNode>>;
  /** Where each stream's notes enter: its filter, or its gain with none. */
  readonly inputs: Readonly<Record<StreamId, AudioNode>>;
}

export interface StreamDebug {
  readonly gain: number;
  /** Notes scheduled or sounding now. */
  readonly live: number;
}

export interface Score {
  update(key: MusicKey | null): void;
  readonly key: MusicKey | null;
  readonly notes: number;
  /** Notes scheduled or sounding now, across every stream. */
  readonly live: number;
  streams(): Record<StreamId, StreamDebug> | null;
}

const glide = (param: AudioParam, to: number, now: number) => {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(to, now + FADE_SECONDS);
};

export function createScore(ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode): Score {
  let band: Band | null = null;
  let notes = 0;
  const noise = whiteNoise(ctx);
  const live = Object.fromEntries((Object.keys(STREAMS) as StreamId[]).map((id) => [id, 0])) as Record<StreamId, number>;

  const begin = (key: MusicKey, now: number): Band => {
    const out = ctx.createGain();
    const send = ctx.createGain();
    send.gain.value = WET;
    const dryOut = ctx.createGain();
    dryOut.connect(dry);
    out.connect(dry);
    out.connect(send);
    send.connect(wet);
    for (const { gain } of [out, dryOut]) {
      gain.setValueAtTime(0, now);
      gain.linearRampToValueAtTime(1, now + FADE_SECONDS);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    filter.frequency.value = PAD.cutoff[key];
    const padGain = ctx.createGain();
    padGain.gain.value = PAD.gain[key];
    filter.connect(padGain);
    padGain.connect(out);
    const oscs = [-PAD.detune, PAD.detune].map((detune) => {
      const osc = ctx.createOscillator();
      osc.type = PAD.wave;
      osc.frequency.value = hz(ROOT);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(now);
      return osc;
    });

    const streams = Object.fromEntries(
      (Object.keys(STREAMS) as StreamId[]).map((id) => {
        const gain = ctx.createGain();
        gain.gain.value = KEYS[key].includes(id) ? 1 : 0;
        gain.connect(PARTS[STREAMS[id].part].dry ? dryOut : out);
        return [id, gain];
      }),
    ) as Record<StreamId, GainNode>;
    const inputs = Object.fromEntries(
      (Object.keys(STREAMS) as StreamId[]).map((id) => {
        const shared = PARTS[STREAMS[id].part].filter;
        if (!shared) return [id, streams[id]];
        const through = ctx.createBiquadFilter();
        [through.type, through.frequency.value] = shared;
        through.connect(streams[id]);
        return [id, through];
      }),
    ) as Record<string, AudioNode> as Record<StreamId, AudioNode>;
    return {
      key,
      ends: retune(key, null, 0),
      startedAt: now,
      scheduledUntil: now,
      out,
      dryOut,
      send,
      pad: { oscs, filter, gain: padGain },
      streams,
      inputs,
    };
  };

  const changeKey = (b: Band, key: MusicKey, now: number) => {
    b.key = key;
    b.ends = retune(key, b.ends, now - b.startedAt);
    glide(b.pad.filter.frequency, PAD.cutoff[key], now);
    glide(b.pad.gain.gain, PAD.gain[key], now);
    for (const id of Object.keys(b.streams) as StreamId[]) glide(b.streams[id].gain, KEYS[key].includes(id) ? 1 : 0, now);
  };

  const fadeOut = (b: Band, now: number) => {
    for (const { gain } of [b.out, b.dryOut]) {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, now + STOP_FADE);
    }
    for (const osc of b.pad.oscs) osc.stop(now + STOP_FADE + TAIL);
    b.pad.oscs[0]!.onended = () => {
      for (const node of [b.out, b.dryOut, b.send, b.pad.filter, b.pad.gain, ...Object.values(b.streams), ...Object.values(b.inputs)]) node.disconnect();
    };
  };

  const sourceOf = (part: Instrument, note: Note, at: number, end: number): AudioScheduledSourceNode => {
    if (part.wave === 'noise') {
      const hiss = ctx.createBufferSource();
      hiss.buffer = noise;
      return hiss;
    }
    const osc = ctx.createOscillator();
    osc.type = part.wave;
    if (part.drop) {
      osc.frequency.setValueAtTime(part.drop[0], at);
      osc.frequency.exponentialRampToValueAtTime(part.drop[1], (at + end) / 2);
    } else osc.frequency.value = hz(note.midi);
    return osc;
  };

  const play = (b: Band, note: Note) => {
    const part = PARTS[STREAMS[note.stream].part];
    const at = b.startedAt + note.at;
    const end = at + part.attack + part.release;
    const source = sourceOf(part, note, at, end);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(SILENCE, at);
    envelope.gain.linearRampToValueAtTime(part.gain * note.velocity, at + part.attack);
    envelope.gain.exponentialRampToValueAtTime(SILENCE, end);
    source.connect(envelope);
    envelope.connect(b.inputs[note.stream]);
    source.start(at);
    source.stop(end + TAIL);
    source.onended = () => {
      live[note.stream]--;
      envelope.disconnect();
    };
    live[note.stream]++;
    notes++;
  };

  return {
    update(key) {
      const now = ctx.currentTime;
      if (key === null) {
        if (band) fadeOut(band, now);
        band = null;
        return;
      }
      if (!band) band = begin(key, now);
      else if (band.key !== key) changeKey(band, key, now);
      if (band.scheduledUntil < now) band.scheduledUntil = now;
      while (band.scheduledUntil < now + LOOKAHEAD) {
        const t = band.scheduledUntil - band.startedAt;
        for (const note of notesIn(t, soundingAt(band.ends, t), MODES[band.key], SEED)) play(band, note);
        band.scheduledUntil += SLICE_SECONDS;
      }
    },
    get key() {
      return band?.key ?? null;
    },
    get notes() {
      return notes;
    },
    get live() {
      return Object.values(live).reduce((sum, n) => sum + n, 0);
    },
    streams() {
      if (!band) return null;
      const { streams } = band;
      return Object.fromEntries((Object.keys(streams) as StreamId[]).map((id) => [id, { gain: streams[id].gain.value, live: live[id] }])) as Record<StreamId, StreamDebug>;
    },
  };
}
