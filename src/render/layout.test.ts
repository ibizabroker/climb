import { describe, expect, it } from 'vitest';
import { canvasView, columnFill, COLUMN_MAX_HEIGHT, COLUMN_WIDTH, columnViewport, METER_FONT_PX, meterBox, sceneryPull } from './layout';

describe('columnViewport', () => {
  it('shows world beside the column on a 1440x900 laptop', () => {
    const v = columnViewport({ width: 1440, height: 900 });
    expect(v.visibleWidth).toBeCloseTo(51.2, 6);
    expect(v.visibleHeight).toBe(32);
    expect(v.letterbox).toEqual({ top: 0, bottom: 0 });
  });

  it('fits the column width and shows extra tower on a 390x844 phone', () => {
    const v = columnViewport({ width: 390, height: 844 });
    expect(v.visibleWidth).toBe(COLUMN_WIDTH);
    expect(v.visibleHeight).toBeCloseTo((18 * 844) / 390, 6);
    expect(v.visibleHeight).toBeGreaterThan(32);
    expect(v.visibleHeight).toBeLessThan(COLUMN_MAX_HEIGHT);
    expect(v.letterbox).toEqual({ top: 0, bottom: 0 });
  });

  it('shows more sides on a 2560x1080 ultra-wide without growing taller', () => {
    const v = columnViewport({ width: 2560, height: 1080 });
    expect(v.visibleWidth).toBeCloseTo((32 * 2560) / 1080, 6);
    expect(v.visibleHeight).toBe(32);
  });

  it('caps the height at 9:21 and letterboxes a 360x900 screen', () => {
    const v = columnViewport({ width: 360, height: 900 });
    expect(v.visibleWidth).toBe(COLUMN_WIDTH);
    expect(v.visibleHeight).toBe(COLUMN_MAX_HEIGHT);
    const contentHeight = 900 - v.letterbox.top - v.letterbox.bottom;
    expect(contentHeight).toBeCloseTo((360 * 21) / 9, 6);
    expect(v.letterbox.top).toBeGreaterThan(0);
    expect(v.letterbox.top).toBe(v.letterbox.bottom);
  });

  it('never shows less than 18 units wide', () => {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [2560, 1080],
      [360, 900],
      [200, 2000],
      [3000, 300],
    ] as const) {
      expect(columnViewport({ width, height }).visibleWidth).toBeGreaterThanOrEqual(
        COLUMN_WIDTH - 1e-9,
      );
    }
  });

  it('stops growing taller once the screen is taller than 9:21', () => {
    const heights = [800, 900, 1200, 2000, 5000].map(
      (height) => columnViewport({ width: 360, height }).visibleHeight,
    );
    expect(heights.every((h) => h <= COLUMN_MAX_HEIGHT)).toBe(true);
    expect(heights.slice(1).every((h) => h === COLUMN_MAX_HEIGHT)).toBe(true);
  });

  it('survives a zero-size screen', () => {
    const v = columnViewport({ width: 0, height: 0 });
    expect(Number.isFinite(v.visibleWidth)).toBe(true);
    expect(Number.isFinite(v.visibleHeight)).toBe(true);
  });
});

describe('meterBox', () => {
  const screens = {
    'a 1440x900 laptop': { width: 1440, height: 900 },
    'a 2560x1080 ultra-wide': { width: 2560, height: 1080 },
    'a 390x844 phone': { width: 390, height: 844 },
    'a 412x915 phone': { width: 412, height: 915 },
    'a letterboxed 360x900 phone': { width: 360, height: 900 },
    'an 800x1200 tablet': { width: 800, height: 1200 },
    'a 600x900 window': { width: 600, height: 900 },
  };

  for (const [name, screen] of Object.entries(screens)) {
    it(`keeps the meter on screen and off the play area, or on its top-right corner against the wall, on ${name}`, () => {
      const viewport = columnViewport(screen);
      const box = meterBox(screen, viewport);
      const tilePx = screen.width / viewport.visibleWidth;
      const playRight = (screen.width + (COLUMN_WIDTH - 2) * tilePx) / 2;
      const columnRight = playRight + tilePx;
      const right = box.left + box.width;
      if (box.align === 'left') {
        expect(box.left).toBeGreaterThanOrEqual(playRight - 1e-6);
        expect(right).toBeLessThanOrEqual(screen.width);
      } else {
        expect(right).toBeGreaterThan(playRight);
        expect(right).toBeLessThanOrEqual(columnRight + 1e-6);
      }
      expect(box.top).toBeGreaterThanOrEqual(viewport.letterbox.top);
    });
  }

  it('fits "best 113" at full size on a 390x844 phone', () => {
    const screen = { width: 390, height: 844 };
    const box = meterBox(screen, columnViewport(screen));
    expect(box.align).toBe('right');
    expect(box.width).toBeGreaterThanOrEqual('best 113'.length * METER_FONT_PX * 0.6);
  });

  it('keeps the meter below the notch and left of the right inset on a 390x844 phone', () => {
    const screen = { width: 390, height: 844 };
    const box = meterBox(screen, columnViewport(screen), { top: 47, right: 44 });
    expect(box.top).toBeGreaterThanOrEqual(47);
    expect(box.left + box.width).toBeLessThanOrEqual(390 - 44);
  });
});

describe('canvasView', () => {
  const screens = [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 3440, height: 1440 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 360, height: 900 },
    { width: 360, height: 1400 },
    { width: 844, height: 390 },
  ];

  it.each(screens)('keeps the column pixel size on $width x $height', (screen) => {
    const viewport = columnViewport(screen);
    const view = canvasView(screen, viewport);
    const columnTilePx = screen.width / viewport.visibleWidth;
    expect(view.visibleWidth).toBe(viewport.visibleWidth);
    expect(screen.height / view.visibleHeight).toBeCloseTo(columnTilePx, 9);
  });

  it('matches the column view when nothing is letterboxed', () => {
    const viewport = columnViewport({ width: 1920, height: 1080 });
    expect(canvasView({ width: 1920, height: 1080 }, viewport).visibleHeight).toBeCloseTo(viewport.visibleHeight, 9);
  });

  it('shows the bars as extra tiles above and below a letterboxed column', () => {
    const screen = { width: 360, height: 900 };
    const viewport = columnViewport(screen);
    const view = canvasView(screen, viewport);
    const barTiles = viewport.letterbox.top / (screen.width / COLUMN_WIDTH);
    expect(view.visibleHeight).toBeCloseTo(COLUMN_MAX_HEIGHT + 2 * barTiles, 9);
  });
});

describe('columnFill', () => {
  it('is 0 on desktops, 1 on portrait phones, and between on a portrait tablet', () => {
    expect(columnFill({ width: 1280, height: 720 })).toBe(0);
    expect(columnFill({ width: 1440, height: 900 })).toBe(0);
    expect(columnFill({ width: 844, height: 390 })).toBe(0);
    expect(columnFill({ width: 390, height: 844 })).toBe(1);
    expect(columnFill({ width: 412, height: 915 })).toBe(1);
    const tablet = columnFill({ width: 800, height: 1200 });
    expect(tablet).toBeGreaterThan(0.5);
    expect(tablet).toBeLessThan(1);
  });
});

describe('sceneryPull', () => {
  it('leaves scenery in place wherever it shows beside the column', () => {
    for (const screen of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 800, height: 1200 }, { width: 844, height: 390 }]) {
      expect(sceneryPull(screen, -32)).toBe(1);
    }
  });

  it('draws a phone\'s giants about halfway toward the column at every depth', () => {
    for (const z of [-32, -75, -135]) {
      expect(sceneryPull({ width: 390, height: 844 }, z)).toBeGreaterThan(0.4);
      expect(sceneryPull({ width: 390, height: 844 }, z)).toBeLessThan(0.7);
    }
  });
});
