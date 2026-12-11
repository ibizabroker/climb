import type { PotionKind } from '../level/entities';
import type { RunEvent } from '../sim/events';
import { hz, ROOT } from './music';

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
  | { readonly kind: 'slide'; readonly on: boolean };

/** The looped wall-slide hiss. */
export const SLIDE = {
  filter: { from: 1400, to: 1400 },
  q: 0.8,
  gain: 0.07,
  fadeIn: 0.12,
  fadeOut: 0.2,
} as const;

export const DUCKS: ReadonlySet<RunEvent['kind']> = new Set(['died', 'powerUnlocked']);

const sound = (reverb: number, ...layers: Layer[]): Cue => ({ kind: 'sound', sound: { layers, reverb } });

const D3 = hz(ROOT + 12);
const A3 = hz(ROOT + 19);
const D4 = hz(ROOT + 24);
const F4 = hz(ROOT + 27);
const A4 = hz(ROOT + 31);
const C5 = hz(ROOT + 34);
const D5 = hz(ROOT + 36);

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

/** Three soft bells climbing a fifth apart, a little behind each other, so a lantern blooming sounds like a light opening. */
const LANTERN_LIT = sound(
  0.85,
  { kind: 'tone', wave: 'sine', freq: { from: 523, to: 523 }, gain: 0.15, attack: 0.012, release: 1.0 },
  { kind: 'tone', wave: 'sine', freq: { from: 784, to: 784 }, gain: 0.1, attack: 0.012, release: 1.1, delay: 0.09 },
  { kind: 'tone', wave: 'triangle', freq: { from: 1047, to: 1047 }, gain: 0.05, attack: 0.012, release: 1.2, delay: 0.18 },
);

const CRUMBLE_STARTED = sound(
  0.3,
  { kind: 'tone', wave: 'triangle', freq: { from: 120, to: 90 }, gain: 0.05, attack: 0.04, release: 0.35 },
  { kind: 'noise', filter: 'lowpass', freq: { from: 420, to: 260 }, q: 0.9, gain: 0.07, attack: 0.04, release: 0.35 },
);

const CRUMBLED = sound(
  0.45,
  { kind: 'tone', wave: 'sine', freq: { from: 180, to: 60 }, gain: 0.14, attack: 0.01, release: 0.4 },
  { kind: 'noise', filter: 'lowpass', freq: { from: 1100, to: 200 }, q: 0.7, gain: 0.16, attack: 0.01, release: 0.5 },
);

const RESTORED = sound(
  0.6,
  { kind: 'tone', wave: 'sine', freq: { from: 330, to: 330 }, gain: 0.08, attack: 0.06, release: 0.5 },
  { kind: 'tone', wave: 'sine', freq: { from: 495, to: 495 }, gain: 0.05, attack: 0.06, release: 0.55, delay: 0.09 },
);

/** A dry snap over a low knock on the score's root. Short and quiet, because a chase breaks many in a row. */
const ROCK_BROKE = sound(
  0.3,
  { kind: 'noise', filter: 'bandpass', freq: { from: 2100, to: 700 }, q: 1.2, gain: 0.08, attack: 0.003, release: 0.06 },
  { kind: 'tone', wave: 'triangle', freq: { from: A3, to: D3 }, gain: 0.07, attack: 0.004, release: 0.13 },
  { kind: 'noise', filter: 'lowpass', freq: { from: 900, to: 250 }, q: 0.7, gain: 0.06, attack: 0.01, release: 0.2, delay: 0.03 },
);

/** A short rush of air that rises with the dash. */
const DASH = sound(
  0.3,
  { kind: 'noise', filter: 'bandpass', freq: { from: 700, to: 3400 }, q: 1.1, gain: 0.16, attack: 0.012, release: 0.17 },
  { kind: 'tone', wave: 'sine', freq: { from: 300, to: 520 }, gain: 0.08, attack: 0.01, release: 0.12 },
);

/** The score's root chord rolled upward as the shrine's spore reaches Umbo, so the unlock sits inside the music. */
const POWER_UNLOCKED = sound(
  0.9,
  { kind: 'tone', wave: 'sine', freq: { from: D4, to: D4 }, gain: 0.13, attack: 0.04, release: 1.6 },
  { kind: 'tone', wave: 'sine', freq: { from: F4, to: F4 }, gain: 0.1, attack: 0.04, release: 1.5, delay: 0.09 },
  { kind: 'tone', wave: 'sine', freq: { from: A4, to: A4 }, gain: 0.09, attack: 0.04, release: 1.4, delay: 0.18 },
  { kind: 'tone', wave: 'triangle', freq: { from: D5, to: D5 }, gain: 0.05, attack: 0.05, release: 1.3, delay: 0.27 },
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

/** A low warm tone under the lantern's bells, so a socket a spark lit sounds fuller than a fixed lantern. */
const LANTERN_KINDLED = sound(0.6, { kind: 'tone', wave: 'sine', freq: { from: 262, to: 262 }, gain: 0.12, attack: 0.04, release: 1.4, delay: 0.05 });

const SEED_TAKEN = sound(
  0.5,
  { kind: 'tone', wave: 'sine', freq: { from: 1047, to: 1047 }, gain: 0.11, attack: 0.005, release: 0.35 },
  { kind: 'tone', wave: 'sine', freq: { from: 1568, to: 1568 }, gain: 0.07, attack: 0.005, release: 0.4, delay: 0.06 },
);

export const bell = (freq: number, gain: number, delay: number, release: number): Layer => ({
  kind: 'tone',
  wave: 'sine',
  freq: { from: freq, to: freq },
  gain,
  attack: 0.02,
  release,
  delay,
});

const SECTION_CHIME = sound(0.8, bell(A4, 0.07, 0, 1.4), bell(D5, 0.06, 0.2, 1.8));

const CROWN_BLOOM = sound(
  0.9,
  { kind: 'tone', wave: 'triangle', freq: { from: D3, to: D3 }, gain: 0.12, attack: 0.4, release: 3.5 },
  bell(A3, 0.09, 0.15, 3.4),
  bell(D4, 0.08, 0.3, 3.3),
  bell(F4, 0.07, 0.45, 3.2),
  bell(C5, 0.05, 0.6, 3),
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

export type MenuCue = 'move' | 'select' | 'back';

/** Soft wooden plucks on the score's own notes, quieter than any game cue, so a menu never beeps. */
export const MENU_SOUNDS: Readonly<Record<MenuCue, Sound>> = {
  move: {
    reverb: 0.2,
    layers: [
      { kind: 'tone', wave: 'triangle', freq: { from: A4, to: A4 * 0.97 }, gain: 0.05, attack: 0.004, release: 0.09 },
      { kind: 'noise', filter: 'bandpass', freq: { from: 1500, to: 700 }, q: 1.2, gain: 0.025, attack: 0.002, release: 0.035 },
    ],
  },
  select: {
    reverb: 0.4,
    layers: [
      { kind: 'tone', wave: 'triangle', freq: { from: D4, to: D4 }, gain: 0.1, attack: 0.004, release: 0.22 },
      { kind: 'tone', wave: 'sine', freq: { from: A4, to: A4 }, gain: 0.07, attack: 0.004, release: 0.3, delay: 0.06 },
      { kind: 'noise', filter: 'lowpass', freq: { from: 700, to: 250 }, q: 0.7, gain: 0.05, attack: 0.004, release: 0.08 },
    ],
  },
  back: {
    reverb: 0.3,
    layers: [
      { kind: 'tone', wave: 'triangle', freq: { from: A3, to: A3 * 0.94 }, gain: 0.07, attack: 0.004, release: 0.16 },
      { kind: 'noise', filter: 'lowpass', freq: { from: 600, to: 250 }, q: 0.7, gain: 0.03, attack: 0.004, release: 0.06 },
    ],
  },
};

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
    case 'sectionEntered':
      return SECTION_CHIME;
    case 'biomeFinished':
      return CROWN_BLOOM;
    case 'crumbleStarted':
      return CRUMBLE_STARTED;
    case 'crumbled':
      return CRUMBLED;
    case 'restored':
      return RESTORED;
    case 'rockBroke':
      return ROCK_BROKE;
    case 'potionTaken':
      return POTION_TAKEN[event.potion];
    case 'potionEnding':
      return POTION_ENDING;
    case 'potionEnded':
      return POTION_ENDED;
    case 'seedTaken':
    case 'sparkTaken':
      return SEED_TAKEN;
    case 'dashed':
      return DASH;
    case 'powerUnlocked':
      return POWER_UNLOCKED;
    case 'lanternLit':
      return LANTERN_LIT;
    case 'lanternKindled':
      return LANTERN_KINDLED;
    default: {
      const unhandled: never = event;
      return unhandled;
    }
  }
}

export function soundLength(s: Sound): number {
  return Math.max(...s.layers.map((layer) => (layer.delay ?? 0) + layer.attack + layer.release));
}
