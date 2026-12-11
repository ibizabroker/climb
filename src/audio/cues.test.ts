import { describe, expect, it } from 'vitest';
import { POTION_KINDS, type EntityIndex } from '../level/entities';
import type { RunEvent } from '../sim/events';
import { cueFor, MENU_SOUNDS, soundLength, type Cue, type Layer } from './cues';
import { ROOT, SCALE } from './music';

const index = <K extends 'lantern' | 'crumbler' | 'hidden' | 'seed' | 'spark'>(n: number) => n as EntityIndex<K>;

const SAMPLES: Record<RunEvent['kind'], RunEvent> = {
  jumped: { kind: 'jumped' },
  wallJumped: { kind: 'wallJumped' },
  landed: { kind: 'landed', speed: 10 },
  wallSlideStarted: { kind: 'wallSlideStarted' },
  wallSlideEnded: { kind: 'wallSlideEnded' },
  dashed: { kind: 'dashed' },
  died: { kind: 'died', cause: 'fall' },
  respawned: { kind: 'respawned' },
  lanternLit: { kind: 'lanternLit', lantern: index(0) },
  lanternKindled: { kind: 'lanternKindled', lantern: index(0) },
  potionTaken: { kind: 'potionTaken', potion: 'ember' },
  potionEnding: { kind: 'potionEnding' },
  potionEnded: { kind: 'potionEnded' },
  crumbleStarted: { kind: 'crumbleStarted', crumbler: index(0) },
  crumbled: { kind: 'crumbled', crumbler: index(0) },
  restored: { kind: 'restored', crumbler: index(0) },
  rockBroke: { kind: 'rockBroke', rock: index(0) },
  powerUnlocked: { kind: 'powerUnlocked', power: 'dash' },
  seedTaken: { kind: 'seedTaken', seed: index(0) },
  sparkTaken: { kind: 'sparkTaken', spark: index(0) },
  sectionEntered: { kind: 'sectionEntered', section: 'a' },
  biomeFinished: { kind: 'biomeFinished', steps: 1 },
};

function layersOf(cue: Cue): readonly Layer[] {
  return cue.kind === 'sound' ? cue.sound.layers : [];
}

const landedCue = (speed: number) => layersOf(cueFor({ kind: 'landed', speed }));
const peak = (speed: number) => Math.max(...landedCue(speed).map((layer) => layer.gain));
const cutoff = (speed: number) => {
  const noise = landedCue(speed).find((layer) => layer.kind === 'noise');
  return noise ? noise.freq.from : NaN;
};

describe('cueFor', () => {
  it('sounds the three crumbler cues, each unlike the others', () => {
    const cues = [SAMPLES.crumbleStarted, SAMPLES.crumbled, SAMPLES.restored].map(cueFor);
    for (const cue of cues) expect(cue.kind).toBe('sound');
    expect(new Set(cues.map((cue) => JSON.stringify(cue))).size).toBe(3);
  });

  it('sounds every event: each one plays a sound or turns the slide loop', () => {
    for (const event of Object.values(SAMPLES)) expect(['sound', 'slide'], event.kind).toContain(cueFor(event).kind);
  });

  it('turns the wall slide loop on and off', () => {
    expect(cueFor(SAMPLES.wallSlideStarted)).toEqual({ kind: 'slide', on: true });
    expect(cueFor(SAMPLES.wallSlideEnded)).toEqual({ kind: 'slide', on: false });
  });

  it('sounds every potion event and the seed, with a different arpeggio per potion', () => {
    for (const event of [SAMPLES.potionEnding, SAMPLES.potionEnded, SAMPLES.seedTaken]) expect(cueFor(event).kind).toBe('sound');
    const taken = POTION_KINDS.map((potion) => JSON.stringify(cueFor({ kind: 'potionTaken', potion })));
    expect(new Set(taken).size).toBe(POTION_KINDS.length);
  });

  it('plays the unlock, the section chime, and the crown in the score\'s scale', () => {
    const pitchClass = (freq: number) => (((Math.round(69 + 12 * Math.log2(freq / 440)) - ROOT) % 12) + 12) % 12;
    for (const event of [SAMPLES.powerUnlocked, SAMPLES.sectionEntered, SAMPLES.biomeFinished]) {
      for (const layer of layersOf(cueFor(event))) {
        if (layer.kind === 'tone') expect(SCALE, event.kind).toContain(pitchClass(layer.freq.from));
      }
    }
  });

  it('makes the two deaths sound different', () => {
    expect(cueFor({ kind: 'died', cause: 'fall' })).not.toEqual(cueFor({ kind: 'died', cause: 'thorns' }));
  });

  it('lands louder and brighter the faster the fall, and never at full scale', () => {
    for (let speed = 0; speed < 40; speed++) {
      expect(peak(speed + 1)).toBeGreaterThan(peak(speed));
      expect(cutoff(speed + 1)).toBeGreaterThan(cutoff(speed));
    }
    expect(peak(40)).toBeLessThan(1);
  });

  it('measures a sound by its longest layer including delay', () => {
    const cue = cueFor(SAMPLES.respawned);
    if (cue.kind !== 'sound') throw new Error('respawn has no sound');
    expect(soundLength(cue.sound)).toBeCloseTo(0.08 + 0.3 + 1.2);
  });
});

describe('MENU_SOUNDS', () => {
  const sum = (cue: keyof typeof MENU_SOUNDS) => MENU_SOUNDS[cue].layers.reduce((total, layer) => total + layer.gain, 0);

  it('keeps every menu sound short and quieter than a jump, a hover quietest and a choice fullest', () => {
    const jump = layersOf(cueFor(SAMPLES.jumped)).reduce((total, layer) => total + layer.gain, 0);
    for (const cue of ['move', 'select', 'back'] as const) {
      expect(sum(cue)).toBeLessThan(jump);
      expect(soundLength(MENU_SOUNDS[cue])).toBeLessThan(0.5);
    }
    expect(sum('move')).toBeLessThan(sum('back'));
    expect(sum('back')).toBeLessThan(sum('select'));
  });
});
