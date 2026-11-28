import { UMBO } from '../art/umbo/spec';
import type { RigFacts } from './facts';
import { REST, lerp, standing, withFeet, type Gait, type Goals, type RigScale, type Triple } from './stance';

const M = UMBO.motion;
const TAU = Math.PI * 2;
/** Below this share of run speed the figure stands and breathes. */
const IDLE_BELOW = 0.05;

/** Share of run speed, 0 while standing. The run cycle advances only above 0. */
export function runAmount(facts: RigFacts, scale: RigScale): number {
  if (facts.motion.kind !== 'ground') return 0;
  const share = Math.min(1, Math.abs(facts.forward) / scale.runSpeed);
  return share < IDLE_BELOW ? 0 : share;
}

export const cadenceHz = (run: number): number => lerp(M.run.cadenceHz[0], M.run.cadenceHz[1], run);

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

export function runGoals(gait: Gait, run: number): Goals {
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
