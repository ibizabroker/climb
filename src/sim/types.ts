export const STEP_HZ = 120;
export const STEP_SECONDS = 1 / STEP_HZ;

/** World space is tiles with y up. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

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
  readonly dashHeld: boolean;
  /** True on the one step that follows a dash press, like `jumpPressed`. */
  readonly dashPressed: boolean;
}

export const IDLE_FRAME: InputFrame = {
  move: 0,
  jumpHeld: false,
  jumpPressed: false,
  dashHeld: false,
  dashPressed: false,
};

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

export type AirOrigin =
  | { readonly via: 'ledge' }
  /** `blown` is how far the wind has moved the body away from the wall since it left, negative toward it. A body no wind has moved has none. */
  | { readonly via: 'wall'; readonly from: Side; readonly blown?: number }
  | { readonly via: 'drop' }
  | { readonly via: 'jump' }
  | { readonly via: 'wallJump'; readonly from: Side };

export type DeathCause = 'fall' | 'thorns';

export type PlayerMode =
  | { readonly kind: 'grounded' }
  | {
      readonly kind: 'airborne';
      readonly origin: AirOrigin;
      /** Whole steps since this airborne phase began, 0 on the step that began it. */
      readonly steps: number;
      /** Whole steps since a jump press found nothing to jump from, or null. */
      readonly bufferedJump: number | null;
      readonly fallFrom: number;
    }
  | {
      readonly kind: 'wallSlide';
      readonly side: Side;
      readonly steps: number;
      readonly fallFrom: number;
    }
  | {
      /** Straight at the dash speed, with no gravity: sideways, or along `aim`. */
      readonly kind: 'dash';
      readonly side: Side;
      /** The unit vector a sling flies along. A plain dash never has the key, not even as undefined, because goldens hash every key of the mode. */
      readonly aim?: Vec2;
      /** Whole steps the dash has moved, 0 before its first. */
      readonly steps: number;
      /** Whole steps since the feet last stood on a floor during the dash, or null for a dash begun off the floor. */
      readonly sinceGround: number | null;
      /** Whole steps since a jump press found nothing to jump from, or null. */
      readonly bufferedJump: number | null;
      readonly fallFrom: number;
    }
  | { readonly kind: 'dead'; readonly cause: DeathCause };

export interface Player {
  /** Feet, the bottom-centre of the body. */
  readonly pos: Vec2;
  /** Tiles per second. */
  readonly vel: Vec2;
  readonly mode: PlayerMode;
}
