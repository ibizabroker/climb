import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, TextureLoader, type Texture } from 'three';
import atlasUrl from '../art/fungi/heroes.png';
import { BANDS_GLSL } from './glsl';
import { HERO_CARDS, type PlacedHero } from './hero-placement';
import { COLUMN_WIDTH } from './layout';

/** One depth of hero mushrooms. */
export interface HeroLayer {
  readonly seed: number;
  readonly z: number;
  /** Card width in tiles, before each hero's own scale. */
  readonly width: number;
  /** Tiles climbed from one cap to the next. */
  readonly spacing: number;
  /** The most open sky, in tiles, between one cap and the next, so every screen frames one of this layer's caps. */
  readonly capGap?: number;
  /** How far the stipe stands from the column's centre, in tiles: nearest and farthest. */
  readonly offset: readonly [number, number];
  /** How much of the sky colour at its height the body takes, so nearer layers are darker. */
  readonly shade: number;
  /** How far the layer fades into the haze colour, 0 to 1. */
  readonly fog: number;
  /** How bright the gills glow, 0 to 1. */
  readonly glow: number;
  /** How much haze light the caps and stipes catch. Near heroes catch little, so they read as dark shapes. */
  readonly rim: number;
}

const VERTEX = `
varying vec2 vUv;
varying vec2 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform sampler2D atlas;
uniform float span;
uniform float time;
uniform float shade;
uniform float fog;
uniform float glowAmount;
uniform float rim;
uniform float depth;
varying vec2 vUv;
varying vec2 vWorld;
${BANDS_GLSL}
void main() {
  vec4 card = texture2D(atlas, vUv);
  float h = clamp(vWorld.y / span, 0.0, 1.0);
  vec3 sky = skyAt(h);
  vec3 haze = hazeAt(h);
  float breathe = 0.85 + 0.15 * sin(time * 0.5 + vWorld.x * 0.05);
  vec3 color = sky * shade + haze * card.r * card.r * rim;
  // Nothing in the scenery is as dark as the terrain fill, so the column checks can tell them apart.
  color = mix(max(color, sky * 0.3 + 0.035), haze * 0.8, fog);
  // Gill light saturates toward the band's glow rather than white. It cuts through the haze further than the
  // bodies do, so even far giants keep a faint glow, and it falls on the haze below the cap as well as the cap.
  vec3 light = glowAt(h) * (1.0 - exp(-10.0 * card.g * card.g)) * 1.1 * glowAmount * breathe * (1.0 - fog * 0.6);
  // Seen through the column, the gills dim, so Umbo's spots stay the brightest colour near Umbo.
  float across = (vWorld.x - cameraPosition.x) * cameraPosition.z / (cameraPosition.z - depth);
  light *= 1.0 - 0.6 * (1.0 - smoothstep(${(COLUMN_WIDTH / 2 - 1).toFixed(1)}, ${(COLUMN_WIDTH / 2).toFixed(1)}, abs(across)));
  // The stipe's foot dissolves into the mist below.
  float foot = smoothstep(0.0, 0.3, vUv.y);
  gl_FragColor = vec4((color * card.b + light) * foot, card.b * foot);
}`;

/** The hero atlas, loaded once for every layer. */
export function heroAtlas(): Texture {
  return new TextureLoader().load(atlasUrl);
}

/**
 * One depth of giant mushrooms, each a card from the atlas (`scripts/art/hero-fungi.py`: red is haze light, green
 * glow light, blue coverage), placed by `placeHeroes`.
 */
export function heroLayer(layer: HeroLayer, heroes: readonly PlacedHero[], atlas: Texture, span: number, time: { value: number }): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const { x, y, width, height, card, flip } of heroes) {
    const u0 = (card + (flip ? 1 : 0)) / HERO_CARDS.length;
    const u1 = (card + (flip ? 0 : 1)) / HERO_CARDS.length;
    const corners = [
      [x - width / 2, y, u0, 0],
      [x + width / 2, y, u1, 0],
      [x + width / 2, y + height, u1, 1],
      [x - width / 2, y + height, u0, 1],
    ] as const;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [px, py, u, v] = corners[k] ?? corners[0];
      positions.push(px, py, layer.z);
      uvs.push(u, v);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      atlas: { value: atlas },
      span: { value: span },
      time,
      shade: { value: layer.shade },
      fog: { value: layer.fog },
      glowAmount: { value: layer.glow },
      rim: { value: layer.rim },
      depth: { value: layer.z },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
