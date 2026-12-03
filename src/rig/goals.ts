import { UMBO } from '../art/umbo/spec';
import type { RigFacts } from './facts';
import { glideGoals } from './glide';
import { runAmount, runGoals } from './run-cycle';
import { REST, clamp, lerp, standing, withFeet, type Gait, type Goals, type RigScale, type Triple } from './stance';

const M = UMBO.motion;
const TAU = Math.PI * 2;

const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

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
    rootX: 0,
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
  posed.lean = W.lean;
  posed.armBack = W.armBack;
  posed.armFront = W.armFront;
  posed.capDx = M.cap.wall.dx;
  posed.capSx = M.cap.wall.sx;
  return {
    posed,
    rootX: W.rootX,
    squash: M.squash.wall,
    capLift: M.cap.lift.wall,
    capTilt: M.cap.tilt.wall,
    tasselBack: M.tassel.wallFree,
    tasselFront: M.tassel.wallPinned,
    lookX: 0.3,
    lookY: M.eyes.look.down * 0.9,
  };
}

/** Leaning hard into the dash with the cap pinned back, the tassels straight behind, and the eyes set. */
function dashGoals(): Goals {
  const D = M.dash;
  const posed = withFeet(standing(), D.footBack, D.footFront);
  posed.lean = D.lean;
  posed.armBack = D.armBack;
  posed.armFront = D.armFront;
  posed.capDx = M.cap.dash.dx;
  posed.lid = M.eyes.determined.lid;
  posed.core = M.core.dash;
  return {
    posed,
    rootX: 0,
    squash: M.squash.dash,
    capLift: M.cap.lift.dash,
    capTilt: M.cap.tilt.dash,
    tasselBack: M.tassel.dashTrail,
    tasselFront: M.tassel.dashTrail,
    lookX: M.eyes.look.maxX,
    lookY: 0,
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
    case 'glide':
      return glideGoals(facts, scale);
    case 'wall':
      return wallGoals();
    case 'dash':
      return dashGoals();
  }
}
