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
