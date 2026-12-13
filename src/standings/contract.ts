import type { FrameRow } from '../sim/replay-frames.js';
import type { RunMode } from '../sim/run-types.js';

/**
 * The Global Standings contract: what the game records, what it uploads, what the server answers, and what a board
 * row holds. The game, the verifier, the server and the screens all read these types, so a change here is a change
 * to all four.
 */

/**
 * The rules a run was recorded under. Raise it by hand with any change to `src/sim` or to a biome that changes what a
 * recording replays to. Each row keeps the version it was verified under, and no row is ever verified again.
 */
export const SIM_VERSION = 1;
export const UPLOAD_VERSION = 1;

/**
 * The shortest claim the server takes without a replay: 4 hours of play. Nobody cheats to a slower time, so a run this
 * long is confirmed as claimed and marked unverified, and every replay the server does stays well inside one call.
 */
export const REPLAY_BELOW_STEPS = 4 * 3600 * 120;

/**
 * A run has no length limit. Only bytes bound an upload. The numbers come from measuring the route replays
 * (0.08 gzipped and 1.1 inflated bytes a step) and a recording whose input changes every 2 to 3 steps, far beyond
 * a person (3.0 gzipped and 24.8 inflated MB for 10 hours). These two cover a 10-hour run at that density.
 */
/** The largest request body the server reads, as it arrives: 4 MiB. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** The largest request body after the server inflates it: 32 MiB. */
export const MAX_INFLATED_BYTES = 32 * 1024 * 1024;
/** Rows in one batch of the full board. */
export const PAGE_SIZE = 50;
/** Rows at the head of the standings screen. */
export const TOP_ROWS = 3;
/** Rows shown on each side of the player's own. */
export const NEIGHBOURS = 2;

/** One board for each mode. A run ranks only on its own mode's board. */
export type Board = RunMode;
export const BOARDS: readonly Board[] = ['normal', 'gamer'];

/** Steps spent in Biome 1, 2 and 3, as the end card counts them. A step is 1/120 s. */
export type BiomeSplits = readonly [biome1: number, biome2: number, biome3: number];

/** What a whole run is ranked by. The total time is the splits' sum, so no score holds a total that disagrees. */
export interface Score {
  readonly splits: BiomeSplits;
  readonly deaths: number;
  /** Seeds held at each biome's finish, summed. */
  readonly collectibles: number;
}

export const scoreSteps = (score: Score): number => score.splits[0] + score.splits[1] + score.splits[2];

/** Whether the server replays a run with this claim before it confirms it. */
export const needsReplay = (claimed: Score): boolean => scoreSteps(claimed) < REPLAY_BELOW_STEPS;

/** Negative when `a` ranks above `b`: less time, then fewer deaths, then more collectibles. The earlier submission breaks a tie. */
export function compareScores(a: Score, b: Score): number {
  return scoreSteps(a) - scoreSteps(b) || a.deaths - b.deaths || b.collectibles - a.collectibles;
}

/**
 * How a piece follows the one before it. The verifier makes each piece's starting run from the piece before it and
 * never reads a start from the upload.
 *
 * - `continue`: Continue, in a later sitting or after Quit. Normal only. The piece before it ends on the step the save
 *   was written. The run starts as `parseSave` reads the save that `saveOf`, or `arrivalSave` above Biome 1, writes
 *   from that last run. The biome's clock goes on from that step.
 * - `restart`: Restart from the pause menu. The run is `respawned` from the last run. In Gamer the biome's clock keeps
 *   the steps of the try it left, as after a death.
 * - `gate`: through the gate into the next biome. The piece before it ends on the step that finished its biome. The
 *   run starts at the next biome's spawn and its clock starts at 0.
 */
export type PieceLink = 'continue' | 'restart' | 'gate';

export interface LinkedPiece {
  readonly link: PieceLink;
  /** One row per run of equal input frames. A piece may hold none. */
  readonly frames: readonly FrameRow[];
}

/**
 * A whole run's recorded inputs, from New Climb at the bottom of Biome 1 to the crown. Each piece's biome follows
 * from the gates before it, so a piece names none.
 *
 * The recording follows the game's clock. The last piece ends on the step that reaches the crown. A Gamer death or
 * Restart in Biome 1 begins the climb again, so the recorder begins a new chain there and no chain holds one.
 */
export interface RunChain {
  readonly mode: RunMode;
  /** From New Climb. */
  readonly first: readonly FrameRow[];
  readonly rest: readonly LinkedPiece[];
}

export const chainSteps = (chain: RunChain): number =>
  [chain.first, ...chain.rest.map((piece) => piece.frames)].reduce((sum, rows) => rows.reduce((steps, row) => steps + row[0], sum), 0);

/**
 * Whether a chain is no longer than its claimed score allows. The biome clocks count one step for each step the chain
 * holds, with two exceptions: a Normal Restart counts a step the chain does not hold, and a Gamer respawn above Biome 1
 * holds a step the clock does not count. So an honest chain holds at most the claimed time plus one step for each death.
 */
export const chainFits = (chain: RunChain, claimed: Score): boolean => chainSteps(chain) <= scoreSteps(claimed) + claimed.deaths;

/** A whole run as the game sends it. */
export interface RunUpload {
  readonly v: typeof UPLOAD_VERSION;
  /** The `SIM_VERSION` of the game that recorded it. */
  readonly sim: number;
  /** The score the game counted. It ranks the run while the server checks it, and the replay must match it. */
  readonly claimed: Score;
  readonly chain: RunChain;
}

export type RejectReason =
  /** A link the game could not have made, or frames after the step that finished a biome. */
  | 'broken-chain'
  /** The chain ends before the crown. */
  | 'unfinished'
  /** The replay's clock in a biome passed the time the upload claims for it, so the replay stopped there. */
  | 'past-claim';

/** What replaying a chain under the canonical tuning and start found. */
export type Verdict = { readonly ok: true; readonly score: Score } | { readonly ok: false; readonly reason: RejectReason };

export type PlayerKey = string & { readonly __brand: 'PlayerKey' };
export type PlayerName = string & { readonly __brand: 'PlayerName' };

export type Device = 'phone' | 'desktop';

/** A run the server holds: `checking` until its replay confirms it. A run the replay rejects is removed. */
export type RowState = 'checking' | 'confirmed';

/** One row of a board, as the viewer who asked sees it. */
export interface Standing {
  /** 1 is the best. The viewer's own checking row counts, so ranks may differ by one between two viewers. */
  readonly rank: number;
  readonly name: PlayerName;
  readonly score: Score;
  readonly device: Device;
  /** When the server took the run, in ISO 8601. */
  readonly at: string;
  /** Present on the viewer's own row. Every other row is confirmed. */
  readonly mine?: RowState;
}

/** The player a key belongs to, and their place on one board. */
export interface You {
  readonly name: PlayerName;
  /** The player's last run sent to this board that the server stored: none yet, or where its check stands. */
  readonly latest: 'none' | RowState | 'rejected';
  /** The player's row with up to `NEIGHBOURS` rows on each side, best first. Empty when the player has no row here. */
  readonly around: readonly Standing[];
}

export interface StandingsView {
  readonly board: Board;
  /** Rows on the board as this viewer sees it. */
  readonly count: number;
  /** The first `TOP_ROWS` rows. */
  readonly top: readonly Standing[];
  /** Null when the request had no key, or the key owns no name. */
  readonly you: You | null;
}

export interface BoardPage {
  readonly board: Board;
  readonly count: number;
  /** Up to `PAGE_SIZE` rows, the first at rank `from + 1`. */
  readonly from: number;
  readonly rows: readonly Standing[];
}

export interface SubmitOutcome {
  /** False when the run does not beat the player's best on its board. The server then stores nothing and replays nothing. */
  readonly kept: boolean;
  /** The run's board after the submission. */
  readonly view: StandingsView;
}

/** The server may answer any request with these. The same request can succeed later. */
export type TransientCode = 'rate-limited' | 'unavailable';
export type ReadCode = TransientCode | 'malformed';
export type NameCode = 'name-invalid' | 'name-taken';
export type SubmitCode = ReadCode | NameCode | 'too-large' | 'sim-mismatch';
export type RenameCode = ReadCode | NameCode | 'unknown-player';
export type ErrorCode = SubmitCode | RenameCode;

/**
 * The wire. Every call goes to `STANDINGS_PATH` and every answer is a `WireReply` in JSON, whatever its HTTP status.
 *
 * - `GET ?op=view&board=<board>` answers `StandingsView`.
 * - `GET ?op=page&board=<board>&from=<n>` answers `BoardPage`.
 * - `POST` with a `PostRequest` body answers `SubmitOutcome` for `submit`, and `Renamed` for `rename`.
 *
 * A GET carries the player's key, when the browser has one, in the `KEY_HEADER` header, so the key is in no URL.
 * A POST body is JSON, or the gzip of it. The server tells the two apart by the gzip magic bytes `1f 8b`.
 */
export const STANDINGS_PATH = '/api/standings';
export const KEY_HEADER = 'x-umbo-key';

export interface SubmitRequest {
  readonly op: 'submit';
  readonly key: PlayerKey;
  /** Claimed for a key the server has not seen. Ignored for a key that already owns a name. */
  readonly name: PlayerName;
  readonly device: Device;
  readonly run: RunUpload;
}

export interface RenameRequest {
  readonly op: 'rename';
  readonly key: PlayerKey;
  readonly name: PlayerName;
}

export type PostRequest = SubmitRequest | RenameRequest;

export interface Renamed {
  readonly name: PlayerName;
}

export interface WireError<C extends string> {
  readonly code: C;
  /** With `rate-limited`: seconds until the server takes this caller's next request. */
  readonly retryAfterS?: number;
}

export type WireReply<T, C extends string> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: WireError<C> };
