import { describe, expect, it } from 'vitest';
import { savesOnLeave, scorePlays, simSteps, transition, type AppAction, type AppState } from './app';

const STATES: readonly AppState[] = [
  { kind: 'title' },
  { kind: 'newClimb' },
  { kind: 'playing' },
  { kind: 'paused' },
  { kind: 'finished' },
  { kind: 'settings', from: 'title' },
  { kind: 'settings', from: 'paused' },
  { kind: 'controls', from: 'title' },
  { kind: 'controls', from: 'paused' },
];

const ACTIONS: readonly AppAction[] = [
  { kind: 'newClimb' },
  { kind: 'continue' },
  { kind: 'start', mode: 'normal' },
  { kind: 'start', mode: 'hardcore' },
  { kind: 'pause' },
  { kind: 'finish' },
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
  newClimb: { 'start:normal': 'playing +start:normal', 'start:hardcore': 'playing +start:hardcore', back: 'title' },
  playing: { pause: 'paused', finish: 'finished' },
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
  it('plays the score in a climb, its menus and the end card, and not on the title screens', () => {
    expect(STATES.filter(scorePlays).map(label)).toEqual(['playing', 'paused', 'finished', 'settings<paused', 'controls<paused']);
  });
});

describe('savesOnLeave', () => {
  it('saves a live climb and its pause menus, and not the end card or the title screens', () => {
    expect(STATES.filter(savesOnLeave).map(label)).toEqual(['playing', 'paused', 'settings<paused', 'controls<paused']);
  });
});
