import { UMBO } from '../art/umbo/spec';
import type { RigFacts } from './facts';

const M = UMBO.motion;
const TAU = Math.PI * 2;
/** Below this share of run speed the figure stands and breathes. */
const IDLE_BELOW = 0.05;

export const clamp = (x: number, min: number, max: number): number => Math.min(max, Math.max(min, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/** The speeds the rig measures the simulation against. `Tuning` satisfies it. */
export interface RigScale {
  readonly runSpeed: number;
  readonly jumpVelocity: number;
  readonly maxFallSpeed: number;
}

type Triple = readonly [number, number, number];

/** Values set per state and low-passed, so a change of state never pops. */
export interface Posed {
  x: number;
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
  wide: number;
  lid: number;
  core: number;
}

/** Where one step wants the figure. The springs and the low-pass chase these. */
export interface Goals {
  readonly posed: Posed;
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

function standing(): Posed {
  return {
    x: 0, lean: 0, bodyY: 0,
    footBackX: UMBO.view.footB, footBackY: 0, footBackTurn: 0,
    footFrontX: UMBO.view.footF, footFrontY: 0, footFrontTurn: 0,
    armBack: 0, armFront: 0, capDx: 0, capSx: 1, wide: 0, lid: 0, core: 1,
  };
}

function withFeet(posed: Posed, back: Triple, front: Triple): Posed {
  return {
    ...posed,
    footBackX: back[0], footBackY: back[1], footBackTurn: back[2],
    footFrontX: front[0], footFrontY: front[1], footFrontTurn: front[2],
  };
}

const REST: Omit<Goals, 'posed'> = {
  squash: 0,
  capLift: M.cap.lift.ground,
  capTilt: M.cap.restTilt,
  tasselBack: 0,
  tasselFront: 0,
  lookX: M.eyes.look.aheadX,
  lookY: 0,
};

/** Share of run speed, 0 while standing. The run cycle advances only above 0. */
export function runAmount(facts: RigFacts, scale: RigScale): number {
  if (facts.motion.kind !== 'ground') return 0;
  const share = Math.min(1, Math.abs(facts.forward) / scale.runSpeed);
  return share < IDLE_BELOW ? 0 : share;
}

export const cadenceHz = (run: number): number => lerp(M.run.cadenceHz[0], M.run.cadenceHz[1], run);

function idleGoals(gait: Gait): Goals {
  const breath = Math.sin((TAU * gait.time) / (M.idle.breathMs / 1000));
  const recover = (1 - smooth(gait.sinceLanding / (M.land.recoverMs / 1000))) * gait.landing;
  const posed = standing();
  posed.footBackX -= M.land.feetSpread * recover;
  posed.footFrontX += M.land.feetSpread * recover;
  posed.armBack = M.idle.armSway * breath + M.land.armsOut * recover;
  posed.armFront = -posed.armBack;
  posed.core = 1 + M.core.pulse * breath + M.core.landFlash * recover;
  return { ...REST, posed, squash: M.squash.idleBreath * breath };
}

function runFoot(angle: number, side: number, reach: number): Triple {
  const R = M.run;
  const sin = Math.sin(angle);
  const wrapped = ((angle % TAU) + TAU) % TAU;
  const bump = (centre: number, width: number): number => {
    const apart = Math.abs(wrapped - centre);
    const d = Math.min(apart, TAU - apart);
    return d < width ? Math.cos(((d / width) * Math.PI) / 2) ** 2 : 0;
  };
  const lift = sin < 0 ? -R.footLift * reach * (-sin) ** 0.75 * (1 - R.heelKick * Math.cos(angle)) : 0;
  const toe = R.toeDown * bump(1.2 * Math.PI, 0.45 * Math.PI) - R.toeUp * bump(1.95 * Math.PI, 0.3 * Math.PI);
  return [side + R.strideX * reach * Math.cos(angle), lift, reach * toe];
}

function runGoals(gait: Gait, run: number): Goals {
  const R = M.run;
  const angle = TAU * gait.phase;
  const bounce = Math.cos(2 * (angle - R.strikeLag));
  const reach = 0.5 + 0.5 * run;
  const posed = withFeet(standing(), runFoot(angle + Math.PI, -1, reach), runFoot(angle, 1, reach));
  posed.bodyY = (-R.bob / 2) * (1 - bounce) * run;
  posed.lean = R.lean * run;
  posed.armBack = posed.armFront = R.armSwing * Math.cos(angle) * run;
  return {
    ...REST,
    posed,
    squash: -M.squash.run * bounce * run,
    capTilt: M.cap.restTilt + M.cap.tilt.run * run,
    tasselBack: M.tassel.runTrail * run,
    tasselFront: M.tassel.runTrail * run,
  };
}

function airGoals(facts: RigFacts, fallTiles: number, scale: RigScale): Goals {
  const A = M.air;
  const L = M.cap.lift;
  const T = M.tassel;
  const drift = clamp(facts.forward / scale.runSpeed, -1, 1);
  const up = clamp(facts.rise / scale.jumpVelocity, 0, 1);
  const down = clamp(-facts.rise / scale.jumpVelocity, 0, 1);
  const rising = up > 0;
  const blend = (apex: number, rise: number, fall: number): number =>
    rising ? lerp(apex, rise, up) : lerp(apex, fall, down);
  const foot = (k: 'back' | 'front'): Triple => [
    blend(A.feet.apex[k][0], A.feet.rise[k][0], A.feet.fall[k][0]),
    blend(A.feet.apex[k][1], A.feet.rise[k][1], A.feet.fall[k][1]),
    blend(A.feet.apex[k][2], A.feet.rise[k][2], A.feet.fall[k][2]),
  ];
  const posed = withFeet(standing(), foot('back'), foot('front'));
  posed.armBack = blend(A.arms.apex, -A.arms.rise, A.arms.fall);
  posed.armFront = -posed.armBack;
  posed.lean = A.lean * drift;
  posed.wide = fallTiles > M.eyes.surprised.fallTiles ? 1 : 0;

  let capLift = lerp(L.float, L.maxFall, down);
  if (facts.rise >= L.riseFastVy) capLift = L.riseFast;
  else if (facts.rise >= L.floatVy) {
    capLift = lerp(L.float, L.riseFast, (facts.rise - L.floatVy) / (L.riseFastVy - L.floatVy));
  }
  const splay = blend(T.apexSplay, -T.riseTuck, T.fallSplay);
  return {
    posed,
    squash: rising ? M.squash.rise * up : M.squash.fall * down,
    capLift,
    capTilt: M.cap.restTilt + M.cap.tilt.airDrift * drift + M.cap.tilt.fall * down,
    tasselBack: T.runTrail * drift + splay,
    tasselFront: T.runTrail * drift - splay,
    lookX: M.eyes.look.aheadX * (0.3 + 0.7 * Math.abs(drift)),
    lookY: rising ? M.eyes.look.up * up : M.eyes.look.down * down,
  };
}

function wallGoals(): Goals {
  const W = M.wall;
  const posed = withFeet(standing(), W.footBack, W.footFront);
  posed.x = W.rootX;
  posed.lean = W.lean;
  posed.armBack = W.armBack;
  posed.armFront = W.armFront;
  posed.capDx = M.cap.wall.dx;
  posed.capSx = M.cap.wall.sx;
  return {
    posed,
    squash: M.squash.wall,
    capLift: M.cap.lift.wall,
    capTilt: M.cap.tilt.wall,
    tasselBack: M.tassel.wallFree,
    tasselFront: M.tassel.wallPinned,
    lookX: 0.3,
    lookY: M.eyes.look.down * 0.9,
  };
}

export function goalsFor(facts: RigFacts, gait: Gait, scale: RigScale): Goals {
  switch (facts.motion.kind) {
    case 'ground': {
      const run = runAmount(facts, scale);
      return run > 0 ? runGoals(gait, run) : idleGoals(gait);
    }
    case 'air':
      return airGoals(facts, facts.motion.fallTiles, scale);
    case 'wall':
      return wallGoals();
  }
}
