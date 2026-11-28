import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { animate } from './testkit';
import { apply, partTransforms } from './transforms';

const M = UMBO.motion;

describe('Umbo on a wall slide', () => {
  it('keeps the cap rim and the wall-side tassel bulb out of the wall once the slide settles', () => {
    const wallX = UMBO.collisionBox.x + UMBO.collisionBox.w;
    const run = animate([{ steps: 40, move: -1 }, { steps: 140, move: -1, jump: true }]);
    const settled = run.filter((s) => s.player.mode.kind === 'wallSlide' && s.player.mode.steps > 30);
    expect(settled.length).toBeGreaterThan(20);
    for (const { pose } of settled) {
      const maps = partTransforms(pose);
      expect(apply(maps.cap, 36, M.cap.seatY)[0]).toBeLessThanOrEqual(wallX + 0.01);
      expect(apply(maps.tassel_front, 30, -32.5)[0] + 3.8).toBeLessThanOrEqual(wallX + 0.01);
    }
  });
});
