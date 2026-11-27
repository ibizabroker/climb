export const STEP_HZ = 120;
export const STEP_SECONDS = 1 / STEP_HZ;

/** World space is tiles with y up. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/**
 * Edges are stored, never derived from an origin and a size, because collision
 * compares them with exact equality.
 */
export interface Rect {
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
}

/** -1 is left and 1 is right, the same encoding as `InputFrame.move`. */
export type Side = -1 | 1;

export interface InputFrame {
  readonly move: -1 | 0 | 1;
  readonly jumpHeld: boolean;
  readonly jumpPressed: boolean;
}

/** A collision box positioned by its feet, the bottom-centre point. */
export interface Body {
  readonly halfWidth: number;
  readonly height: number;
}

export interface Contacts {
  readonly below: boolean;
  readonly above: boolean;
  readonly left: boolean;
  readonly right: boolean;
}

/**
 * How the airborne phase began. Coyote time belongs to `ledge` and the input
 * lock to `wallJump`, so the two cannot be live together.
 */
export type AirOrigin =
  | { readonly via: 'ledge' }
  | { readonly via: 'drop' }
  | { readonly via: 'jump' }
  | { readonly via: 'wallJump'; readonly from: Side };

export type PlayerMode =
  | { readonly kind: 'grounded' }
  | {
      readonly kind: 'airborne';
      readonly origin: AirOrigin;
      /** Whole steps since this airborne phase began, 0 on the step that began it. */
      readonly steps: number;
      /** Whole steps since a jump press found nothing to jump from, or null. */
      readonly bufferedJump: number | null;
    }
  | { readonly kind: 'wallSlide'; readonly side: Side }
  | { readonly kind: 'dead' };

export interface Player {
  /** Feet, the bottom-centre of the body. */
  readonly pos: Vec2;
  /** Tiles per second. */
  readonly vel: Vec2;
  readonly mode: PlayerMode;
}
