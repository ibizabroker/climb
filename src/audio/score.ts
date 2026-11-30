import { KEYS, notesIn, ROOT, STREAMS, WINDOW, type MusicKey, type Note, type Part, type StreamId } from './music';
import { SILENCE, TAIL } from './synth';

/** Seconds a key change takes to cross-fade the layers, and the score takes to rise from silence. */
const FADE = 4;
const STOP_FADE = 2;
/** Notes are scheduled this far ahead of the context clock, so a slow frame never starves them. */
const LOOKAHEAD = 0.1;
const SEED = 1;
const WET = 0.6;

/** The drone: two oscillators a few cents apart on the root, under a low-pass that opens as the climb tightens. */
const PAD = {
  wave: 'sawtooth',
  detune: 7,
  gain: { floor: 0.08, climb: 0.07, gauntlet: 0.065, crown: 0.095 },
  cutoff: { floor: 380, climb: 620, gauntlet: 900, crown: 520 },
} as const;

const PARTS: Readonly<Record<Part, { wave: OscillatorType; gain: number; attack: number; release: number }>> = {
  pluck: { wave: 'triangle', gain: 0.16, attack: 0.008, release: 2.4 },
  voice: { wave: 'sine', gain: 0.11, attack: 0.9, release: 3.4 },
  bass: { wave: 'sine', gain: 0.3, attack: 0.02, release: 0.5 },
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

interface Band {
  key: MusicKey;
  /** Context time of music time 0. */
  readonly startedAt: number;
  /** Context time up to which notes are scheduled. */
  until: number;
  readonly out: GainNode;
  readonly pad: {
    readonly oscs: readonly OscillatorNode[];
    readonly filter: BiquadFilterNode;
    readonly gain: GainNode;
  };
  readonly streams: Readonly<Record<StreamId, GainNode>>;
}

export interface Score {
  /** Each frame: the key to play, or null to fade out. A new key cross-fades, and null then a key starts over. */
  update(key: MusicKey | null): void;
  readonly key: MusicKey | null;
  /** Notes scheduled since boot. */
  readonly notes: number;
}

const glide = (param: AudioParam, to: number, now: number) => {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(to, now + FADE);
};

/** Plays the score into `dry`, and into `wet` for the reverb. */
export function createScore(ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode): Score {
  let band: Band | null = null;
  let notes = 0;

  const begin = (key: MusicKey, now: number): Band => {
    const out = ctx.createGain();
    const send = ctx.createGain();
    send.gain.value = WET;
    out.connect(dry);
    out.connect(send);
    send.connect(wet);
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(1, now + FADE);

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
        gain.connect(out);
        return [id, gain];
      }),
    ) as Record<StreamId, GainNode>;
    return {
      key,
      startedAt: now,
      until: now,
      out,
      pad: { oscs, filter, gain: padGain },
      streams,
    };
  };

  const retune = (b: Band, key: MusicKey, now: number) => {
    b.key = key;
    glide(b.pad.filter.frequency, PAD.cutoff[key], now);
    glide(b.pad.gain.gain, PAD.gain[key], now);
    for (const id of Object.keys(b.streams) as StreamId[]) glide(b.streams[id].gain, KEYS[key].includes(id) ? 1 : 0, now);
  };

  const fadeOut = (b: Band, now: number) => {
    b.out.gain.cancelScheduledValues(now);
    b.out.gain.setValueAtTime(b.out.gain.value, now);
    b.out.gain.linearRampToValueAtTime(0, now + STOP_FADE);
    for (const osc of b.pad.oscs) osc.stop(now + STOP_FADE + TAIL);
    b.pad.oscs[0]!.onended = () => b.out.disconnect();
  };

  const play = (b: Band, note: Note) => {
    const part = PARTS[STREAMS[note.stream].part];
    const at = b.startedAt + note.at;
    const end = at + part.attack + part.release;
    const osc = ctx.createOscillator();
    osc.type = part.wave;
    osc.frequency.value = hz(note.midi);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(SILENCE, at);
    envelope.gain.linearRampToValueAtTime(part.gain * note.velocity, at + part.attack);
    envelope.gain.exponentialRampToValueAtTime(SILENCE, end);
    osc.connect(envelope);
    envelope.connect(b.streams[note.stream]);
    osc.start(at);
    osc.stop(end + TAIL);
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
      else if (band.key !== key) retune(band, key, now);
      // A frame late past the lookahead drops the notes it missed rather than playing them all at once.
      if (band.until < now) band.until = now;
      while (band.until < now + LOOKAHEAD) {
        for (const note of notesIn(band.until - band.startedAt, key, SEED)) play(band, note);
        band.until += WINDOW;
      }
    },
    get key() {
      return band?.key ?? null;
    },
    get notes() {
      return notes;
    },
  };
}
