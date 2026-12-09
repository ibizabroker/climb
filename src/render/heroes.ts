import { BufferGeometry, DoubleSide, Float32BufferAttribute, LinearMipmapLinearFilter, Mesh, ShaderMaterial, type Texture } from 'three';
import atlasUrl from '../art/fungi/heroes.webp';
import { AURORA_GLSL, BANDS_GLSL, bandUniforms, NOISE, type BandUniforms } from './glsl';
import { textureAt } from './texture';
import { HERO_CARDS, HERO_GRID, type PlacedHero } from './hero-placement';
import { COLUMN_WIDTH } from './layout';
import { windowQuads } from './window';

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

/**
 * How much each species' light cone is scaled, so every cone reads about as bright as the others. The baked cones
 * differ by species; `node scripts/art/cone-balance.mjs` measures them and prints these gains, capped here at 2 so
 * the faintest cones are lifted without their streaks burning out.
 */
const CONE_GAIN: Readonly<Record<string, number>> = { parasol: 1.68, bolete: 0.43, cluster: 1.01, funnel: 1.22, bracket: 0.98, buttons: 1.01, aged: 1.22, inkcap: 1.35, bonnets: 1.35, leaner: 1.22 };

const VERTEX = `
attribute float phase;
attribute vec2 atlasUv;
attribute float coneGain;
attribute float centre;
varying vec2 vUv;
varying vec2 vAtlas;
varying vec2 vWorld;
varying float vPhase;
varying float vConeGain;
varying float vCentre;
void main() {
  vUv = uv;
  vCentre = centre;
  vAtlas = atlasUv;
  vPhase = phase;
  vConeGain = coneGain;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
uniform sampler2D atlas;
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
varying float vConeGain;
varying float vCentre;
${NOISE}
${BANDS_GLSL}
${AURORA_GLSL}
void main() {
  vec4 card = textureLod(atlas, vAtlas, 0.0);
  // The lit gill plates end in a hard, toothed edge that a phone's column draws large and bright, so there the gill
  // light comes from a coarser level, two to three texels wide, and the teeth soften into a glow.
  float gills = textureLod(atlas, vAtlas, 1.5 * columnFill).g;
  // Glow light is stored square-rooted, so the cones' faint tails keep enough levels for a phone's lift below.
  gills *= gills;
  // Gills and cone are one light: the gills glow on the body, the cone is their light scattered in the haze below.
  // Wide cones still carry light at the card's sides, where the quad would cut them off in a straight vertical line,
  // so their light fades out over the card's outer sixth.
  float side = smoothstep(0.0, 0.16, min(vUv.x, 1.0 - vUv.x));
  float lit = gills * card.b + card.g * card.g * (1.0 - card.b) * side;
  // The cone's light hangs in the air in front of the body's edge too, so a stipe's straight side doesn't rule the
  // cone's: light blurred over a tile or two, where that blur still holds open air.
  vec4 blur = textureLod(atlas, vAtlas, 5.0);
  float hung = blur.g * blur.g * smoothstep(0.0, 0.6, 1.0 - blur.b) * card.b * side;
  // Open sky in the card, with no body and no light, would change no 8-bit level of what is behind it.
  if (card.b < ${(1 / 1024).toFixed(6)} && lit + hung <= 0.004) discard;
  float h = seenHeight(vWorld.y, depth);
  vec3 sky = skyAt(h);
  vec3 haze = hazeAt(h);
  float t = time + vPhase * 37.0;
  // A portrait phone shows the near giants only through the column, where a dark body would sit under the ledges and
  // take their contrast. There they stand in the haze like the far giants.
  float veil = mix(fog, max(fog, 0.75), columnFill);
  vec3 color = sky * mix(shade, max(shade, 0.8), columnFill) + haze * card.r * card.r * rim;
  // Nothing in the scenery is as dark as the terrain fill, so the column checks can tell them apart.
  color = mix(max(color, sky * 0.3 + 0.035), haze * 0.8, veil);
  // The aurora lights the haze between the eye and the far giants, so they don't cut dark holes in it. On a phone,
  // where giants hide most of the sky, they carry it, the near ones too. On a wide screen the near giants stand in
  // front of that haze.
  if (veil > 0.1) color = aurora(color, vWorld, depth, h, veil * mix(0.7, 2.0, columnFill), columnFill);
  // Below the rim the cone's treatment hands over to the gills' across a few texels (the coverage at a coarse mip
  // level), so no hard edge shows where the body ends.
  float g = 0.0;
  if (lit + hung > 0.004) {
    float body = textureLod(atlas, vAtlas, 3.5).b;
    // The light curve below is quadratic for faint light, so at a phone's in-column dimming the cones all but vanished.
    // There faint cones are lifted ahead of the curve and bright ones stay, so none burns out. The lift fades in at
    // the cone's outer edge, so the edge doesn't step from dark to lit.
    lit = mix(lit, max(lit, sqrt(lit * 0.5) * smoothstep(0.004, 0.012, lit)), columnFill * (1.0 - body));
    // The gills flicker like bioluminescence: slow swells that ripple across the gills, each giant on its own beat,
    // and a glint now and then runs along them.
    float flicker = 0.84 + 0.1 * sin(t * 0.9 + vUv.x * 4.3) + 0.06 * sin(t * 2.3 + vUv.x * 1.6);
    flicker += 0.5 * pow(vnoise(vec2(vUv.x * 6.6 - t * 1.3, vUv.y * 9.0 + t * 0.2)), 4.0);
    // The cone breathes. Long streaks and finer dust fall through it, swaying more at its foot than at the cap, and
    // just under the gills the light shimmers like heat over water.
    vec2 dustUv = vWorld * 32.0 / -depth;
    float sway = (sin(t * 0.23) * 1.6 + sin(t * 0.57) * 0.7) * (1.0 - vUv.y);
    // Streaks fan out from under the cap, so a cone widens downward instead of falling in straight vertical bars.
    float fan = 1.0 + 1.8 * (1.0 - vUv.y);
    // Each streak wavers as it falls and breaks off within a few tiles, so none runs straight down the cone like a ruled
    // line.
    float waver = (vnoise(vec2(dustUv.y * 0.12 + vPhase * 5.0, time * 0.05)) - 0.5) * 2.2 * (0.3 + (1.0 - vUv.y));
    float across = ((vWorld.x - vCentre) * 32.0 / -depth / fan + sway + waver) * 0.45 + vPhase * 9.0;
    float streak = vnoise(vec2(across, dustUv.y * 0.11 + time * 0.12)) * 0.6 + vnoise(vec2(across * 2.7 + 3.0, dustUv.y * 0.2 + time * 0.55)) * 0.4;
    // Faint light at a cone's edge is an even haze, so the bars of the streaks don't cut its sides into straight lines.
    streak = mix(0.5, smoothstep(0.2, 0.9, streak), smoothstep(0.0, 0.1, lit));
    // On a phone the cones fill the column behind the ledges and the scenery draws at half resolution, so the streaks
    // calm down there and the dust, a grain of a few pixels at that size, is left out.
    streak = mix(streak, 0.5, 0.6 * columnFill);
    vec2 drift = dustUv * 0.9 + vec2(sin(dustUv.y * 0.4 + t * 0.7) * 0.3, time * 0.6);
    float mote = step(0.93, hash12(floor(drift) + vPhase)) * (1.0 - smoothstep(0.04, 0.2, length(fract(drift) - 0.5)));
    mote *= (0.5 + 0.5 * sin(time * 1.7 + hash12(floor(drift) + 7.0) * 30.0)) * smoothstep(0.03, 0.15, lit) * (1.0 - columnFill);
    float shimmer = 1.0 + 0.7 * body * (1.0 - card.b) * sin(vUv.x * 12.9 + t * 2.6 + 4.0 * vnoise(vec2(vUv.x * 1.7, t * 0.5)));
    float cone = (0.75 + 0.25 * sin(t * 0.41)) * (0.4 + 1.2 * streak) * 1.6 * vConeGain * shimmer;
    g = lit * mix(cone, flicker, max(card.b, smoothstep(0.35, 0.9, body))) + hung * 0.9 * cone + mote * 1.5 * (1.0 - body);
  }
  // Gill light saturates toward the band's glow rather than white. It cuts through the haze further than the
  // bodies do, so even far giants keep a faint glow, and it falls on the haze below the cap as well as the cap.
  vec3 light = glowAt(h) * (1.0 - exp(-10.0 * g * g)) * 1.1 * glowAmount * (1.0 - fog * 0.6);
  // Seen through the column, the gills and cones all but go out, so Umbo's spots stay the brightest colour near Umbo.
  // A phone shows nothing but the column, so there they only dim.
  float aside = (vWorld.x - cameraPosition.x) * cameraPosition.z / (cameraPosition.z - depth);
  light *= 1.0 - mix(0.85, 0.35, columnFill) * (1.0 - smoothstep(${(COLUMN_WIDTH / 2 - 1).toFixed(1)}, ${(COLUMN_WIDTH / 2).toFixed(1)}, abs(aside)));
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
  const atlas = textureAt(atlasUrl);
  atlas.minFilter = LinearMipmapLinearFilter;
  return atlas;
}

/**
 * One depth of giant mushrooms, each a card from the atlas (`scripts/art/hero-fungi.py`: red is haze light, green
 * glow light, blue coverage), placed by `placeHeroes`.
 */
export function heroLayer(layer: HeroLayer, heroes: readonly PlacedHero[], atlas: Texture, bands: BandUniforms, time: { value: number }, columnFill: { value: number }): Mesh {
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
  const coneGains = heroes.flatMap(({ card }) => Array<number>(6).fill(CONE_GAIN[HERO_CARDS[card]?.name ?? ''] ?? 1));
  geometry.setAttribute('coneGain', new Float32BufferAttribute(coneGains, 1));
  geometry.setAttribute('centre', new Float32BufferAttribute(heroes.flatMap(({ x }) => Array<number>(6).fill(x)), 1));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      atlas: { value: atlas },
      ...bandUniforms(bands),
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
  windowQuads(mesh, layer.z, heroes.map(({ y, height }) => [y, y + height]));
  return mesh;
}
