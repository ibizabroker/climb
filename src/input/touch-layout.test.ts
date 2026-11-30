import { describe, expect, it } from 'vitest';
import { DASH_SIZE_RATIO, layoutTouchControls, TOUCH_BUTTON_GAP_PX, TOUCH_MIN_JUMP_GAP_PX } from './touch-layout';

const NO_INSETS = { left: 0, right: 0, bottom: 0 };
const SIDE_INSETS = { left: 44, right: 44, bottom: 34 };

describe('layoutTouchControls', () => {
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
        it(`keeps a gap between the stick region, Dash, and Jump at scale ${scale}, ${width}x${height}, ${name}`, () => {
          const layout = layoutTouchControls({ width, height, insets, scale, dash: true });
          const stickEdge = layout.stickX + layout.stickWidth;
          expect(layout.dashX - stickEdge).toBeGreaterThanOrEqual(TOUCH_MIN_JUMP_GAP_PX - 1e-9);
          expect(layout.jumpX - (layout.dashX + layout.dashSize)).toBeGreaterThanOrEqual(TOUCH_BUTTON_GAP_PX - 1e-9);
          expect(layout.dashSize).toBeCloseTo(layout.jumpSize * DASH_SIZE_RATIO, 9);
          expect(layout.stickX).toBeGreaterThanOrEqual(insets.left);
          expect(layout.jumpX + layout.jumpSize).toBeLessThanOrEqual(width - insets.right + 1e-9);
        });
      }
    }
  }

  it('shrinks the buttons only when the width runs out', () => {
    const roomy = layoutTouchControls({ width: 412, height: 915, insets: NO_INSETS, scale: 1, dash: true });
    expect(roomy.unit).toBeCloseTo(0.17 * 412, 6);
    const tight = layoutTouchControls({ width: 412, height: 915, insets: SIDE_INSETS, scale: 1.5, dash: true });
    expect(tight.unit).toBeLessThan(0.17 * 412 * 1.5);
  });

  it('makes room for Dash only once it is shown', () => {
    const tight = { width: 320, height: 640, insets: SIDE_INSETS, scale: 1.5 };
    const before = layoutTouchControls({ ...tight, dash: false });
    const after = layoutTouchControls({ ...tight, dash: true });
    expect(before.unit).toBeGreaterThan(after.unit);
    expect(before.jumpX - (before.stickX + before.stickWidth)).toBeGreaterThanOrEqual(TOUCH_MIN_JUMP_GAP_PX - 1e-9);
    const roomy = { width: 412, height: 915, insets: NO_INSETS, scale: 1 };
    expect(layoutTouchControls({ ...roomy, dash: false }).unit).toBe(layoutTouchControls({ ...roomy, dash: true }).unit);
  });

  it('fits the whole base inside the stick region', () => {
    const layout = layoutTouchControls({ width: 320, height: 640, insets: SIDE_INSETS, scale: 1.5, dash: true });
    expect(2 * layout.stickRadius).toBeLessThanOrEqual(layout.stickWidth);
    expect(2 * layout.stickRadius).toBeLessThanOrEqual(layout.stickHeight + 1e-9);
  });

  it('covers the tallest button in the touch zone', () => {
    const layout = layoutTouchControls({ width: 412, height: 915, insets: SIDE_INSETS, scale: 1, dash: true });
    expect(layout.zoneHeight).toBeGreaterThan(layout.bottom + layout.jumpSize);
  });
});
