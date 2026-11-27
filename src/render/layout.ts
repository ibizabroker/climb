export const COLUMN_WIDTH = 18;
export const COLUMN_BASE_HEIGHT = 32;
export const COLUMN_MAX_HEIGHT = 42;

const BASE_ASPECT = COLUMN_WIDTH / COLUMN_BASE_HEIGHT;
const MAX_HEIGHT_ASPECT = COLUMN_WIDTH / COLUMN_MAX_HEIGHT;

export interface ScreenSize {
  width: number;
  height: number;
}

export interface Letterbox {
  top: number;
  bottom: number;
}

export interface ColumnViewport {
  visibleWidth: number;
  visibleHeight: number;
  letterbox: Letterbox;
}

export function columnViewport(screen: ScreenSize): ColumnViewport {
  const width = Math.max(1, screen.width);
  const height = Math.max(1, screen.height);
  const aspect = width / height;

  if (aspect >= BASE_ASPECT) {
    return {
      visibleWidth: COLUMN_BASE_HEIGHT * aspect,
      visibleHeight: COLUMN_BASE_HEIGHT,
      letterbox: { top: 0, bottom: 0 },
    };
  }

  if (aspect >= MAX_HEIGHT_ASPECT) {
    return {
      visibleWidth: COLUMN_WIDTH,
      visibleHeight: COLUMN_WIDTH / aspect,
      letterbox: { top: 0, bottom: 0 },
    };
  }

  const bar = (height - width / MAX_HEIGHT_ASPECT) / 2;
  return {
    visibleWidth: COLUMN_WIDTH,
    visibleHeight: COLUMN_MAX_HEIGHT,
    letterbox: { top: bar, bottom: bar },
  };
}

export interface MeterBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly fontPx: number;
  /** Numbers only, for the one-tile wall strip. */
  readonly compact: boolean;
}

const METER_MARGIN_PX = 8;
const METER_FONT_PX = 14;
const MONOSPACE_ADVANCE_EM = 0.62;
const WIDE_METER_CHARS = 8;
const COMPACT_METER_CHARS = 3;

/**
 * Places the height meter in the gutter right of the column when it fits, and
 * otherwise over the column's right wall, so it never covers the play area.
 */
export function meterBox(screen: ScreenSize, viewport: ColumnViewport): MeterBox {
  const tilePx = screen.width / viewport.visibleWidth;
  const columnRight = (screen.width + COLUMN_WIDTH * tilePx) / 2;
  const top = viewport.letterbox.top + METER_MARGIN_PX;
  const wideWidth = WIDE_METER_CHARS * METER_FONT_PX * MONOSPACE_ADVANCE_EM;
  if (screen.width - columnRight >= wideWidth + 2 * METER_MARGIN_PX) {
    return { left: columnRight + METER_MARGIN_PX, top, width: wideWidth, fontPx: METER_FONT_PX, compact: false };
  }
  const fontPx = Math.min(METER_FONT_PX, Math.floor(tilePx / (COMPACT_METER_CHARS * MONOSPACE_ADVANCE_EM)));
  return { left: columnRight - tilePx, top, width: tilePx, fontPx, compact: true };
}
