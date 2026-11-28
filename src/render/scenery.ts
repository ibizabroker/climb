import { Group, type Object3D } from 'three';
import { godRays, mistSheets, sky } from './atmosphere';
import { forestLayer, type ForestLayer } from './forest';
import type { SharedUniforms } from './glsl';
import { motes } from './motes';
import type { QualityProfile } from './quality';

const MARGIN = 120;

/** Far to near. Nearer layers are darker and keep clear of the column, so they frame it instead of crossing behind the terrain. */
const FOREST: readonly ForestLayer[] = [
  { seed: 1, z: -110, halfWidth: 170, trees: 16, width: 3.2, clear: 0, color: 0x15425a, mist: 0x2b7a8c, mistAmount: 0.55, keepOut: 0, fronds: false },
  { seed: 2, z: -62, halfWidth: 110, trees: 10, width: 2.4, clear: 4, color: 0x12364c, mist: 0x22647a, mistAmount: 0.45, keepOut: 0, fronds: false },
  { seed: 3, z: -28, halfWidth: 80, trees: 8, width: 2.2, clear: 17, color: 0x0b2236, mist: 0x1a4f62, mistAmount: 0.3, keepOut: 15, fronds: true },
];
const FOREGROUND: ForestLayer = {
  seed: 4, z: 8, halfWidth: 60, trees: 8, width: 2.6, clear: 13, color: 0x0a1828, mist: 0x0f2c3c, mistAmount: 0.25, keepOut: 9.5, fronds: true,
};

/**
 * The world behind and beside the column: a glowing sky, layered giant trees fading into mist, light shafts,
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
  const [far, mid, near] = FOREST.map((layer) => forestLayer(layer, bottom, top, uniforms.time, quality.frondsPerBranch));
  const [mistFar, ...mistNear] = mistSheets(quality.mistDepths, columnHeight, uniforms);
  const layers: Object3D[] = [
    sky(columnHeight),
    ...[far, mistFar, mid].filter((layer) => layer !== undefined),
    ...(quality.godRays ? [godRays(columnHeight, uniforms.time)] : []),
    ...(near ? [near] : []),
    ...mistNear,
    motes({ count: quality.motesBack, near: -6, far: -90, seed: 5 }, uniforms, pixelRatio),
    forestLayer(FOREGROUND, bottom, top, uniforms.time, quality.frondsPerBranch),
  ];
  const scenery = new Group();
  scenery.name = 'scenery';
  layers.forEach((layer, order) => {
    layer.renderOrder = order;
    scenery.add(layer);
  });
  return scenery;
}
