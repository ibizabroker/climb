import type { MenuCue } from '../../audio/cues';
import type { StandingsClient } from '../../standings/client';
import type { RunUpload } from '../../standings/contract';

export interface StandingsScreensDeps {
  readonly root: HTMLElement;
  readonly client: StandingsClient;
  readonly sound: (cue: MenuCue) => void;
}

/** The Global Standings as one layer over the game: the name dialog, the standings, the full board and the personal times. */
export interface StandingsScreens {
  /**
   * The player went on from the end card of a whole run. `run` is its recording, or null for a whole run that cannot
   * be sent. Calls `done` once, when the player leaves the screens, or at once when there is nothing to show.
   * The end card stays under the screens and may hear the same press, so a call while the screens are open does nothing.
   */
  readonly afterEndCard: (run: RunUpload | null, done: () => void) => void;
  /** Opens the standings from the title menu. While they are open, no input reaches the menu under them. */
  readonly open: () => void;
}

export function createStandingsScreens(deps: StandingsScreensDeps): StandingsScreens {
  void deps;
  return { afterEndCard: (_run, done) => done(), open: () => {} };
}
