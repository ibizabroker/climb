import { Group, type Object3D } from 'three';
import { godRays, mistSheets, sky } from './atmosphere';
import { heroAtlas, heroLayer, type HeroLayer } from './heroes';
import { placeHeroes } from './hero-placement';
import type { SharedUniforms } from './glsl';
import { motes } from './motes';
import { COLUMN_WIDTH, sceneryPull, type ScreenSize } from './layout';
import type { QualityProfile } from './quality';
import { stalks, type StalkLayer } from './stalks';

const MARGIN = 120;

/** Far to near: pale silhouettes deep in the haze, then a few giants, then the nearest ones, dark and crisp. */
export const HEROES: readonly HeroLayer[] = [
  { seed: 7, z: -135, width: 90, spacing: 75, offset: [10, 110], shade: 1.2, fog: 0.85, glow: 0.2, rim: 1.6 },
  { seed: 1, z: -75, width: 75, spacing: 95, offset: [15, 55], shade: 0.8, fog: 0.4, glow: 0.6, rim: 1 },
  { seed: 3, z: -32, width: 55, spacing: 50, capGap: 26, offset: [20, 30], shade: 0.35, fog: 0.05, glow: 1, rim: 0.3 },
];
const FOREGROUND: StalkLayer = { seed: 4, z: 8, width: 6.5, clear: 13.5, brackets: [3.6, 6.5], shade: 0.25, rim: 1.5, glow: 0.9, blur: 0.5, keepOut: 9.5 };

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
  screen: ScreenSize,
): Object3D {
  const bottom = -MARGIN;
  const top = columnHeight + MARGIN;
  const atlas = heroAtlas();
  const placed = placeHeroes(HEROES, bottom, top).map((heroes, i) => {
    const pull = sceneryPull(screen, HEROES[i]?.z ?? 0);
    return heroes.map((hero) => ({ ...hero, x: COLUMN_WIDTH / 2 + (hero.x - COLUMN_WIDTH / 2) * pull }));
  });
  const [farthest, far, near] = HEROES.map((layer, i) => heroLayer(layer, placed[i] ?? [], atlas, columnHeight, uniforms.time, uniforms.columnFill));
  const [mistFar, ...mistNear] = mistSheets(quality.mistDepths, columnHeight, uniforms);
  const layers: Object3D[] = [
    sky(columnHeight, uniforms.time, uniforms.columnFill),
    ...[farthest, mistFar, far].filter((layer) => layer !== undefined),
    ...(quality.godRays ? [godRays(columnHeight, uniforms.time, uniforms.columnFill)] : []),
    ...(near ? [near] : []),
    ...mistNear,
    motes({ count: quality.motesBack, near: -6, far: -90, seed: 5 }, uniforms, pixelRatio),
    stalks(FOREGROUND, quality.stalkAtlas, bottom, top, columnHeight, uniforms.time),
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
