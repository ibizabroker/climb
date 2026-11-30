import type { RunEvent } from '../sim/events';
import { cueFor, SLIDE } from './cues';
import { createReverb } from './reverb';
import { noiseLoop, playSound, SILENCE, TAIL, whiteNoise, type Stage } from './synth';
import { createVoicePool, MAX_VOICES } from './voices';

export interface AudioDebug {
  state: string;
  voices: number;
  cuesPlayed: Partial<Record<RunEvent['kind'], number>>;
  rms: number;
}

export interface AudioEngine {
  play(events: readonly RunEvent[]): void;
  /** Ends the wall-slide hiss, for a player placed somewhere new between steps. */
  endSlide(): void;
  /** The player's volumes from settings, 0..1. */
  setVolumes(volumes: Readonly<Record<'music' | 'sfx', number>>): void;
  debug(): AudioDebug;
  /** Null until the first gesture builds the graph. */
  readonly music: GainNode | null;
}

const DEFAULT_VOLUME = 0.8;
const GESTURES = ['pointerup', 'touchend', 'keydown'] as const;

interface Graph {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly music: GainNode;
  readonly sfx: GainNode;
  readonly analyser: AnalyserNode;
  readonly samples: Float32Array<ArrayBuffer>;
  readonly stage: Stage;
}

interface SlideLoop {
  readonly gain: GainNode;
  readonly source: AudioBufferSourceNode;
}

function buildGraph(Context: typeof AudioContext, volumes: Record<'master' | 'music' | 'sfx', number>): Graph {
  const ctx = new Context();
  const master = ctx.createGain();
  const music = ctx.createGain();
  const sfx = ctx.createGain();
  master.gain.value = volumes.master;
  music.gain.value = volumes.music;
  sfx.gain.value = volumes.sfx;
  const reverb = createReverb(ctx);
  const analyser = ctx.createAnalyser();
  reverb.connect(sfx);
  sfx.connect(master);
  music.connect(master);
  master.connect(analyser);
  analyser.connect(ctx.destination);
  return { ctx, master, music, sfx, analyser, samples: new Float32Array(analyser.fftSize), stage: { ctx, out: sfx, reverb, noise: whiteNoise(ctx) } };
}

export function createAudio(target: Window): AudioEngine {
  const scope = target as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AudioContextCtor = scope.AudioContext ?? scope.webkitAudioContext;
  const volumes = { master: DEFAULT_VOLUME, music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME };
  let graph: Graph | null = null;
  let slide: SlideLoop | null = null;
  const pool = createVoicePool(MAX_VOICES - 1);
  const cuesPlayed: AudioDebug['cuesPlayed'] = {};

  const cutSlide = (): void => {
    if (!slide) return;
    slide.source.stop();
    slide.gain.disconnect();
    slide = null;
  };

  const stopSlide = (): void => {
    if (!graph || !slide) return;
    const { gain, source } = slide;
    const now = graph.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, SILENCE), now);
    gain.gain.exponentialRampToValueAtTime(SILENCE, now + SLIDE.fadeOut);
    source.stop(now + SLIDE.fadeOut + TAIL);
    slide = null;
  };

  const startSlide = (g: Graph): void => {
    if (slide) return;
    const now = g.ctx.currentTime;
    const { source, filter } = noiseLoop(g.stage, 'bandpass', SLIDE.q);
    filter.frequency.value = SLIDE.filter.from;
    const gain = g.ctx.createGain();
    gain.gain.setValueAtTime(SILENCE, now);
    gain.gain.exponentialRampToValueAtTime(SLIDE.gain, now + SLIDE.fadeIn);
    filter.connect(gain);
    gain.connect(g.sfx);
    source.start(now, Math.random());
    slide = { gain, source };
  };

  const unlock = (): void => {
    if (!AudioContextCtor) return;
    if (!graph) {
      graph = buildGraph(AudioContextCtor, volumes);
      const { ctx } = graph;
      ctx.onstatechange = () => {
        if (ctx.state !== 'running') cutSlide();
      };
    }
    if (graph.ctx.state !== 'running') void graph.ctx.resume().catch(() => {});
  };
  if (AudioContextCtor) for (const type of GESTURES) target.addEventListener(type, unlock, true);

  target.document.addEventListener('visibilitychange', () => {
    if (!graph) return;
    if (target.document.hidden) {
      stopSlide();
      void graph.ctx.suspend().catch(() => {});
    } else void graph.ctx.resume().catch(() => {});
  });

  return {
    endSlide: stopSlide,
    play(events) {
      if (!graph || graph.ctx.state !== 'running') return;
      for (const event of events) {
        const cue = cueFor(event);
        if (cue.kind === 'silent') continue;
        if (cue.kind === 'slide') {
          if (cue.on) startSlide(graph);
          else stopSlide();
        } else pool.start(playSound(graph.stage, cue.sound), graph.ctx.currentTime);
        cuesPlayed[event.kind] = (cuesPlayed[event.kind] ?? 0) + 1;
      }
    },
    setVolumes({ music, sfx }) {
      Object.assign(volumes, { music, sfx });
      if (graph) {
        graph.music.gain.value = music;
        graph.sfx.gain.value = sfx;
      }
    },
    debug() {
      if (!graph) return { state: 'none', voices: 0, cuesPlayed: { ...cuesPlayed }, rms: 0 };
      graph.analyser.getFloatTimeDomainData(graph.samples);
      let sum = 0;
      for (const sample of graph.samples) sum += sample * sample;
      return {
        state: graph.ctx.state,
        voices: pool.size(graph.ctx.currentTime) + (slide ? 1 : 0),
        cuesPlayed: { ...cuesPlayed },
        rms: Math.sqrt(sum / graph.samples.length),
      };
    },
    get music() {
      return graph?.music ?? null;
    },
  };
}
