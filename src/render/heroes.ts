import { BufferGeometry, DoubleSide, Float32BufferAttribute, LinearMipmapLinearFilter, Mesh, ShaderMaterial, TextureLoader, type Texture } from 'three';
import atlasUrl from '../art/fungi/heroes.webp';
import { BANDS_GLSL, NOISE } from './glsl';
import { HERO_GRID, type PlacedHero } from './hero-placement';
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
attribute float phase;
attribute vec2 atlasUv;
varying vec2 vUv;
varying vec2 vAtlas;
varying vec2 vWorld;
varying float vPhase;
void main() {
  vUv = uv;
  vAtlas = atlasUv;
  vPhase = phase;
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
uniform float columnFill;
varying vec2 vUv;
varying vec2 vAtlas;
varying vec2 vWorld;
varying float vPhase;
${NOISE}
${BANDS_GLSL}
void main() {
  vec4 card = textureLod(atlas, vAtlas, 0.0);
  // The lit gill plates end in a hard, toothed edge that a phone's column draws large and bright, so there the gill
  // light comes from a coarser level, two to three texels wide, and the teeth soften into a glow.
  float gills = textureLod(atlas, vAtlas, 1.5 * columnFill).g;
  float h = clamp(vWorld.y / span, 0.0, 1.0);
  vec3 sky = skyAt(h);
  vec3 haze = hazeAt(h);
  float t = time + vPhase * 37.0;
  vec3 color = sky * shade + haze * card.r * card.r * rim;
  // Nothing in the scenery is as dark as the terrain fill, so the column checks can tell them apart.
  color = mix(max(color, sky * 0.3 + 0.035), haze * 0.8, fog);
  // The gills flicker like bioluminescence: slow swells that ripple across the gills, each giant on its own beat.
  float flicker = 0.84 + 0.1 * sin(t * 0.9 + vUv.x * 4.3) + 0.06 * sin(t * 2.3 + vUv.x * 1.6);
  // The cone below the cap breathes, and dust streaks drift down it, swaying more at its foot than at the cap.
  // Most of each card holds no cone, so only the lit part pays for the noise.
  float cone = card.g * (1.0 - card.b);
  if (cone > 0.004) {
    // The light curve below is quadratic for faint light, so at a phone's in-column dimming the cones all but vanished.
    // There faint cones are lifted ahead of the curve and bright ones stay, so none burns out, and they keep the gills'
    // dimming, so no seam shows at the cap's rim.
    cone = mix(cone, max(cone, sqrt(cone * 0.5)), columnFill);
    vec2 dustUv = vWorld * 32.0 / -depth;
    float sway = (sin(t * 0.23) * 1.6 + sin(t * 0.57) * 0.7) * (1.0 - vUv.y);
    float streak = vnoise(vec2((dustUv.x + sway) * 0.45 + vPhase * 9.0, dustUv.y * 0.05 + time * 0.09));
    vec2 drift = dustUv * 0.9 + vec2(0.0, time * 0.35);
    float mote = step(0.94, hash12(floor(drift) + vPhase)) * (1.0 - smoothstep(0.05, 0.22, length(fract(drift) - 0.5)));
    mote *= (0.5 + 0.5 * sin(time * 1.7 + hash12(floor(drift) + 7.0) * 30.0)) * smoothstep(0.03, 0.15, cone);
    cone *= (0.75 + 0.25 * sin(t * 0.41)) * (0.45 + 1.1 * streak) * 1.6 + mote * 1.5;
  }
  float g = gills * card.b * flicker + cone;
  // Gill light saturates toward the band's glow rather than white. It cuts through the haze further than the
  // bodies do, so even far giants keep a faint glow, and it falls on the haze below the cap as well as the cap.
  vec3 light = glowAt(h) * (1.0 - exp(-10.0 * g * g)) * 1.1 * glowAmount * (1.0 - fog * 0.6);
  // Seen through the column, the gills and cones all but go out, so Umbo's spots stay the brightest colour near Umbo.
  // A phone shows nothing but the column, so there they only dim.
  float across = (vWorld.x - cameraPosition.x) * cameraPosition.z / (cameraPosition.z - depth);
  light *= 1.0 - mix(0.85, 0.35, columnFill) * (1.0 - smoothstep(${(COLUMN_WIDTH / 2 - 1).toFixed(1)}, ${(COLUMN_WIDTH / 2).toFixed(1)}, abs(across)));
  // The stipe's foot dissolves into the mist below.
  float foot = smoothstep(0.0, 0.3, vUv.y);
  gl_FragColor = vec4((color * card.b + light) * foot, card.b * foot);
}`;

/**
 * The hero atlas, loaded once for every layer. Cards read only its full-resolution level, since even the farthest
 * draws at 0.7 or more of its texels on a 720-pixel-tall screen. The mipmaps serve the softened gill light on phones,
 * at levels fine enough that no cell blends in its neighbours' edges.
 */
export function heroAtlas(): Texture {
  const atlas = new TextureLoader().load(atlasUrl);
  atlas.minFilter = LinearMipmapLinearFilter;
  return atlas;
}

/**
 * One depth of giant mushrooms, each a card from the atlas (`scripts/art/hero-fungi.py`: red is haze light, green
 * glow light, blue coverage), placed by `placeHeroes`.
 */
export function heroLayer(layer: HeroLayer, heroes: readonly PlacedHero[], atlas: Texture, span: number, time: { value: number }, columnFill: { value: number }): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const atlasUvs: number[] = [];
  const { columns, rows } = HERO_GRID;
  for (const { x, y, width, height, card, flip } of heroes) {
    // uv runs 0 to 1 over the card; atlasUv picks its cell, the atlas's top row at the top of the texture.
    const column = card % columns;
    const row = Math.floor(card / columns);
    const u0 = (column + (flip ? 1 : 0)) / columns;
    const u1 = (column + (flip ? 0 : 1)) / columns;
    const v0 = 1 - (row + 1) / rows;
    const v1 = 1 - row / rows;
    const corners = [
      [x - width / 2, y, 0, 0, u0, v0],
      [x + width / 2, y, 1, 0, u1, v0],
      [x + width / 2, y + height, 1, 1, u1, v1],
      [x - width / 2, y + height, 0, 1, u0, v1],
    ] as const;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [px, py, u, v, au, av] = corners[k] ?? corners[0];
      positions.push(px, py, layer.z);
      uvs.push(u, v);
      atlasUvs.push(au, av);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('atlasUv', new Float32BufferAttribute(atlasUvs, 2));
  // Six vertices per hero, each hero its own phase, so their lights never pulse in step.
  const phases = Array.from({ length: positions.length / 3 }, (_, vertex) => (Math.floor(vertex / 6) * 0.618) % 1);
  geometry.setAttribute('phase', new Float32BufferAttribute(phases, 1));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      atlas: { value: atlas },
      span: { value: span },
      time,
      columnFill,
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
