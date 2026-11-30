import { PLAYER_BODY } from './player';
import type { Player, Vec2 } from './types';

const HALF_WIDTH = 0.5;
const HEIGHT = 2;

/** Whether the body overlaps the trigger of a lantern or shrine: the tile at `base` and the tile above it. */
export function touchesBase(player: Player, base: Vec2): boolean {
  const { x, y } = player.pos;
  return (
    x + PLAYER_BODY.halfWidth > base.x - HALF_WIDTH &&
    x - PLAYER_BODY.halfWidth < base.x + HALF_WIDTH &&
    y + PLAYER_BODY.height > base.y &&
    y < base.y + HEIGHT
  );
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
