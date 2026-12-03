import { UMBO } from '../art/umbo/spec';

const M = UMBO.motion;

export const clamp = (x: number, min: number, max: number): number => Math.min(max, Math.max(min, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The speeds the rig measures the simulation against. `Tuning` satisfies it. */
export interface RigScale {
  readonly runSpeed: number;
  readonly jumpVelocity: number;
  readonly maxFallSpeed: number;
}

export type Triple = readonly [number, number, number];

/** Values set per state and low-passed, so a change of state never pops. */
export interface Posed {
  lean: number;
  bodyY: number;
  footBackX: number;
  footBackY: number;
  footBackTurn: number;
  footFrontX: number;
  footFrontY: number;
  footFrontTurn: number;
  armBack: number;
  armFront: number;
  capDx: number;
  capSx: number;
  capSy: number;
  wide: number;
  lid: number;
  core: number;
}

/** Where one step wants the figure. The springs and the low-pass chase these. */
export interface Goals {
  readonly posed: Posed;
  /** Sideways shift of the whole figure toward the facing. The rig keeps it on the same side of the world through a turn. */
  readonly rootX: number;
  readonly squash: number;
  readonly capLift: number;
  readonly capTilt: number;
  readonly tasselBack: number;
  readonly tasselFront: number;
  readonly lookX: number;
  readonly lookY: number;
}

/** What the gait remembers between steps. Times are seconds. */
export interface Gait {
  readonly time: number;
  /** Run cycles completed, fractional. */
  readonly phase: number;
  readonly sinceLanding: number;
  /** Strength of the last landing, 0 to 1. */
  readonly landing: number;
}

/** Umbo standing still, facing right: the base every state's goals start from. */
export function standing(): Posed {
  return {
    lean: 0, bodyY: 0,
    footBackX: UMBO.view.footB, footBackY: 0, footBackTurn: 0,
    footFrontX: UMBO.view.footF, footFrontY: 0, footFrontTurn: 0,
    armBack: 0, armFront: 0, capDx: 0, capSx: 1, capSy: 1, wide: 0, lid: 0, core: 1,
  };
}

export function withFeet(posed: Posed, back: Triple, front: Triple): Posed {
  return {
    ...posed,
    footBackX: back[0], footBackY: back[1], footBackTurn: back[2],
    footFrontX: front[0], footFrontY: front[1], footFrontTurn: front[2],
  };
}

export const REST: Omit<Goals, 'posed'> = {
  rootX: 0,
  squash: 0,
  capLift: M.cap.lift.ground,
  capTilt: M.cap.restTilt,
  tasselBack: 0,
  tasselFront: 0,
  lookX: M.eyes.look.aheadX,
  lookY: 0,
};
