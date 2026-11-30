import type { Object3D } from 'three';
import type { Body, Player, Rect } from '../sim/types';
import type { SharedUniforms } from './glsl';
import { momentOf } from './moments';
import { createMoths } from './moths';
import { createPeepers, peeperSites } from './peepers';
import { createPuffs } from './puffs';
import type { QualityProfile } from './quality';
import type { Umbo } from './umbo';

/**
 * The height the creature counts in the quality profiles were tuned for, in tiles. A taller level gets more of them, so
 * it keeps the tower's density. A shorter one keeps the tuned counts, as its bands do, so a one-screen room still has life.
 */
const TUNED_HEIGHT = 250;

export interface Life {
  /** The puffs, moths and peepers, to add to the gameplay scene. */
  readonly objects: readonly Object3D[];
  /** Reads one simulation step for the moments the world answers. */
  readonly step: (previous: Player, current: Player, now: number) => void;
  /** Moves everything on around Umbo, whose feet are at `x`, `y`. Call once per rendered frame. */
  readonly frame: (x: number, y: number, now: number) => void;
}

/**
 * The world reacting to Umbo: spores puffed by its landings and kicks, its cap spots flashing as it jumps, and the
 * small creatures living along the climb. Render-only.
 */
export function createLife(
  solids: readonly Rect[],
  height: number,
  body: Body,
  umbo: Umbo,
  quality: QualityProfile,
  uniforms: SharedUniforms,
  pointScale: { value: number },
): Life {
  const puffs = createPuffs(quality.puffs, uniforms, pointScale, umbo.setSpark);
  const perHeight = (count: number): number => Math.round((count * Math.max(height, TUNED_HEIGHT)) / TUNED_HEIGHT);
  const moths = createMoths(perHeight(quality.moths), solids, height, uniforms, pointScale);
  const peepers = createPeepers(peeperSites(solids, perHeight(quality.peepers), 9), quality.terrainDetail, uniforms, pointScale);
  puffs.points.name = 'puffs';
  moths.points.name = 'moths';
  peepers.points.name = 'peepers';
  return {
    objects: [puffs.points, moths.points, peepers.points],
    step(previous, current, now) {
      const moment = momentOf(previous, current, body);
      if (moment) puffs.react(moment, now);
    },
    frame(x, y, now) {
      puffs.update(now);
      moths.update(x, y + body.height * 0.5, now);
      peepers.update(x, y + body.height, now);
    },
  };
}
