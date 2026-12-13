import { DEFAULT_WORLD, WORLD_ABOVE, type WorldId } from '../level/worlds';
import type { Power } from '../level/entities';
import type { RunMode } from '../sim/run-types';
import { parseSplits, type Splits } from '../store/climbs';

/** Which screen the app shows. The sim steps only in `playing`, and the title and its screens hide the world. */
export type AppState =
  | { readonly kind: 'title' }
  /** New Climb's choice between Normal and Gamer. */
  | { readonly kind: 'newClimb' }
  | { readonly kind: 'playing' }
  | { readonly kind: 'paused' }
  /** A power just unlocked: the world holds still and dims around the card that shows its keys, until a press closes it. */
  | { readonly kind: 'learning'; readonly power: Power }
  /** A scene plays with no control: the crown's leads to the end card, and the shadow's to the crossing. */
  | { readonly kind: 'scene' }
  /** A pre-rendered film plays over the game, with no control and no clock, the sim and the score stopped. It leads to play, the end card, the crossing, or the scene a failed film was to replace. */
  | { readonly kind: 'film' }
  /** The end card, over the gate or the ending's last picture. */
  | { readonly kind: 'finished' }
  /** Through a gate with a world above it: the screen fades out, and the next world boots behind the dark. */
  | { readonly kind: 'crossing' }
  | { readonly kind: 'settings'; readonly from: 'title' | 'paused' }
  | { readonly kind: 'controls'; readonly from: 'title' | 'paused'; readonly direct: boolean };

export type AppAction =
  | { readonly kind: 'newClimb' }
  | { readonly kind: 'continue' }
  | { readonly kind: 'start'; readonly mode: RunMode }
  | { readonly kind: 'pause' }
  | { readonly kind: 'learn'; readonly power: Power }
  | { readonly kind: 'learned' }
  | { readonly kind: 'finish' }
  | { readonly kind: 'cross' }
  | { readonly kind: 'scene' }
  | { readonly kind: 'film' }
  /** The film is over: play begins. */
  | { readonly kind: 'filmed' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'restart' }
  | { readonly kind: 'quit' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'controls' }
  | { readonly kind: 'back' };

/** What the game does to the run on a transition. */
export type RunEffect =
  | { readonly kind: 'start'; readonly mode: RunMode }
  | { readonly kind: 'continue' }
  | { readonly kind: 'restart' }
  | { readonly kind: 'quit' };

export interface Transition {
  readonly state: AppState;
  readonly effect?: RunEffect;
}

export const TITLE: AppState = { kind: 'title' };
export const PLAYING: AppState = { kind: 'playing' };
export const FILM: AppState = { kind: 'film' };

export const simSteps = (state: AppState): boolean => state.kind === 'playing';

/** The climb's menus, its scenes, its end card and a crossing keep the score playing, so the gate's ending chord rings out. */
export const scorePlays = (state: AppState): boolean => savesOnLeave(state) || state.kind === 'scene' || state.kind === 'finished' || state.kind === 'crossing';

/** The title, and every screen opened from it. */
export const atTitle = (state: AppState): boolean =>
  state.kind === 'title' || state.kind === 'newClimb' || ((state.kind === 'settings' || state.kind === 'controls') && state.from === 'title');

/** A live climb is worth saving when the player leaves it; the end card is past saving, and quitting there must not rewrite the save. */
export const savesOnLeave = (state: AppState): boolean =>
  state.kind === 'playing' || state.kind === 'paused' || state.kind === 'learning' || ((state.kind === 'settings' || state.kind === 'controls') && state.from === 'paused');

/** An action the current screen does not offer leaves the state as it is. */
export function transition(state: AppState, action: AppAction): Transition {
  const stay = { state };
  switch (state.kind) {
    case 'title':
      if (action.kind === 'newClimb') return { state: { kind: 'newClimb' } };
      if (action.kind === 'continue') return { state: PLAYING, effect: { kind: 'continue' } };
      if (action.kind === 'settings') return { state: { kind: 'settings', from: 'title' } };
      return stay;
    case 'newClimb':
      if (action.kind === 'start') return { state: PLAYING, effect: { kind: 'start', mode: action.mode } };
      if (action.kind === 'back') return { state: TITLE };
      return stay;
    case 'playing':
      if (action.kind === 'pause') return { state: { kind: 'paused' } };
      if (action.kind === 'learn') return { state: { kind: 'learning', power: action.power } };
      if (action.kind === 'finish') return { state: { kind: 'finished' } };
      if (action.kind === 'cross') return { state: { kind: 'crossing' } };
      if (action.kind === 'scene') return { state: { kind: 'scene' } };
      if (action.kind === 'film') return { state: FILM };
      return stay;
    case 'learning':
      return action.kind === 'learned' ? { state: PLAYING } : stay;
    case 'scene':
      if (action.kind === 'finish') return { state: { kind: 'finished' } };
      if (action.kind === 'film') return { state: FILM };
      return action.kind === 'cross' ? { state: { kind: 'crossing' } } : stay;
    case 'film':
      if (action.kind === 'filmed') return { state: PLAYING };
      if (action.kind === 'scene') return { state: { kind: 'scene' } };
      if (action.kind === 'finish') return { state: { kind: 'finished' } };
      return action.kind === 'cross' ? { state: { kind: 'crossing' } } : stay;
    case 'crossing':
      return stay;
    case 'finished':
      return action.kind === 'quit' ? { state: TITLE, effect: { kind: 'quit' } } : stay;
    case 'paused':
      switch (action.kind) {
        case 'resume':
        case 'back':
          return { state: PLAYING };
        case 'restart':
          return { state: PLAYING, effect: { kind: 'restart' } };
        case 'quit':
          return { state: TITLE, effect: { kind: 'quit' } };
        case 'settings':
          return { state: { kind: 'settings', from: 'paused' } };
        case 'controls':
          return { state: { kind: 'controls', from: 'paused', direct: true } };
        default:
          return stay;
      }
    case 'settings':
      if (action.kind === 'controls') return { state: { kind: 'controls', from: state.from, direct: false } };
      return action.kind === 'back' ? { state: state.from === 'title' ? TITLE : { kind: 'paused' } } : stay;
    case 'controls':
      if (action.kind !== 'back') return stay;
      return { state: state.direct ? { kind: 'paused' } : { kind: 'settings', from: state.from } };
  }
}

/** Which world the page shows, and which world New Climb begins in. */
export interface Boot {
  readonly world: WorldId;
  /** New Climb's world. A page booted by a save or a handoff begins a new climb at the bottom of the climb. */
  readonly home: WorldId;
  /** Whether the dev server's `?world=` named the world, so Quit keeps it whatever world the save names. */
  readonly named: boolean;
  /** A run that starts at the world's spawn as the page loads, with no title screen: a crossing's, or New Climb's. */
  readonly arrive: RunMode | null;
  /** The biomes this run has already climbed. */
  readonly earlier: Splits;
}

/** The run one page load leaves the next: a gate's crossing, or New Climb from another world's title. */
export interface Handoff {
  readonly world: WorldId;
  readonly arrive: RunMode;
  /** The biomes the run has already climbed, so its clock goes on. */
  readonly earlier: Splits;
}

/** The worlds a handoff may name: the bottom of the climb, and those a gate leads into. */
const CLIMB: readonly unknown[] = [DEFAULT_WORLD, ...Object.values(WORLD_ABOVE)];

/** The handoff in `history.state`, which lasts through a reload and which no link can set. */
export function handoffOf(state: unknown): Handoff | null {
  if (typeof state !== 'object' || state === null) return null;
  const { world, arrive, earlier } = state as Partial<Record<keyof Handoff, unknown>>;
  return CLIMB.includes(world) && (arrive === 'normal' || arrive === 'gamer') ? { world: world as WorldId, arrive, earlier: parseSplits(earlier) } : null;
}

/** A handoff boots its run. Otherwise the world `?world=` named on the dev server boots, and then the saved climb's. */
export function bootOf(handoff: Handoff | null, named: WorldId | null, saved: WorldId | null): Boot {
  if (handoff) return { ...handoff, home: DEFAULT_WORLD, named: false };
  if (named) return { world: named, home: named, named: true, arrive: null, earlier: {} };
  return { world: saved ?? DEFAULT_WORLD, home: DEFAULT_WORLD, named: false, arrive: null, earlier: {} };
}

/** The world whose title Quit shows: a named world's own, or else the one a page with no query boots, so a save's Continue shows. */
export const quitWorld = (boot: Boot, saved: WorldId | null): WorldId => (boot.named ? boot.world : (saved ?? DEFAULT_WORLD));
