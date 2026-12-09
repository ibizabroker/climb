import { noiseLoop, SILENCE, type Stage } from './synth';

export interface AmbienceMix {
  readonly wind: number;
  readonly cave: number;
}

export function ambienceAt(height: number): AmbienceMix {
  const h = Math.min(1, Math.max(0, height));
  return { wind: 0.012 + 0.05 * h, cave: 0.035 * (1 - h) };
}

const WIND = {
  filter: 'bandpass',
  cutoff: 800,
  q: 0.7,
  gust: { hz: 0.06, depth: 300 },
} as const;
const CAVE = { filter: 'lowpass', cutoff: 170, q: 0.5 } as const;
/** The shadow, heard as a low breath while it is near. */
const BREATH = { filter: 'bandpass', cutoff: 260, q: 2.5, gain: 0.07, lag: 0.15, minChange: 0.02 } as const;
const RISE = 3;
const FOLLOW_TIME_CONSTANT = 1.5;
const MIN_HEIGHT_CHANGE = 0.002;

export interface Ambience {
  /** `shadow` is how near the shadow is, 0 with none in earshot to 1 at Umbo. */
  update(height: number, shadow: number): void;
}

export function createAmbience(stage: Stage, out: AudioNode): Ambience {
  const { ctx } = stage;
  const now = ctx.currentTime;
  const bed = (spec: { filter: BiquadFilterType; cutoff: number; q: number }) => {
    const { source, filter } = noiseLoop(stage, spec.filter, spec.q);
    filter.frequency.value = spec.cutoff;
    const gain = ctx.createGain();
    gain.gain.value = SILENCE;
    filter.connect(gain);
    gain.connect(out);
    source.start(now, Math.random());
    return { gain: gain.gain, filter };
  };
  const wind = bed(WIND);
  const cave = bed(CAVE);
  const breath = bed(BREATH);
  const gust = ctx.createOscillator();
  gust.frequency.value = WIND.gust.hz;
  const depth = ctx.createGain();
  depth.gain.value = WIND.gust.depth;
  gust.connect(depth);
  depth.connect(wind.filter.frequency);
  gust.start(now);

  let applied: number | null = null;
  let breathing = 0;
  return {
    update(height, shadow) {
      if (Math.abs(shadow - breathing) >= BREATH.minChange || (shadow === 0 && breathing !== 0)) {
        breath.gain.setTargetAtTime(BREATH.gain * shadow * shadow, ctx.currentTime, BREATH.lag);
        breathing = shadow;
      }
      if (applied !== null && Math.abs(height - applied) < MIN_HEIGHT_CHANGE) return;
      const at = ctx.currentTime;
      const mix = ambienceAt(height);
      const lag = applied === null ? RISE / 3 : FOLLOW_TIME_CONSTANT;
      wind.gain.setTargetAtTime(mix.wind, at, lag);
      cave.gain.setTargetAtTime(mix.cave, at, lag);
      applied = height;
    },
  };
}
