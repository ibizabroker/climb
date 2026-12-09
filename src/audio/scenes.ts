import { BEAT } from '../game/ending';
import { LATE, PART } from '../game/parting';
import { bell, type Layer, type Sound } from './cues';
import { hz, ROOT } from './music';

export interface TimedSound {
  /** Seconds from the scene's start. */
  readonly at: number;
  readonly sound: Sound;
}

const note = (semitones: number) => hz(ROOT + semitones);
const sounds = (at: number, reverb: number, ...layers: Layer[]): TimedSound => ({ at, sound: { layers, reverb } });
const tone = (from: number, to: number, gain: number, attack: number, release: number, delay = 0): Layer => ({ kind: 'tone', wave: 'sine', freq: { from, to }, gain, attack, release, delay });
const air = (filter: 'lowpass' | 'bandpass', from: number, to: number, gain: number, attack: number, release: number): Layer => ({ kind: 'noise', filter, freq: { from, to }, q: 0.8, gain, attack, release });
/** Two soft thumps, low enough to feel and with an octave a phone can play. */
const heart = (at: number, gain: number) =>
  sounds(at, 0.3, tone(74, 48, gain, 0.01, 0.16), tone(148, 96, gain * 0.35, 0.01, 0.12), tone(66, 44, gain * 0.7, 0.01, 0.2, 0.2), tone(132, 88, gain * 0.25, 0.01, 0.14, 0.2));

/** Silence and a heartbeat until they touch, one low D when the crown settles, then D major, heard nowhere else in the game. */
export const ENDING_SOUNDS: readonly TimedSound[] = [
  sounds(0, 0.9, bell(note(31), 0.06, 0, 1.2), bell(note(36), 0.05, 0.2, 1)),
  sounds(BEAT.drop, 0.6, tone(note(24), note(19), 0.12, 0.02, 0.45), air('lowpass', 500, 160, 0.1, 0.01, 0.16)),
  sounds(BEAT.climb, 0.9, air('bandpass', 180, 320, 0.09, 0.9, 0.8)),
  heart(BEAT.walk, 0.26),
  heart(BEAT.walk + 0.85, 0.28),
  heart(BEAT.walk + 1.65, 0.3),
  heart(BEAT.wait, 0.33),
  sounds(BEAT.dark - 0.2, 0.9, tone(150, 40, 0.34, 0.12, 0.8), air('lowpass', 900, 90, 0.16, 0.14, 0.6)),
  sounds(BEAT.heal, 0.9, bell(note(24), 0.09, 0, 2.2), bell(note(28), 0.08, 0.13, 2.2), bell(note(31), 0.08, 0.26, 2.2), bell(note(36), 0.07, 0.39, 2.4)),
  sounds(BEAT.rise, 0.9, tone(note(24), note(36), 0.045, 0.6, 0.6)),
  sounds(BEAT.crowned, 0.7, tone(note(0), note(0), 0.34, 0.01, 2.6), tone(note(12), note(12), 0.16, 0.01, 2.2), bell(note(40), 0.04, 0.02, 1.6)),
  sounds(BEAT.split, 0.8, air('bandpass', 260, 4200, 0.2, 1.1, 0.8), air('lowpass', 120, 500, 0.12, 0.8, 1.1)),
  sounds(BEAT.pullBack, 0.9, ...[0, 12, 19, 24, 28, 31].map((s, i) => tone(note(s), note(s), 0.1 - 0.008 * i, 1.3 + 0.12 * i, 3.6)), bell(note(36), 0.07, 1.5, 3), bell(note(40), 0.06, 2, 3)),
  sounds(BEAT.fall, 0.9, air('bandpass', 1500, 320, 0.08, 1.2, 2.8), ...[40, 36, 33, 31, 28, 24, 21, 19].map((s, i) => bell(note(s), 0.055, 0.5 + 0.44 * i, 1.6))),
  sounds(BEAT.land, 0.9, bell(note(36), 0.1, 0, 2.2), bell(note(24), 0.07, 0, 2)),
  sounds(BEAT.sprout, 0.3, tone(260, 520, 0.14, 0.01, 0.1)),
  sounds(BEAT.wake, 0.7, bell(note(43), 0.045, 0, 0.6), bell(note(48), 0.045, 0.5, 0.9)),
];

const hop = (at: number, low: number) => sounds(at, 0.5, tone(360 * low, 600 * low, 0.2, 0.008, 0.12), tone(180 * low, 300 * low, 0.1, 0.008, 0.12));
const through = (at: number, low: number) => sounds(at, 0.9, bell(note(31 - low), 0.08, 0, 1), bell(note(36 - low), 0.07, 0.12, 1.4));

/** The gate's chord goes sour as the shadow tears off. Then silence and a heartbeat, where all he does sounds again a beat late and an octave down. */
export const PARTING_SOUNDS: readonly TimedSound[] = [
  sounds(PART.light, 0.9, air('bandpass', 300, 1800, 0.1, 0.7, 0.8)),
  sounds(PART.tear, 0.9, tone(150, 40, 0.34, 0.06, 0.8), air('lowpass', 1400, 90, 0.18, 0.05, 0.6), tone(note(25), note(24), 0.06, 0.1, 1.2)),
  sounds(PART.eye, 0.8, tone(note(12), note(12), 0.12, 0.02, 0.9), tone(note(18), note(18), 0.08, 0.02, 0.9)),
  sounds(PART.rise, 0.9, air('bandpass', 180, 700, 0.12, 0.45, 0.4), tone(48, 110, 0.2, 0.5, 0.25)),
  heart(PART.look, 0.3),
  hop(PART.hop, 1),
  heart(PART.hop + 0.6, 0.32),
  hop(PART.hop + LATE, 0.5),
  through(PART.go + 0.35, 0),
  heart(PART.go + 0.75, 0.33),
  through(PART.go + LATE + 0.85, 12),
];
