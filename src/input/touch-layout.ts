export const TOUCH_MARGIN_PX = 16;
export const TOUCH_BUTTON_GAP_PX = 12;
export const TOUCH_MIN_JUMP_GAP_PX = 16;
export const TOUCH_ZONE_HEADROOM_PX = 24;
export const JUMP_SIZE_RATIO = 1.3;

export interface SafeInsets {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
}

export interface TouchLayoutInput {
  readonly width: number;
  readonly height: number;
  readonly insets: SafeInsets;
  readonly scale: number;
}

export interface TouchLayout {
  readonly unit: number;
  readonly bottom: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly jumpX: number;
  readonly jumpSize: number;
  readonly zoneHeight: number;
}

export function layoutTouchButtons({ width, height, insets, scale }: TouchLayoutInput): TouchLayout {
  const wanted = Math.min(0.17 * width, 0.12 * height) * scale;
  const fixedWidth = insets.left + insets.right + 2 * TOUCH_MARGIN_PX + TOUCH_BUTTON_GAP_PX + TOUCH_MIN_JUMP_GAP_PX;
  const roomForUnit = Math.max(0, (width - fixedWidth) / (2 + JUMP_SIZE_RATIO));
  const unit = Math.min(wanted, roomForUnit);
  const jumpSize = unit * JUMP_SIZE_RATIO;
  const bottom = insets.bottom + TOUCH_MARGIN_PX;
  const leftX = insets.left + TOUCH_MARGIN_PX;
  return {
    unit,
    bottom,
    leftX,
    rightX: leftX + unit + TOUCH_BUTTON_GAP_PX,
    jumpX: width - insets.right - TOUCH_MARGIN_PX - jumpSize,
    jumpSize,
    zoneHeight: bottom + jumpSize + TOUCH_ZONE_HEADROOM_PX,
  };
}
