import { soundLength, type Layer, type Sound } from './cues';
import type { Voice } from './voices';

export const SILENCE = 0.0001;
const DETUNE = 0.03;
export const TAIL = 0.05;

/** Where a sound plays: dry into `out`, and wet through `reverb`. `noise` is the shared white-noise buffer. */
export interface Stage {
  readonly ctx: BaseAudioContext;
  readonly out: AudioNode;
  readonly reverb: AudioNode;
  readonly noise: AudioBuffer;
}

export function whiteNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function noiseLoop(stage: Stage, filter: BiquadFilterType, q: number): { source: AudioBufferSourceNode; filter: BiquadFilterNode } {
  const source = stage.ctx.createBufferSource();
  source.buffer = stage.noise;
  source.loop = true;
  const biquad = stage.ctx.createBiquadFilter();
  biquad.type = filter;
  biquad.Q.value = q;
  source.connect(biquad);
  return { source, filter: biquad };
}

function playLayer(stage: Stage, layer: Layer, out: AudioNode, start: number, pitch: number): AudioScheduledSourceNode {
  const { ctx } = stage;
  const at = start + (layer.delay ?? 0);
  const end = at + layer.attack + layer.release;
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(SILENCE, at);
  envelope.gain.linearRampToValueAtTime(layer.gain, at + layer.attack);
  envelope.gain.exponentialRampToValueAtTime(SILENCE, end);
  envelope.connect(out);

  let source: AudioScheduledSourceNode;
  let glided: AudioParam;
  if (layer.kind === 'tone') {
    const osc = ctx.createOscillator();
    osc.type = layer.wave;
    osc.connect(envelope);
    source = osc;
    glided = osc.frequency;
    osc.start(at);
  } else {
    const noise = noiseLoop(stage, layer.filter, layer.q);
    noise.filter.connect(envelope);
    source = noise.source;
    glided = noise.filter.frequency;
    noise.source.start(at, Math.random());
  }
  glided.setValueAtTime(layer.freq.from * pitch, at);
  glided.exponentialRampToValueAtTime(layer.freq.to * pitch, end);
  source.stop(end + TAIL);
  return source;
}

export function playSound(stage: Stage, sound: Sound, detune = DETUNE): Voice {
  const { ctx } = stage;
  const start = ctx.currentTime;
  const pitch = 1 + (Math.random() * 2 - 1) * detune;
  const out = ctx.createGain();
  const send = ctx.createGain();
  send.gain.value = sound.reverb;
  out.connect(stage.out);
  out.connect(send);
  send.connect(stage.reverb);
  const sources = sound.layers.map((layer) => playLayer(stage, layer, out, start, pitch));
  const endsAt = start + soundLength(sound) + TAIL;
  return {
    endsAt,
    stop() {
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, 0.01);
      for (const source of sources) source.stop(now + 0.1);
    },
  };
}
