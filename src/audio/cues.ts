import type { PotionKind } from '../level/entities';
import type { RunEvent } from '../sim/events';

/** Hz. The pitch or cutoff moves exponentially from `from` to `to` across the layer. */
export interface Glide {
  readonly from: number;
  readonly to: number;
}

/** Times are seconds from the cue's start. `gain` is the peak, linear. Square and sawtooth are not in the type on purpose. */
export type Layer =
  | {
      readonly kind: 'tone';
      readonly wave: 'sine' | 'triangle';
      readonly freq: Glide;
      readonly gain: number;
      readonly attack: number;
      readonly release: number;
      readonly delay?: number;
    }
  | {
      readonly kind: 'noise';
      readonly filter: 'lowpass' | 'bandpass' | 'highpass';
      readonly freq: Glide;
      readonly q: number;
      readonly gain: number;
      readonly attack: number;
      readonly release: number;
      readonly delay?: number;
    };

export interface Sound {
  readonly layers: readonly Layer[];
  /** 0..1 send into the reverb. */
  readonly reverb: number;
}

export type Cue =
  | { readonly kind: 'sound'; readonly sound: Sound }
  | { readonly kind: 'slide'; readonly on: boolean }
  | { readonly kind: 'silent' };

/** The looped wall-slide hiss. */
export const SLIDE = {
  filter: { from: 1400, to: 1400 },
  q: 0.8,
  gain: 0.07,
  fadeIn: 0.12,
  fadeOut: 0.2,
} as const;

const SILENT: Cue = { kind: 'silent' };

const sound = (reverb: number, ...layers: Layer[]): Cue => ({ kind: 'sound', sound: { layers, reverb } });

const JUMP = sound(
  0.25,
  { kind: 'tone', wave: 'sine', freq: { from: 360, to: 600 }, gain: 0.22, attack: 0.008, release: 0.09 },
  { kind: 'noise', filter: 'lowpass', freq: { from: 900, to: 1800 }, q: 0.7, gain: 0.07, attack: 0.012, release: 0.1 },
);

const WALL_JUMP = sound(
  0.3,
  { kind: 'tone', wave: 'sine', freq: { from: 440, to: 780 }, gain: 0.2, attack: 0.006, release: 0.08 },
  { kind: 'tone', wave: 'triangle', freq: { from: 220, to: 330 }, gain: 0.07, attack: 0.006, release: 0.07 },
  { kind: 'noise', filter: 'bandpass', freq: { from: 1800, to: 900 }, q: 1.4, gain: 0.14, attack: 0.005, release: 0.07 },
);

const FALL_DEATH = sound(
  0.55,
  { kind: 'tone', wave: 'sine', freq: { from: 260, to: 70 }, gain: 0.26, attack: 0.03, release: 0.7 },
  { kind: 'noise', filter: 'lowpass', freq: { from: 300, to: 900 }, q: 0.6, gain: 0.12, attack: 0.3, release: 0.4 },
);

const THORN_DEATH = sound(
  0.4,
  { kind: 'tone', wave: 'triangle', freq: { from: 520, to: 160 }, gain: 0.2, attack: 0.005, release: 0.3 },
  { kind: 'noise', filter: 'bandpass', freq: { from: 3200, to: 1800 }, q: 1.8, gain: 0.16, attack: 0.004, release: 0.12 },
);

const SPORE_BLOOM = sound(
  0.9,
  { kind: 'tone', wave: 'sine', freq: { from: 392, to: 392 }, gain: 0.16, attack: 0.25, release: 1.1 },
  { kind: 'tone', wave: 'sine', freq: { from: 588, to: 588 }, gain: 0.1, attack: 0.3, release: 1.2, delay: 0.08 },
);

/** Three glassy notes rising, `step` seconds apart, from `root` Hz. */
function arpeggio(root: number, ratios: readonly number[], wave: 'sine' | 'triangle', step: number): Cue {
  return sound(
    0.7,
    ...ratios.map((ratio, n): Layer => ({
      kind: 'tone',
      wave,
      freq: { from: root * ratio, to: root * ratio },
      gain: 0.12 - 0.02 * n,
      attack: 0.006,
      release: 0.45 + 0.15 * n,
      delay: step * n,
    })),
    { kind: 'noise', filter: 'highpass', freq: { from: 5000, to: 7000 }, q: 0.7, gain: 0.03, attack: 0.01, release: 0.25 },
  );
}

/** Each potion has its own arpeggio: Feather high and open, Ember low and warm, Wisp quick, Lumen a wide bell. */
const POTION_TAKEN: Readonly<Record<PotionKind, Cue>> = {
  feather: arpeggio(784, [1, 1.25, 1.5], 'sine', 0.07),
  ember: arpeggio(330, [1, 1.2, 1.5], 'triangle', 0.08),
  wisp: arpeggio(660, [1, 1.5, 2], 'sine', 0.045),
  lumen: arpeggio(523, [1, 1.5, 2.25], 'sine', 0.1),
};

const POTION_ENDING = sound(0.3, { kind: 'tone', wave: 'triangle', freq: { from: 1320, to: 1250 }, gain: 0.05, attack: 0.004, release: 0.06 });

const POTION_ENDED = sound(
  0.6,
  { kind: 'tone', wave: 'sine', freq: { from: 660, to: 440 }, gain: 0.09, attack: 0.01, release: 0.4 },
  { kind: 'tone', wave: 'sine', freq: { from: 494, to: 330 }, gain: 0.06, attack: 0.01, release: 0.45, delay: 0.09 },
);

const SEED_TAKEN = sound(
  0.5,
  { kind: 'tone', wave: 'sine', freq: { from: 1047, to: 1047 }, gain: 0.11, attack: 0.005, release: 0.35 },
  { kind: 'tone', wave: 'sine', freq: { from: 1568, to: 1568 }, gain: 0.07, attack: 0.005, release: 0.4, delay: 0.06 },
);

/** A padded thump that gets louder and brighter the harder the fall, and stays well under clipping. */
function landing(speed: number): Cue {
  const hardness = 1 - Math.exp(-speed / 8);
  return sound(
    0.2,
    { kind: 'tone', wave: 'sine', freq: { from: 140, to: 50 }, gain: 0.08 + 0.22 * hardness, attack: 0.006, release: 0.14 },
    {
      kind: 'noise',
      filter: 'lowpass',
      freq: { from: 250 + 1400 * hardness, to: 120 },
      q: 0.7,
      gain: 0.03 + 0.12 * hardness,
      attack: 0.006,
      release: 0.1,
    },
  );
}

export function cueFor(event: RunEvent): Cue {
  switch (event.kind) {
    case 'jumped':
      return JUMP;
    case 'wallJumped':
      return WALL_JUMP;
    case 'landed':
      return landing(event.speed);
    case 'wallSlideStarted':
      return { kind: 'slide', on: true };
    case 'wallSlideEnded':
      return { kind: 'slide', on: false };
    case 'died':
      return event.cause === 'fall' ? FALL_DEATH : THORN_DEATH;
    case 'respawned':
      return SPORE_BLOOM;
    case 'potionTaken':
      return POTION_TAKEN[event.potion];
    case 'potionEnding':
      return POTION_ENDING;
    case 'potionEnded':
      return POTION_ENDED;
    case 'seedTaken':
      return SEED_TAKEN;
    case 'dashed':
    case 'lanternLit':
    case 'crumbleStarted':
    case 'crumbled':
    case 'restored':
    case 'powerUnlocked':
    case 'sectionEntered':
    case 'biomeFinished':
      return SILENT;
    default: {
      const unhandled: never = event;
      return unhandled;
    }
  }
}

export function soundLength(s: Sound): number {
  return Math.max(...s.layers.map((layer) => (layer.delay ?? 0) + layer.attack + layer.release));
}
