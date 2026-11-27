import { describe, expect, it } from 'vitest';
import { layoutTouchButtons, TOUCH_MIN_JUMP_GAP_PX } from './touch-layout';

const NO_INSETS = { left: 0, right: 0, bottom: 0 };
const SIDE_INSETS = { left: 44, right: 44, bottom: 34 };

describe('layoutTouchButtons', () => {
  for (const [width, height] of [
    [412, 915],
    [320, 640],
    [915, 412],
  ] as const) {
    for (const [name, insets] of [
      ['no insets', NO_INSETS],
      ['44px side insets', SIDE_INSETS],
    ] as const) {
      for (const scale of [0.7, 1, 1.5]) {
        it(`keeps a gap between Right and Jump at scale ${scale}, ${width}x${height}, ${name}`, () => {
          const layout = layoutTouchButtons({ width, height, insets, scale });
          const rightEdge = layout.rightX + layout.unit;
          expect(layout.jumpX - rightEdge).toBeGreaterThanOrEqual(TOUCH_MIN_JUMP_GAP_PX - 1e-9);
          expect(layout.leftX).toBeGreaterThanOrEqual(insets.left);
          expect(layout.jumpX + layout.jumpSize).toBeLessThanOrEqual(width - insets.right + 1e-9);
        });
      }
    }
  }

  it('shrinks the buttons only when the width runs out', () => {
    const roomy = layoutTouchButtons({ width: 412, height: 915, insets: NO_INSETS, scale: 1.5 });
    expect(roomy.unit).toBeCloseTo(0.17 * 412 * 1.5, 6);
    const tight = layoutTouchButtons({ width: 412, height: 915, insets: SIDE_INSETS, scale: 1.5 });
    expect(tight.unit).toBeLessThan(0.17 * 412 * 1.5);
  });

  it('covers the tallest button in the touch zone', () => {
    const layout = layoutTouchButtons({ width: 412, height: 915, insets: SIDE_INSETS, scale: 1 });
    expect(layout.zoneHeight).toBeGreaterThan(layout.bottom + layout.jumpSize);
  });
});
