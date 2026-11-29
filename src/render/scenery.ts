import { Group, type Object3D } from 'three';
import { godRays, mistSheets, sky } from './atmosphere';
import { fungusLayer, type FungusLayer } from './fungi';
import type { SharedUniforms } from './glsl';
import { motes } from './motes';
import type { QualityProfile } from './quality';

const MARGIN = 120;

/** Far to near. Nearer layers are darker and keep clear of the column, so they frame it instead of crossing behind the terrain. */
const FUNGI: readonly FungusLayer[] = [
  { seed: 1, z: -110, halfWidth: 170, stalks: 16, width: 1.6, clear: 0, shade: 1.25, mistAmount: 0.55, glow: 0.6, keepOut: 0, detail: false },
  { seed: 2, z: -62, halfWidth: 110, stalks: 9, width: 1.2, clear: 4, shade: 0.8, mistAmount: 0.45, glow: 0.85, keepOut: 0, detail: true },
  { seed: 3, z: -28, halfWidth: 80, stalks: 5, width: 1.1, clear: 17, shade: 0.45, mistAmount: 0.3, glow: 1, keepOut: 15, detail: true },
];
const FOREGROUND: FungusLayer = {
  seed: 4, z: 8, halfWidth: 60, stalks: 0, width: 1.4, clear: 13.5, shade: 0.22, mistAmount: 0.15, glow: 0.9, keepOut: 9.5, detail: true, wall: true,
};

/**
 * The world behind and beside the column: a glowing sky, layered giant mushrooms fading into mist, light shafts,
 * and drifting motes. Parallax comes from the perspective camera: deeper layers move less as the camera climbs.
 * Everything animates on the shared uniforms, so the scenery does no per-frame work of its own.
 */
export function createScenery(
  columnHeight: number,
  uniforms: SharedUniforms,
  quality: QualityProfile,
  pixelRatio: { value: number },
): Object3D {
  const bottom = -MARGIN;
  const top = columnHeight + MARGIN;
  const [far, mid, near] = FUNGI.map((layer) => fungusLayer(layer, bottom, top, uniforms.time, columnHeight));
  const [mistFar, ...mistNear] = mistSheets(quality.mistDepths, columnHeight, uniforms);
  const layers: Object3D[] = [
    sky(columnHeight),
    ...[far, mistFar, mid].filter((layer) => layer !== undefined),
    ...(quality.godRays ? [godRays(columnHeight, uniforms.time)] : []),
    ...(near ? [near] : []),
    ...mistNear,
    motes({ count: quality.motesBack, near: -6, far: -90, seed: 5 }, uniforms, pixelRatio),
    fungusLayer(FOREGROUND, bottom, top, uniforms.time, columnHeight),
  ];
  const scenery = new Group();
  scenery.name = 'scenery';
  layers.forEach((layer, order) => {
    layer.traverse((part) => {
      part.renderOrder = order;
    });
    scenery.add(layer);
  });
  return scenery;
}
