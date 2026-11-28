import { UMBO } from '../art/umbo/spec';
import { apply, capMap, type CapFrame } from './transforms';

const BOX = UMBO.collisionBox;
/** The wall Umbo slides on is the facing edge of the collision box. */
const WALL_X = BOX.x + BOX.w;
const DEGREES = 180 / Math.PI;
/** From the cap and tassel drawings: the rim's widest point, and the bulb at the end of the thread. */
const CAP_RIM = [36, UMBO.motion.cap.seatY] as const;
const BULB_RADIUS = 3.8;
const [ANCHOR_X, ANCHOR_Y] = UMBO.motion.tassel.anchorFront;
const THREAD = UMBO.motion.tassel.length;

/** Art units the cap rim reaches past the wall, 0 when it is clear. */
export function capPastWall(frame: CapFrame): number {
  return Math.max(0, apply(capMap(frame), ...CAP_RIM)[0] - WALL_X);
}

/**
 * The smallest front tassel angle, in degrees, that keeps its bulb out of the wall.
 * `nearWall` runs from 0, where the wall is out of reach, to 1 against it, so the limit closes in smoothly.
 */
export function tasselFloorAtWall(frame: CapFrame, nearWall: number): number {
  const map = capMap(frame);
  const [anchorX] = apply(map, ANCHOR_X, ANCHOR_Y);
  const limit = WALL_X - BULB_RADIUS + (1 - nearWall) * 2 * THREAD;
  const stretch = Math.hypot(map[0], map[2]);
  const reach = (anchorX - limit) / (stretch * THREAD);
  if (reach <= -1) return Number.NEGATIVE_INFINITY;
  return (Math.atan2(map[2], map[0]) + Math.asin(Math.min(1, reach))) * DEGREES;
}
