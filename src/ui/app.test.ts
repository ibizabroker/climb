import { describe, expect, it } from 'vitest';
import { bootOf, savesOnLeave, scorePlays, simSteps, transition, type AppAction, type AppState } from './app';

const STATES: readonly AppState[] = [
  { kind: 'title' },
  { kind: 'newClimb' },
  { kind: 'playing' },
  { kind: 'paused' },
  { kind: 'finished' },
  { kind: 'crossing' },
  { kind: 'settings', from: 'title' },
  { kind: 'settings', from: 'paused' },
  { kind: 'controls', from: 'title' },
  { kind: 'controls', from: 'paused' },
];

const ACTIONS: readonly AppAction[] = [
  { kind: 'newClimb' },
  { kind: 'continue' },
  { kind: 'start', mode: 'normal' },
  { kind: 'start', mode: 'gamer' },
  { kind: 'pause' },
  { kind: 'finish' },
  { kind: 'cross' },
  { kind: 'resume' },
  { kind: 'restart' },
  { kind: 'quit' },
  { kind: 'settings' },
  { kind: 'controls' },
  { kind: 'back' },
];

const label = (s: AppState) => (s.kind === 'settings' || s.kind === 'controls' ? `${s.kind}<${s.from}` : s.kind);

/** Every state and action pair, written out, so a new transition has to show up here. */
const EXPECTED: Record<string, Partial<Record<string, string>>> = {
  title: { newClimb: 'newClimb', continue: 'playing +continue', settings: 'settings<title' },
  newClimb: { 'start:normal': 'playing +start:normal', 'start:gamer': 'playing +start:gamer', back: 'title' },
  playing: { pause: 'paused', finish: 'finished', cross: 'crossing' },
  finished: { quit: 'title +quit' },
  paused: {
    resume: 'playing',
    back: 'playing',
    restart: 'playing +restart',
    quit: 'title +quit',
    settings: 'settings<paused',
  },
  'settings<title': { controls: 'controls<title', back: 'title' },
  'settings<paused': { controls: 'controls<paused', back: 'paused' },
  'controls<title': { back: 'settings<title' },
  'controls<paused': { back: 'settings<paused' },
};

describe('transition', () => {
  for (const state of STATES) {
    for (const action of ACTIONS) {
      const key = action.kind === 'start' ? `start:${action.mode}` : action.kind;
      it(`${label(state)} on ${key}`, () => {
        const { state: next, effect } = transition(state, action);
        const got = `${label(next)}${effect ? ` +${effect.kind}${effect.kind === 'start' ? `:${effect.mode}` : ''}` : ''}`;
        expect(got).toBe(EXPECTED[label(state)]?.[key] ?? label(state));
      });
    }
  }
});

describe('simSteps', () => {
  it('steps the sim only while playing', () => {
    expect(STATES.filter(simSteps).map(label)).toEqual(['playing']);
  });
});

describe('scorePlays', () => {
  it('plays the score in a climb, its menus, the end card and a crossing, and not on the title screens', () => {
    expect(STATES.filter(scorePlays).map(label)).toEqual(['playing', 'paused', 'finished', 'crossing', 'settings<paused', 'controls<paused']);
  });
});

describe('savesOnLeave', () => {
  it('saves a live climb and its pause menus, and not the end card or the title screens', () => {
    expect(STATES.filter(savesOnLeave).map(label)).toEqual(['playing', 'paused', 'settings<paused', 'controls<paused']);
  });
});

describe('bootOf', () => {
  const boot = (query: string, saved: Parameters<typeof bootOf>[1] = null) => bootOf(new URLSearchParams(query), saved);

  it("boots the saved climb's world, and New Climb begins in Biome 1", () => {
    expect(boot('', 'biome-2')).toEqual({ world: 'biome-2', home: 'biome-1', arrive: null });
    expect(boot('')).toEqual({ world: 'biome-1', home: 'biome-1', arrive: null });
  });

  it('boots a world named in the query over the save, and New Climb begins there', () => {
    expect(boot('?world=proving-wind', 'biome-2')).toEqual({ world: 'proving-wind', home: 'proving-wind', arrive: null });
  });

  it('boots a crossing straight into its run, and New Climb afterwards begins in Biome 1', () => {
    expect(boot('?world=biome-2&arrive=gamer', 'biome-1')).toEqual({ world: 'biome-2', home: 'biome-1', arrive: 'gamer' });
    expect(boot('?world=biome-2&arrive=sideways').arrive).toBeNull();
  });
});
