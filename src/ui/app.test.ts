import { describe, expect, it } from 'vitest';
import { bootOf, quitWorld, savesOnLeave, scorePlays, simSteps, transition, type AppAction, type AppState } from './app';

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
    expect(boot('', 'biome-2')).toEqual({ world: 'biome-2', home: 'biome-1', named: false, arrive: null });
    expect(boot('')).toEqual({ world: 'biome-1', home: 'biome-1', named: false, arrive: null });
  });

  it('boots a world named in the query over the save, and New Climb begins there', () => {
    expect(boot('?world=proving-wind', 'biome-2')).toEqual({ world: 'proving-wind', home: 'proving-wind', named: true, arrive: null });
  });

  it('boots a crossing straight into its run, and New Climb afterwards begins in Biome 1', () => {
    expect(boot('?world=biome-2&arrive=gamer', 'biome-1')).toEqual({ world: 'biome-2', home: 'biome-1', named: false, arrive: 'gamer' });
    expect(boot('?world=biome-2&arrive=sideways').arrive).toBeNull();
  });

  it('arrives only in a world over a gate, so a link to any other is a plain named world', () => {
    expect(boot('?world=test-tower&arrive=normal', 'biome-2')).toEqual({ world: 'test-tower', home: 'test-tower', named: true, arrive: null });
    expect(boot('?world=biome-1&arrive=gamer').arrive).toBeNull();
  });

  it("boots New Climb from another world's title straight into a run of Biome 1, whatever the save names", () => {
    expect(boot('?new=gamer', 'biome-2')).toEqual({ world: 'biome-1', home: 'biome-1', named: false, arrive: 'gamer' });
    expect(boot('?new=normal', 'biome-2').arrive).toBe('normal');
    expect(boot('?new=sideways', 'biome-2')).toEqual(boot('', 'biome-2'));
  });
});

describe('quitWorld', () => {
  const quit = (query: string, saved: Parameters<typeof bootOf>[1]) => quitWorld(bootOf(new URLSearchParams(query), saved), saved);

  it("shows the saved climb's title, so its Continue shows, from New Climb, a crossing or the title", () => {
    expect(quit('?new=gamer', 'biome-2')).toBe('biome-2');
    expect(quit('?new=normal', 'biome-2')).toBe('biome-2');
    expect(quit('?world=biome-2&arrive=gamer', 'biome-1')).toBe('biome-1');
    expect(quit('', 'biome-2')).toBe('biome-2');
  });

  it("shows Biome 1's title with no save, and a named world's own title whatever the save names", () => {
    expect(quit('?world=biome-2&arrive=gamer', null)).toBe('biome-1');
    expect(quit('?world=test-tower', 'biome-2')).toBe('test-tower');
    expect(quit('?world=biome-1', 'biome-2')).toBe('biome-1');
  });
});
