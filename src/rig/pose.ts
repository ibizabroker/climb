import type { Side } from '../sim/types';

/** Art units from the rest position, and degrees clockwise. */
export interface FootPose {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/**
 * Where every moving part of Umbo is for one simulation step, drawn facing right.
 * Lengths are art units with y down, angles are degrees clockwise.
 */
export interface Pose {
  readonly facing: Side;
  /** Sideways shift of the whole figure toward `facing`. */
  readonly x: number;
  readonly lean: number;
  readonly bodyY: number;
  /** Body squash and stretch about the feet. */
  readonly sx: number;
  readonly sy: number;
  readonly cap: {
    readonly dx: number;
    /** Height above its seat on the head. Negative sinks into the head. */
    readonly lift: number;
    readonly tilt: number;
    readonly sx: number;
    readonly sy: number;
  };
  readonly tasselBack: number;
  readonly tasselFront: number;
  readonly footBack: FootPose;
  readonly footFront: FootPose;
  readonly armBack: number;
  readonly armFront: number;
  readonly eye: {
    readonly lookX: number;
    readonly lookY: number;
    /** 1 is open and 0 is shut. */
    readonly open: number;
    /** 0 to 1, the surprised look of a long fall. */
    readonly wide: number;
    /** 0 hides the lids. */
    readonly lid: number;
  };
  /** Scale of the chest glow, 1 at rest. */
  readonly core: number;
}
