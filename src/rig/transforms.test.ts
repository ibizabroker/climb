import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { animate } from './testkit';
import { apply, partTransforms } from './transforms';

const SEAT_Y = UMBO.motion.cap.seatY;
const settledIdle = () => animate([{ steps: 240 }]).at(-1)!.pose;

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
});
