import { DEFAULT_WORLD, worldIdOf, type WorldId } from '../level/worlds';
import type { RunMode } from '../sim/run-types';

/** Which screen the app shows. The world draws behind every one of them, and the sim steps only in `playing`. */
export type AppState =
  | { readonly kind: 'title' }
  /** New Climb's choice between Normal and Gamer. */
  | { readonly kind: 'newClimb' }
  | { readonly kind: 'playing' }
  | { readonly kind: 'paused' }
  /** The biome's end card over the frozen crown. */
  | { readonly kind: 'finished' }
  /** Through a gate with a world above it: the screen fades out, and the next world boots behind the dark. */
  | { readonly kind: 'crossing' }
  | { readonly kind: 'settings'; readonly from: 'title' | 'paused' }
  /** The keyboard's key caps, opened from settings on screens that have a keyboard. */
  | { readonly kind: 'controls'; readonly from: 'title' | 'paused' };

export type AppAction =
  | { readonly kind: 'newClimb' }
  | { readonly kind: 'continue' }
  | { readonly kind: 'start'; readonly mode: RunMode }
  | { readonly kind: 'pause' }
  | { readonly kind: 'finish' }
  | { readonly kind: 'cross' }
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

export const simSteps = (state: AppState): boolean => state.kind === 'playing';

/** The climb's menus, its end card and a crossing keep the score playing, so the gate's ending chord rings out. */
export const scorePlays = (state: AppState): boolean => savesOnLeave(state) || state.kind === 'finished' || state.kind === 'crossing';

/** A live climb is worth saving when the player leaves it; the end card is past saving, and quitting there must not rewrite the save. */
export const savesOnLeave = (state: AppState): boolean =>
  state.kind === 'playing' || state.kind === 'paused' || ((state.kind === 'settings' || state.kind === 'controls') && state.from === 'paused');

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
      if (action.kind === 'finish') return { state: { kind: 'finished' } };
      if (action.kind === 'cross') return { state: { kind: 'crossing' } };
      return stay;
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
        default:
          return stay;
      }
    case 'settings':
      if (action.kind === 'controls') return { state: { kind: 'controls', from: state.from } };
      return action.kind === 'back' ? { state: state.from === 'title' ? TITLE : { kind: 'paused' } } : stay;
    case 'controls':
      return action.kind === 'back' ? { state: { kind: 'settings', from: state.from } } : stay;
  }
}

/** Which world the page shows, and which world New Climb begins in. */
export interface Boot {
  readonly world: WorldId;
  /** New Climb's world. A page booted by a save or a crossing begins a new climb at the bottom of the climb. */
  readonly home: WorldId;
  /** A crossing's run, which starts at the world's spawn as the page loads, with no title screen. */
  readonly arrive: RunMode | null;
}

const isMode = (mode: string | null): mode is RunMode => mode === 'normal' || mode === 'gamer';

/** `?world=` names a world for development; with `&arrive=<mode>` it is a crossing. Otherwise the saved climb's world boots. */
export function bootOf(query: URLSearchParams, saved: WorldId | null): Boot {
  const named = worldIdOf(query.get('world'));
  const arrive = query.get('arrive');
  if (named && isMode(arrive)) return { world: named, home: DEFAULT_WORLD, arrive };
  if (named) return { world: named, home: named, arrive: null };
  return { world: saved ?? DEFAULT_WORLD, home: DEFAULT_WORLD, arrive: null };
}
