import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { RigFacts } from './facts';
import { createRig } from './rig';
import { animate } from './testkit';
import { apply, partTransforms } from './transforms';

const SEAT_Y = UMBO.motion.cap.seatY;
const V = UMBO.view;
const settledIdle = () => animate([{ steps: 240 }]).at(-1)!.pose;
const degrees = (map: readonly number[]): number => (Math.atan2(map[1]!, map[0]!) * 180) / Math.PI;
const xScale = (map: readonly number[]): number => Math.hypot(map[0]!, map[1]!);

function fallingFor(fallTiles: number) {
  const rig = createRig(1);
  const falling: RigFacts = { facing: 1, forward: 0, rise: -18, motion: { kind: 'air', fallTiles }, events: [] };
  return Array.from({ length: 30 }, () => rig.step(falling, DEFAULT_TUNING)).at(-1)!;
}

describe('partTransforms', () => {
  it('squashes the body about the feet and leaves the feet themselves unscaled', () => {
    const landing = animate([{ steps: 30 }, { steps: 60, jump: true }, { steps: 40 }]);
    const squashed = landing.reduce((a, b) => (b.pose.sy < a.pose.sy ? b : a)).pose;
    const maps = partTransforms(squashed);

    expect(squashed.sy).toBeLessThan(0.9);
    expect(apply(maps.body, 0, 0)).toEqual([0, 0]);
    expect(apply(maps.body, 0, -50)[1]).toBeCloseTo(-50 * squashed.sy, 6);
    expect(Math.hypot(maps.foot_back[0], maps.foot_back[1])).toBeCloseTo(1, 6);
  });

  it('seats the cap on top of the body, lifted by the cap spring', () => {
    const pose = animate([{ steps: 30 }, { steps: 45, jump: true }]).at(-1)!.pose;
    const [, y] = apply(partTransforms(pose).cap, 0, SEAT_Y);
    expect(pose.cap.lift).toBeGreaterThan(5);
    expect(y).toBeCloseTo(pose.bodyY + SEAT_Y * pose.sy - pose.cap.lift, 1);
  });

  it('hides the lids while the eyes are not determined', () => {
    const maps = partTransforms(settledIdle());
    expect(apply(maps.lid_far, 12, -40)).toEqual(apply(maps.lid_far, -5, 7));
  });

  it('swings each tassel about its anchor on the cap rim', () => {
    const run = animate([{ steps: 120, move: 1 }]);
    const pose = run.reduce((a, b) => (b.pose.tasselBack > a.pose.tasselBack ? b : a)).pose;
    const maps = partTransforms(pose);
    const [anchorX, anchorY] = UMBO.motion.tassel.anchorBack;

    expect(pose.tasselBack).toBeGreaterThan(20);
    expect(apply(maps.tassel_back, anchorX, anchorY)[0]).toBeCloseTo(apply(maps.cap, anchorX, anchorY)[0], 6);
    expect(apply(maps.tassel_back, anchorX, -32.5)[0]).toBeLessThan(apply(maps.cap, anchorX, -32.5)[0] - 3);
  });

  it('raises the eyes while rising, apart from the body', () => {
    const pose = animate([{ steps: 30 }, { steps: 12, jump: true }]).at(-1)!.pose;
    const maps = partTransforms(pose);
    const [, onBody] = apply(maps.body, V.eyeNear[0], V.eyeNear[1]);
    expect(pose.eye.lookY).toBeLessThan(-1);
    expect(apply(maps.eye_near, V.eyeNear[0], V.eyeNear[1])[1]).toBeCloseTo(onBody + pose.eye.lookY * pose.sy, 6);
  });

  it('tilts the two lids in opposite directions for the determined look', () => {
    const idle = settledIdle();
    const maps = partTransforms({ ...idle, eye: { ...idle.eye, lid: UMBO.motion.eyes.determined.lid } });
    const tilt = UMBO.motion.eyes.determined.tilt;
    expect(degrees(maps.lid_far)).toBeLessThan(-tilt * 0.8);
    expect(degrees(maps.lid_near)).toBeGreaterThan(tilt * 0.8);
  });

  it('widens the eyes on a long fall and not on a short one', () => {
    const surprised = UMBO.motion.eyes.surprised;
    const long = partTransforms(fallingFor(surprised.fallTiles + 1));
    const short = partTransforms(fallingFor(surprised.fallTiles - 1));
    expect(xScale(long.eye_near) / xScale(long.body)).toBeCloseTo(surprised.scaleX, 2);
    expect(xScale(short.eye_near) / xScale(short.body)).toBeCloseTo(1, 6);
  });

  it('turns each foot about the centre of its sole', () => {
    const run = animate([{ steps: 120, move: 1 }]);
    const pose = run.reduce((a, b) => (Math.abs(b.pose.footFront.turn) > Math.abs(a.pose.footFront.turn) ? b : a)).pose;
    const sole = apply(partTransforms(pose).foot_front, V.footF, 0);
    expect(Math.abs(pose.footFront.turn)).toBeGreaterThan(10);
    expect(sole[0]).toBeCloseTo(pose.x + pose.footFront.x, 6);
    expect(sole[1]).toBeCloseTo(pose.footFront.y, 6);
  });
});
