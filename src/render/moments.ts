import type { Body, Player, Side } from '../sim/types';

/** A beat of Umbo's movement the world reacts to, at the point where it touches the world, in tiles. */
export type Moment =
  /** `fall` is how far Umbo dropped from the top of its arc, in tiles. */
  | { readonly kind: 'land'; readonly x: number; readonly y: number; readonly fall: number }
  | { readonly kind: 'jump'; readonly x: number; readonly y: number }
  /** `side` is the side of Umbo the wall was on. */
  | { readonly kind: 'wallKick'; readonly x: number; readonly y: number; readonly side: Side };

/** The moment one simulation step makes, if any. */
export function momentOf(previous: Player, current: Player, body: Body): Moment | null {
  const was = previous.mode;
  const mode = current.mode;
  const { x, y } = current.pos;
  if (mode.kind === 'grounded' && (was.kind === 'airborne' || was.kind === 'wallSlide')) {
    return { kind: 'land', x, y, fall: Math.max(0, was.fallFrom - y) };
  }
  if (mode.kind !== 'airborne' || mode.steps !== 0) return null;
  if (mode.origin.via === 'jump') return { kind: 'jump', x, y };
  if (mode.origin.via === 'wallJump') {
    const side = mode.origin.from;
    return { kind: 'wallKick', x: x + side * body.halfWidth, y: y + body.height * 0.4, side };
  }
  return null;
}
