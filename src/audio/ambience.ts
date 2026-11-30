import { noiseLoop, SILENCE, type Stage } from './synth';

export interface AmbienceMix {
  readonly wind: number;
  readonly cave: number;
}

/** Gains at a height over the level's, 0..1: the cave's low rumble gives way to wind, which is louder. */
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
const RISE = 3;
/** Seconds for the bed to follow the player's height. */
const FOLLOW = 1.5;
/** A height change smaller than this sends no new automation, so the bed costs nothing while the player stands. */
const STEP = 0.002;

export interface Ambience {
  update(height: number): void;
}

/** Two looped noise beds into `out`, rising from silence. A slow oscillator sweeps the wind's band for gusts. */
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
  const gust = ctx.createOscillator();
  gust.frequency.value = WIND.gust.hz;
  const depth = ctx.createGain();
  depth.gain.value = WIND.gust.depth;
  gust.connect(depth);
  depth.connect(wind.filter.frequency);
  gust.start(now);

  let applied: number | null = null;
  return {
    update(height) {
      if (applied !== null && Math.abs(height - applied) < STEP) return;
      const at = ctx.currentTime;
      const mix = ambienceAt(height);
      const lag = applied === null ? RISE / 3 : FOLLOW;
      wind.gain.setTargetAtTime(mix.wind, at, lag);
      cave.gain.setTargetAtTime(mix.cave, at, lag);
      applied = height;
    },
  };
}
