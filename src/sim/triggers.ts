import { PLAYER_BODY } from './player';
import type { Player, Rect, Vec2 } from './types';

const HALF_WIDTH = 0.5;
/** The tile at the crown shrine's base and the tile above it, in tiles from the base. */
export const BASE_TILES: Rect = { left: -HALF_WIDTH, bottom: 0, right: HALF_WIDTH, top: 2 };

/** Whether the body overlaps `reach`, a rect in tiles from `base`. */
export function touchesReach(player: Player, base: Vec2, reach: Rect): boolean {
  const { x, y } = player.pos;
  return (
    x + PLAYER_BODY.halfWidth > base.x + reach.left &&
    x - PLAYER_BODY.halfWidth < base.x + reach.right &&
    y + PLAYER_BODY.height > base.y + reach.bottom &&
    y < base.y + reach.top
  );
}

/** Whether the body overlaps the crown shrine's trigger, the tile at `base` and the tile above it, since nothing draws the crown. */
export function touchesBase(player: Player, base: Vec2): boolean {
  return touchesReach(player, base, BASE_TILES);
}

/** Whether the body overlaps the tile centred on `centre`, where a potion or a seed floats. */
export function touchesTile(player: Player, centre: Vec2): boolean {
  const { x, y } = player.pos;
  return (
    x + PLAYER_BODY.halfWidth > centre.x - HALF_WIDTH &&
    x - PLAYER_BODY.halfWidth < centre.x + HALF_WIDTH &&
    y + PLAYER_BODY.height > centre.y - HALF_WIDTH &&
    y < centre.y + HALF_WIDTH
  );
}
