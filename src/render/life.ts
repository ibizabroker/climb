import type { Object3D } from 'three';
import type { Body, Player } from '../sim/types';
import type { SharedUniforms } from './glsl';
import { momentOf } from './moments';
import { createPuffs } from './puffs';
import type { QualityProfile } from './quality';
import type { Umbo } from './umbo';

export interface Life {
  /** What the world puts in the gameplay scene. */
  readonly objects: readonly Object3D[];
  /** Reads one simulation step for the moments the world answers. */
  readonly step: (previous: Player, current: Player, now: number) => void;
  /** Moves everything on. Call once per rendered frame. */
  readonly frame: (now: number) => void;
}

/** The world reacting to Umbo: spores puffed by its landings and kicks, and its cap spots flashing as it jumps. Render-only. */
export function createLife(body: Body, umbo: Umbo, quality: QualityProfile, uniforms: SharedUniforms, pointScale: { value: number }): Life {
  const puffs = createPuffs(quality.puffs, uniforms, pointScale, umbo.setSpark);
  return {
    objects: [puffs.points],
    step(previous, current, now) {
      const moment = momentOf(previous, current, body);
      if (moment) puffs.react(moment, now);
    },
    frame(now) {
      puffs.update(now);
    },
  };
}
