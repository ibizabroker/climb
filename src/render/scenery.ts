import { Group, type Object3D } from 'three';
import { godRays, mistSheets, sky } from './atmosphere';
import { fungusLayer, type FungusLayer } from './fungi';
import { heroAtlas, heroLayer, type HeroLayer } from './heroes';
import type { SharedUniforms } from './glsl';
import { motes } from './motes';
import type { QualityProfile } from './quality';

const MARGIN = 120;

/** Far to near: pale silhouettes deep in the haze, then a few giants, then the nearest ones, dark and crisp. */
const HEROES: readonly HeroLayer[] = [
  { seed: 7, z: -135, width: 90, spacing: 45, offset: [10, 110], shade: 1.2, fog: 0.8, glow: 0.2, rim: 1.6 },
  { seed: 1, z: -75, width: 75, spacing: 75, offset: [15, 55], shade: 0.8, fog: 0.4, glow: 0.6, rim: 1 },
  { seed: 3, z: -32, width: 55, spacing: 55, offset: [20, 30], shade: 0.35, fog: 0.05, glow: 1, rim: 0.3 },
];
const FOREGROUND: FungusLayer = {
  seed: 4, z: 8, halfWidth: 60, stalks: 0, width: 1.4, clear: 13.5, shade: 0.4, fog: 0, glow: 0.9, blur: 5, keepOut: 9.5, detail: true, wall: true,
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
  const atlas = heroAtlas();
  const [farthest, far, near] = HEROES.map((layer) => heroLayer(layer, atlas, bottom, top, columnHeight, uniforms.time));
  const [mistFar, ...mistNear] = mistSheets(quality.mistDepths, columnHeight, uniforms);
  const layers: Object3D[] = [
    sky(columnHeight),
    ...[farthest, mistFar, far].filter((layer) => layer !== undefined),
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
