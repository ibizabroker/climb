import { describe, expect, it } from 'vitest';
import { atTitle, bootOf, handoffOf, quitWorld, savesOnLeave, scorePlays, simSteps, transition, type AppAction, type AppState } from './app';

const STATES: readonly AppState[] = [
  { kind: 'title' },
  { kind: 'newClimb' },
  { kind: 'playing' },
  { kind: 'paused' },
  { kind: 'learning', power: 'dash' },
  { kind: 'scene' },
  { kind: 'film' },
  { kind: 'finished' },
  { kind: 'crossing' },
  { kind: 'settings', from: 'title' },
  { kind: 'settings', from: 'paused' },
  { kind: 'controls', from: 'title', direct: false },
  { kind: 'controls', from: 'paused', direct: false },
  { kind: 'controls', from: 'paused', direct: true },
];

const ACTIONS: readonly AppAction[] = [
  { kind: 'newClimb' },
  { kind: 'continue' },
  { kind: 'start', mode: 'normal' },
  { kind: 'start', mode: 'gamer' },
  { kind: 'pause' },
  { kind: 'learn', power: 'glide' },
  { kind: 'learned' },
  { kind: 'finish' },
  { kind: 'cross' },
  { kind: 'scene' },
  { kind: 'film' },
  { kind: 'filmed' },
  { kind: 'resume' },
  { kind: 'restart' },
  { kind: 'quit' },
  { kind: 'settings' },
  { kind: 'controls' },
  { kind: 'back' },
];

describe('the title scene', () => {
  it('stands behind the title and the screens opened from it, and behind no other', () => {
    expect(STATES.filter(atTitle).map(label)).toEqual(['title', 'newClimb', 'settings<title', 'controls<title']);
  });
});

const label = (s: AppState) =>
  s.kind === 'settings' ? `settings<${s.from}` : s.kind === 'controls' ? `controls<${s.from}${s.direct ? '!' : ''}` : s.kind;

/** Every state and action pair, written out, so a new transition has to show up here. */
const EXPECTED: Record<string, Partial<Record<string, string>>> = {
  title: { newClimb: 'newClimb', continue: 'playing +continue', settings: 'settings<title' },
  newClimb: { 'start:normal': 'playing +start:normal', 'start:gamer': 'playing +start:gamer', back: 'title' },
  playing: { pause: 'paused', learn: 'learning', finish: 'finished', cross: 'crossing', scene: 'scene', film: 'film' },
  learning: { learned: 'playing' },
  scene: { finish: 'finished', cross: 'crossing', film: 'film' },
  film: { filmed: 'playing', finish: 'finished', cross: 'crossing', scene: 'scene' },
  finished: { quit: 'title +quit' },
  paused: {
    resume: 'playing',
    back: 'playing',
    restart: 'playing +restart',
    quit: 'title +quit',
    settings: 'settings<paused',
    controls: 'controls<paused!',
  },
  'settings<title': { controls: 'controls<title', back: 'title' },
  'settings<paused': { controls: 'controls<paused', back: 'paused' },
  'controls<title': { back: 'settings<title' },
  'controls<paused': { back: 'settings<paused' },
  'controls<paused!': { back: 'paused' },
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
  it('steps the sim only while playing, so a film stops it', () => {
    expect(STATES.filter(simSteps).map(label)).toEqual(['playing']);
  });
});

describe('scorePlays', () => {
  it('plays the score in a climb, its menus, a scene, the end card and a crossing, and not under a film or on the title screens', () => {
    expect(STATES.filter(scorePlays).map(label)).toEqual(['playing', 'paused', 'learning', 'scene', 'finished', 'crossing', 'settings<paused', 'controls<paused', 'controls<paused!']);
  });
});

describe('savesOnLeave', () => {
  it('saves a live climb, its ability card and its pause menus, and not the end card or the title screens', () => {
    expect(STATES.filter(savesOnLeave).map(label)).toEqual(['playing', 'paused', 'learning', 'settings<paused', 'controls<paused', 'controls<paused!']);
  });
});

describe('bootOf', () => {
  it("boots the saved climb's world, and New Climb begins in Biome 1", () => {
    expect(bootOf(null, null, 'biome-2')).toEqual({ world: 'biome-2', home: 'biome-1', named: false, arrive: null, earlier: {} });
    expect(bootOf(null, null, null)).toEqual({ world: 'biome-1', home: 'biome-1', named: false, arrive: null, earlier: {} });
  });

  it('boots a named world over the save, and New Climb begins there', () => {
    expect(bootOf(null, 'proving-wind', 'biome-2')).toEqual({ world: 'proving-wind', home: 'proving-wind', named: true, arrive: null, earlier: {} });
  });

  it('boots a handoff straight into its run, and New Climb afterwards begins in Biome 1', () => {
    expect(bootOf({ world: 'biome-2', arrive: 'gamer', earlier: { 'biome-1': 90 } }, null, 'biome-1')).toEqual({ world: 'biome-2', home: 'biome-1', named: false, arrive: 'gamer', earlier: { 'biome-1': 90 } });
    expect(bootOf({ world: 'biome-1', arrive: 'normal', earlier: {} }, null, 'biome-2')).toEqual({ world: 'biome-1', home: 'biome-1', named: false, arrive: 'normal', earlier: {} });
  });
});

describe('handoffOf', () => {
  it('takes a run in a world of the climb, and nothing else', () => {
    expect(handoffOf({ world: 'biome-2', arrive: 'gamer', earlier: {} })).toEqual({ world: 'biome-2', arrive: 'gamer', earlier: {} });
    expect(handoffOf({ world: 'biome-1', arrive: 'normal', earlier: {} })).toEqual({ world: 'biome-1', arrive: 'normal', earlier: {} });
    expect(handoffOf({ world: 'biome-2', arrive: 'gamer', earlier: { 'biome-1': 90 } })?.earlier).toEqual({ 'biome-1': 90 });
    expect(handoffOf({ world: 'biome-2', arrive: 'gamer' })?.earlier).toEqual({});
    for (const state of [null, 'biome-2', {}, { world: 'biome-2' }, { world: 'biome-2', arrive: 'sideways' }, { world: 'test-tower', arrive: 'normal', earlier: {} }]) {
      expect(handoffOf(state)).toBeNull();
    }
  });
});

describe('quitWorld', () => {
  it("shows the saved climb's title, so its Continue shows, after a handoff or from the title", () => {
    expect(quitWorld(bootOf({ world: 'biome-1', arrive: 'gamer', earlier: {} }, null, 'biome-2'), 'biome-2')).toBe('biome-2');
    expect(quitWorld(bootOf({ world: 'biome-2', arrive: 'gamer', earlier: {} }, null, 'biome-1'), 'biome-1')).toBe('biome-1');
    expect(quitWorld(bootOf(null, null, 'biome-2'), 'biome-2')).toBe('biome-2');
  });

  it("shows Biome 1's title with no save, and a named world's own title whatever the save names", () => {
    expect(quitWorld(bootOf({ world: 'biome-2', arrive: 'gamer', earlier: {} }, null, null), null)).toBe('biome-1');
    expect(quitWorld(bootOf(null, 'test-tower', 'biome-2'), 'biome-2')).toBe('test-tower');
  });
});
