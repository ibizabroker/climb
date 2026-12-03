import { UMBO } from '../art/umbo/spec';
import type { RigFacts } from './facts';
import { clamp, standing, withFeet, type Goals, type RigScale } from './stance';

const M = UMBO.motion;

/**
 * The glide pose, in art units and degrees. These live here and not in the Umbo spec because the spec is generated
 * from the design sheet, and the sheet draws no glide.
 */
export const GLIDE = {
  cap: { sx: 1.36, sy: 0.84, lift: 26, tiltPerDrift: -7 },
  /** Out to the side and a little up, clear of the body, as if holding the cap by its strings. */
  arms: 98,
  footBack: [-5, -2, 20],
  footFront: [6, -2, -16],
  /** Lifted past level by the air the open cap holds. */
  tasselSplay: 100,
  tasselTrail: 14,
  leanPerDrift: 7,
  /** The body hangs from the cap, a little long. */
  stretch: 0.07,
} as const;

/** Hanging under the cap, which is open wide and flat like a parasol and rides high over the head. */
export function glideGoals(facts: RigFacts, scale: RigScale): Goals {
  const drift = clamp(facts.forward / scale.runSpeed, -1, 1);
  const posed = withFeet(standing(), GLIDE.footBack, GLIDE.footFront);
  posed.armBack = GLIDE.arms;
  posed.armFront = -GLIDE.arms;
  posed.lean = GLIDE.leanPerDrift * drift;
  posed.capSx = GLIDE.cap.sx;
  posed.capSy = GLIDE.cap.sy;
  return {
    posed,
    rootX: 0,
    squash: GLIDE.stretch,
    capLift: GLIDE.cap.lift,
    capTilt: M.cap.restTilt + GLIDE.cap.tiltPerDrift * drift,
    tasselBack: GLIDE.tasselTrail * drift + GLIDE.tasselSplay,
    tasselFront: GLIDE.tasselTrail * drift - GLIDE.tasselSplay,
    lookX: M.eyes.look.aheadX * (0.3 + 0.7 * Math.abs(drift)),
    lookY: M.eyes.look.down * 0.5,
  };
}
