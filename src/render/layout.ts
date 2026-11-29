export const COLUMN_WIDTH = 18;
export const COLUMN_BASE_HEIGHT = 32;
export const COLUMN_MAX_HEIGHT = 42;
/** The camera's vertical field of view over the column. */
export const FOV_DEGREES = 40;

/** How many tiles tall a landscape screen shows at depth z, the column standing at z = 0. */
export function screenHeightAt(z: number): number {
  const distance = COLUMN_BASE_HEIGHT / 2 / Math.tan((FOV_DEGREES * Math.PI) / 360);
  return (COLUMN_BASE_HEIGHT * (distance - z)) / distance;
}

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

/**
 * How fully the column spans the screen: 0 on a landscape screen with scenery beside it, 1 on a portrait phone
 * where the column is all there is. Scenery lights that go out inside the column on a wide screen stay partly lit
 * as it rises, or a phone would show none of them.
 */
export function columnFill(screen: ScreenSize): number {
  const share = COLUMN_WIDTH / columnViewport(screen).visibleWidth;
  const t = Math.min(1, Math.max(0, (share - 0.5) / 0.5));
  return t * t * (3 - 2 * t);
}

const cameraDistance = (viewport: ColumnViewport): number =>
  viewport.visibleHeight / 2 / Math.tan((FOV_DEGREES * Math.PI) / 360);
const halfWidthAt = (viewport: ColumnViewport, z: number): number =>
  ((viewport.visibleWidth / 2) * (cameraDistance(viewport) - z)) / cameraDistance(viewport);
const WIDESCREEN = columnViewport({ width: 16, height: 9 });

/**
 * How far toward the column scenery at depth z moves on a screen the column spans, so a giant that stands beside
 * the column on a 16:9 screen still frames it on a phone: its distance from the column's centre is scaled by this.
 * The square root keeps the stipes near the screen's edges, so the middle of the climb stays clear. 1 on any
 * screen with scenery beside the column.
 */
export function sceneryPull(screen: ScreenSize, z: number): number {
  const viewport = columnViewport(screen);
  if (viewport.visibleWidth > COLUMN_WIDTH) return 1;
  return Math.sqrt(halfWidthAt(viewport, z) / halfWidthAt(WIDESCREEN, z));
}

export interface CanvasView {
  readonly visibleWidth: number;
  readonly visibleHeight: number;
}

/**
 * The world the full-screen canvas shows, in tiles. It has the column's pixels per tile, so the
 * column stays where `columnViewport` puts it and the letterbox bars show scenery instead.
 */
export function canvasView(screen: ScreenSize, viewport: ColumnViewport): CanvasView {
  const tilePx = Math.max(1, screen.width) / viewport.visibleWidth;
  return { visibleWidth: viewport.visibleWidth, visibleHeight: Math.max(1, screen.height) / tilePx };
}

export interface MeterBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly fontPx: number;
  readonly placement: 'gutter' | 'wall';
}

const METER_MARGIN_PX = 8;
const METER_FONT_PX = 14;
const MONOSPACE_ADVANCE_EM = 0.62;
const WIDE_METER_CHARS = 8;
const WALL_METER_CHARS = 3;

/** The screen edges a notch, status bar, or home indicator covers, in CSS pixels. */
export interface MeterInsets {
  readonly top: number;
  readonly right: number;
}

const NO_INSETS: MeterInsets = { top: 0, right: 0 };

export function meterBox(screen: ScreenSize, viewport: ColumnViewport, insets: MeterInsets = NO_INSETS): MeterBox {
  const tilePx = screen.width / viewport.visibleWidth;
  const columnRight = (screen.width + COLUMN_WIDTH * tilePx) / 2;
  const top = Math.max(viewport.letterbox.top, insets.top) + METER_MARGIN_PX;
  const wideWidth = WIDE_METER_CHARS * METER_FONT_PX * MONOSPACE_ADVANCE_EM;
  if (screen.width - insets.right - columnRight >= wideWidth + 2 * METER_MARGIN_PX) {
    return { left: columnRight + METER_MARGIN_PX, top, width: wideWidth, fontPx: METER_FONT_PX, placement: 'gutter' };
  }
  const fontPx = Math.min(METER_FONT_PX, Math.floor(tilePx / (WALL_METER_CHARS * MONOSPACE_ADVANCE_EM)));
  return { left: Math.min(columnRight, screen.width - insets.right) - tilePx, top, width: tilePx, fontPx, placement: 'wall' };
}
