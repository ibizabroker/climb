export const TOUCH_MARGIN_PX = 16;
export const TOUCH_BUTTON_GAP_PX = 12;
export const TOUCH_MIN_JUMP_GAP_PX = 16;
export const TOUCH_ZONE_HEADROOM_PX = 24;
export const JUMP_SIZE_RATIO = 1.3;
/** Of Jump's size. Dash sits left of Jump. Its room is made only once the dash is unlocked, so a narrow screen keeps bigger buttons until then. */
export const DASH_SIZE_RATIO = 0.8;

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
  /** Whether Dash is shown and needs its room. */
  readonly dash: boolean;
}

export interface TouchLayout {
  readonly unit: number;
  readonly bottom: number;
  readonly stickX: number;
  readonly stickWidth: number;
  readonly stickHeight: number;
  /** Knob travel from the base centre, also the base's own radius. */
  readonly stickRadius: number;
  readonly knobSize: number;
  readonly jumpX: number;
  readonly jumpSize: number;
  readonly dashX: number;
  readonly dashSize: number;
  /** Dash is centred on Jump's height. */
  readonly dashBottom: number;
  readonly zoneHeight: number;
}

export function layoutTouchControls({ width, height, insets, scale, dash }: TouchLayoutInput): TouchLayout {
  const wanted = Math.min(0.17 * width, 0.12 * height) * scale;
  const dashGaps = dash ? 1 : 0;
  const fixedWidth = insets.left + insets.right + 2 * TOUCH_MARGIN_PX + (1 + dashGaps) * TOUCH_BUTTON_GAP_PX + TOUCH_MIN_JUMP_GAP_PX;
  const roomForUnit = Math.max(0, (width - fixedWidth) / (2 + JUMP_SIZE_RATIO * (1 + dashGaps * DASH_SIZE_RATIO)));
  const unit = Math.min(wanted, roomForUnit);
  const jumpSize = unit * JUMP_SIZE_RATIO;
  const dashSize = jumpSize * DASH_SIZE_RATIO;
  const jumpX = width - insets.right - TOUCH_MARGIN_PX - jumpSize;
  const bottom = insets.bottom + TOUCH_MARGIN_PX;
  return {
    unit,
    bottom,
    stickX: insets.left + TOUCH_MARGIN_PX,
    stickWidth: 2 * unit + TOUCH_BUTTON_GAP_PX,
    stickHeight: jumpSize,
    stickRadius: jumpSize / 2,
    knobSize: unit * 0.7,
    jumpX,
    jumpSize,
    dashX: jumpX - TOUCH_BUTTON_GAP_PX - dashSize,
    dashSize,
    dashBottom: bottom + (jumpSize - dashSize) / 2,
    zoneHeight: bottom + jumpSize + TOUCH_ZONE_HEADROOM_PX,
  };
}
