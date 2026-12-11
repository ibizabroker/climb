import type { RunEvent } from '../sim/events';
import { createAmbience, type Ambience } from './ambience';
import { createAscent } from './ascent';
import { cueFor, DUCKS, MENU_SOUNDS, SLIDE, type MenuCue, type Sound } from './cues';
import { FADE_SECONDS, MUFFLE, type MusicKey, type StreamId } from './music';
import { createReverb } from './reverb';
import { createScore, type Score, type StreamDebug } from './score';
import { noiseLoop, playSound, SILENCE, TAIL, whiteNoise, type Stage } from './synth';
import { createVoicePool, MAX_VOICES } from './voices';

export interface AudioDebug {
  state: string;
  voices: number;
  cuesPlayed: Partial<Record<RunEvent['kind'], number>>;
  /** Menu sounds played, by kind. Like cues, one that arrives while the context is not running does not count. */
  menuPlayed: Record<MenuCue, number>;
  rms: number;
  music: MusicKey | null;
  notes: number;
  /** Score notes scheduled or sounding now; they bypass the cue voice pool. */
  live: number;
  streams: Record<StreamId, StreamDebug> | null;
  buses: Record<Bus, number>;
  duck: number;
  /** The low-pass over the score, in Hz. */
  muffle: number;
}

type Bus = 'master' | 'music' | 'sfx';

export interface Scene {
  readonly music: MusicKey | null;
  readonly height: number;
  /** How near the shadow is, 0 with none in earshot to 1 at Umbo. */
  readonly shadow: number;
}

export interface AudioEngine {
  /** `height` is the player's after the step, as a fraction of the world's. */
  play(events: readonly RunEvent[], height: number): void;
  /** Plays one sound of a scene, in tune with the score. */
  playInTune(sound: Sound): void;
  /** A menu sound, on the sound effects bus, so the volume setting governs it. */
  playMenu(cue: MenuCue): void;
  /** Ends the wall-slide hiss, for a player placed somewhere new between steps. */
  endSlide(): void;
  setVolumes(volumes: Readonly<Record<'music' | 'sfx', number>>): void;
  setScene(scene: Scene): void;
  /** Silences the game's whole mix while a film plays its own sound, and brings it back after. */
  hush(on: boolean): void;
  debug(): AudioDebug;
}

const DEFAULT_VOLUME = 0.8;
const GESTURES = ['mousedown', 'pointerup', 'touchend', 'keydown'] as const;
const DUCK = { gain: 0.5, hold: 0.5, fall: 0.05, rise: 0.3 } as const;
/** How long a menu sound waits for the gesture that made it to start the audio. */
const UNLOCK_WAIT_MS = 500;
const VOLUME_RAMP = 0.03;
/** How long the mix takes to go quiet for a film and to come back. */
const HUSH_SECONDS = 0.4;
/** How fast the muffle opens all the way, as when the veil splits. */
const UNMUFFLE_SECONDS = 1;

interface Graph {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly music: GainNode;
  readonly sfx: GainNode;
  readonly duck: GainNode;
  /** The same low-pass on the score and on the ambience. */
  readonly muffles: readonly [BiquadFilterNode, BiquadFilterNode];
  readonly score: Score;
  readonly ambience: Ambience;
  readonly analyser: AnalyserNode;
  readonly samples: Float32Array<ArrayBuffer>;
  readonly stage: Stage;
}

interface SlideLoop {
  readonly gain: GainNode;
  readonly source: AudioBufferSourceNode;
}

function buildGraph(Context: typeof AudioContext, volumes: Record<Bus, number>): Graph {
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
  const duck = ctx.createGain();
  const musicReverb = createReverb(ctx);
  musicReverb.connect(duck);
  // A low-pass at half the sample rate passes everything, so an open muffle changes no sound.
  const muffleInto = (out: AudioNode) => {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = ctx.sampleRate / 2;
    filter.connect(out);
    return filter;
  };
  const muffles = [muffleInto(music), muffleInto(sfx)] as const;
  duck.connect(muffles[0]);
  const stage: Stage = { ctx, out: sfx, reverb, noise: whiteNoise(ctx) };
  return {
    ctx,
    master,
    music,
    sfx,
    duck,
    muffles,
    score: createScore(ctx, duck, musicReverb),
    ambience: createAmbience(stage, muffles[1]),
    analyser,
    samples: new Float32Array(analyser.fftSize),
    stage,
  };
}

function duck({ ctx, duck: { gain } }: Graph): void {
  const now = ctx.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(DUCK.gain, now + DUCK.fall);
  gain.setValueAtTime(DUCK.gain, now + DUCK.fall + DUCK.hold);
  gain.linearRampToValueAtTime(1, now + DUCK.fall + DUCK.hold + DUCK.rise);
}

/** Glides the low-pass to `key`'s, and opens it fast. */
function muffle({ ctx, muffles }: Graph, key: MusicKey): void {
  const now = ctx.currentTime;
  const to = MUFFLE[key];
  for (const { frequency } of muffles) {
    frequency.cancelScheduledValues(now);
    frequency.setValueAtTime(frequency.value, now);
    frequency.exponentialRampToValueAtTime(to ?? ctx.sampleRate / 2, now + (to ? FADE_SECONDS : UNMUFFLE_SECONDS));
  }
}

export function createAudio(target: Window): AudioEngine {
  const scope = target as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AudioContextCtor = scope.AudioContext ?? scope.webkitAudioContext;
  const volumes = { master: DEFAULT_VOLUME, music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME };
  let graph: Graph | null = null;
  let hushed = false;
  let slide: SlideLoop | null = null;
  let muffledFor: MusicKey | null = null;
  const pool = createVoicePool(MAX_VOICES - 1);
  const cuesPlayed: AudioDebug['cuesPlayed'] = {};
  const menuPlayed: Record<MenuCue, number> = { move: 0, select: 0, back: 0 };
  const ascent = createAscent();
  let waiting: { readonly cue: MenuCue; readonly at: number } | null = null;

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

  const startMenu = (cue: MenuCue): void => {
    if (!graph) return;
    pool.start(playSound(graph.stage, MENU_SOUNDS[cue]), graph.ctx.currentTime);
    menuPlayed[cue]++;
  };

  const unlock = (): void => {
    if (!AudioContextCtor) return;
    if (!graph) {
      graph = buildGraph(AudioContextCtor, volumes);
      if (hushed) graph.master.gain.value = 0;
      const { ctx } = graph;
      ctx.onstatechange = () => {
        if (ctx.state !== 'running') return cutSlide();
        if (waiting && target.performance.now() - waiting.at < UNLOCK_WAIT_MS) startMenu(waiting.cue);
        waiting = null;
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
    playInTune(sound) {
      if (graph?.ctx.state === 'running') pool.start(playSound(graph.stage, sound, 0), graph.ctx.currentTime);
    },
    playMenu(cue) {
      if (!graph) return;
      if (graph.ctx.state === 'running') startMenu(cue);
      else waiting = { cue, at: target.performance.now() };
    },
    play(events, height) {
      const entered = events.find((event) => event.kind === 'sectionEntered');
      const chimes = ascent.reach(height, entered?.section ?? null);
      if (!graph || graph.ctx.state !== 'running') return;
      for (const event of events) {
        if (event.kind === 'sectionEntered' && !chimes) continue;
        const cue = cueFor(event);
        if (DUCKS.has(event.kind)) duck(graph);
        if (cue.kind === 'slide') {
          if (cue.on) startSlide(graph);
          else stopSlide();
        } else pool.start(playSound(graph.stage, cue.sound), graph.ctx.currentTime);
        cuesPlayed[event.kind] = (cuesPlayed[event.kind] ?? 0) + 1;
      }
    },
    setVolumes({ music, sfx }) {
      Object.assign(volumes, { music, sfx });
      if (!graph) return;
      const now = graph.ctx.currentTime;
      for (const [bus, to] of [
        [graph.music, music],
        [graph.sfx, sfx],
      ] as const) {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(bus.gain.value, now);
        bus.gain.linearRampToValueAtTime(to, now + VOLUME_RAMP);
      }
    },
    hush(on) {
      hushed = on;
      if (!graph) return;
      const { gain } = graph.master;
      const now = graph.ctx.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(on ? 0 : volumes.master, now + HUSH_SECONDS);
    },
    setScene(scene) {
      if (scene.music === null) ascent.reset();
      if (!graph || graph.ctx.state !== 'running') return;
      if (scene.music !== null && scene.music !== muffledFor) muffle(graph, (muffledFor = scene.music));
      graph.score.update(scene.music);
      graph.ambience.update(scene.height, scene.shadow);
    },
    debug() {
      if (!graph) return { state: 'none', voices: 0, cuesPlayed: { ...cuesPlayed }, menuPlayed: { ...menuPlayed }, rms: 0, music: null, notes: 0, live: 0, streams: null, buses: { ...volumes }, duck: 1, muffle: 0 };
      graph.analyser.getFloatTimeDomainData(graph.samples);
      let sum = 0;
      for (const sample of graph.samples) sum += sample * sample;
      return {
        state: graph.ctx.state,
        voices: pool.size(graph.ctx.currentTime) + (slide ? 1 : 0),
        cuesPlayed: { ...cuesPlayed },
        menuPlayed: { ...menuPlayed },
        rms: Math.sqrt(sum / graph.samples.length),
        music: graph.score.key,
        notes: graph.score.notes,
        live: graph.score.live,
        streams: graph.score.streams(),
        buses: { master: graph.master.gain.value, music: graph.music.gain.value, sfx: graph.sfx.gain.value },
        duck: graph.duck.gain.value,
        muffle: graph.muffles[0].frequency.value,
      };
    },
  };
}
