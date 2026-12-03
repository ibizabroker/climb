import { UMBO } from '../art/umbo/spec';
import { STEP_SECONDS } from '../sim/types';
import { createBlink } from './blink';
import type { RigFacts } from './facts';
import { goalsFor } from './goals';
import { cadenceHz, runAmount } from './run-cycle';
import { clamp, lerp, type Posed, type RigScale } from './stance';
import type { Pose } from './pose';
import { capPastWall, tasselFloorAtWall } from './wall-clearance';

const M = UMBO.motion;
const DT = STEP_SECONDS;
const POSED_FOLLOW = 1 - Math.exp(-DT / (M.blendMs / 1000));
const LOOK_FOLLOW = 1 - Math.exp(-DT / (M.eyes.look.followMs / 1000));
const NEVER_LANDED = Number.POSITIVE_INFINITY;

interface Spring {
  x: number;
  v: number;
}

/** Semi-implicit Euler, as the design sheet steps it. */
function pull(spring: Spring, target: number, { k, c }: { readonly k: number; readonly c: number }): void {
  spring.v += (-k * (spring.x - target) - c * spring.v) * DT;
  spring.x += spring.v * DT;
}

export interface Rig {
  /** Advances one simulation step and returns the pose for it. */
  readonly step: (facts: RigFacts, scale: RigScale) => Pose;
}

/**
 * Umbo's animation state. It reads the simulation and nothing reads it back.
 * The same seed and the same facts give the same poses.
 */
export function createRig(blinkSeed: number): Rig {
  const blink = createBlink(blinkSeed);
  const squash: Spring = { x: 0, v: 0 };
  const capLift: Spring = { x: 0, v: 0 };
  const capTilt: Spring = { x: M.cap.restTilt, v: 0 };
  const tasselBack: Spring = { x: 0, v: 0 };
  const tasselFront: Spring = { x: 0, v: 0 };
  const look = { x: M.eyes.look.aheadX as number, y: 0 };
  let posed: Posed | null = null;
  /** The root shift in world terms, + right, so turning away from a wall does not mirror it to the other side. */
  let worldRootX = 0;
  let steps = 0;
  let phase = 0;
  let stepsSinceLanding = NEVER_LANDED;
  let landing = 0;
  let wobble = 1;

  return {
    step(facts, scale) {
      steps++;
      stepsSinceLanding++;
      let squeeze = false;

      for (const event of facts.events) {
        if (event.kind === 'takeoff') {
          squash.x = M.squash.takeoffPop;
          squash.v = 0;
          continue;
        }
        const hit = clamp(event.impact / scale.maxFallSpeed, M.squash.landMinQ, 1);
        wobble = -wobble;
        squash.v += M.squash.landImpulse * hit;
        capTilt.v += M.cap.tilt.landKick * hit * wobble;
        tasselBack.v += M.tassel.landKick * hit;
        tasselFront.v -= M.tassel.landKick * hit;
        stepsSinceLanding = 0;
        landing = hit;
        squeeze = hit > M.land.squeezeBlinkAboveQ;
      }

      const run = runAmount(facts, scale);
      if (run > 0) phase += DT * cadenceHz(run);
      const goals = goalsFor(
        facts,
        { time: steps * DT, phase, sinceLanding: stepsSinceLanding * DT, landing },
        scale,
      );

      const rootTarget = facts.facing * goals.rootX;
      if (posed === null) {
        posed = { ...goals.posed };
        worldRootX = rootTarget;
      }
      worldRootX = lerp(worldRootX, rootTarget, POSED_FOLLOW);
      for (const key of Object.keys(posed) as (keyof Posed)[]) {
        posed[key] = lerp(posed[key], goals.posed[key], POSED_FOLLOW);
      }
      look.x = lerp(look.x, goals.lookX, LOOK_FOLLOW);
      look.y = lerp(look.y, goals.lookY, LOOK_FOLLOW);

      pull(squash, goals.squash, M.springs.squash);
      pull(capLift, goals.capLift, M.springs.capLift);
      if (capLift.x < -M.cap.maxSink) {
        capLift.x = -M.cap.maxSink;
        capLift.v = Math.max(0, capLift.v);
      }
      pull(capTilt, goals.capTilt, M.springs.capTilt);
      for (const [tassel, goal] of [[tasselBack, goals.tasselBack], [tasselFront, goals.tasselFront]] as const) {
        pull(tassel, goal, M.springs.tassel);
        tassel.x = clamp(tassel.x, -M.tassel.maxAngle, M.tassel.maxAngle);
      }

      const sink = Math.min(0, capLift.x);
      const frame = {
        x: facts.facing * worldRootX,
        lean: posed.lean,
        bodyY: posed.bodyY,
        sy: 1 + squash.x,
        cap: {
          dx: posed.capDx,
          lift: capLift.x,
          tilt: capTilt.x,
          sx: posed.capSx * (1 - (sink * M.cap.sinkSquashPerUnit) / 2),
          sy: posed.capSy * (1 + sink * M.cap.sinkSquashPerUnit),
        },
      };
      const nearWall = clamp(frame.x / M.wall.rootX, 0, 1);
      if (nearWall > 0) {
        frame.cap.dx -= nearWall * capPastWall(frame);
        const floor = tasselFloorAtWall(frame, nearWall);
        if (tasselFront.x < floor) {
          tasselFront.x = floor;
          tasselFront.v = Math.max(0, tasselFront.v);
        }
      }

      return {
        facing: facts.facing,
        ...frame,
        sx: 1 - M.squash.sxFactor * squash.x,
        tasselBack: tasselBack.x,
        tasselFront: tasselFront.x,
        footBack: { x: posed.footBackX, y: posed.footBackY, turn: posed.footBackTurn },
        footFront: { x: posed.footFrontX, y: posed.footFrontY, turn: posed.footFrontTurn },
        armBack: posed.armBack,
        armFront: posed.armFront,
        eye: { lookX: look.x, lookY: look.y, open: blink.step(squeeze), wide: posed.wide, lid: posed.lid },
        core: posed.core,
      };
    },
  };
}
