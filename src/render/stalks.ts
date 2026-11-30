import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, RepeatWrapping, ShaderMaterial, TextureLoader, type Texture } from 'three';
import cardsHalfUrl from '../art/fungi/stalk-cards-half.webp';
import cardsUrl from '../art/fungi/stalk-cards.webp';
import stipeHalfUrl from '../art/fungi/stalk-stipe-half.webp';
import stipeUrl from '../art/fungi/stalk-stipe.webp';
import atlasLayout from '../art/fungi/stalks.json';
import { seeded } from './fungi';
import { BANDS_GLSL, bandUniforms, type BandUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';
import type { QualityProfile } from './quality';
import { windowQuads } from './window';

/**
 * Rendered by `scripts/art/stalk-fungi.py` and packed like the hero atlas: red is haze light, green glow light,
 * blue coverage. The stipe atlas holds variants side by side, each one period of a stalk, four times as tall as
 * wide, repeating up the tower. The cards are growths in a grid, each growing rightward from its cell's left edge at
 * mid height; `stalks.json` gives the grid and each card's size relative to a bracket cluster.
 */
const STIPE_ASPECT = 4;
const { stipeVariants, cardColumns, cardRoot, cards: CARDS } = atlasLayout;
const CARD_ROWS = Math.ceil(CARDS.length / cardColumns);
/** The half-size atlases are each texel's 2x2 mean, written by `scripts/art/stalk-half.mjs`. */
const ATLASES = {
  full: { stipe: stipeUrl, cards: cardsUrl },
  half: { stipe: stipeHalfUrl, cards: cardsHalfUrl },
} as const;

/** The giant stalks either side of the column, too near to see whole. */
export interface StalkLayer {
  readonly seed: number;
  readonly z: number;
  /** The stalk's mean thickness, in tiles. */
  readonly width: number;
  /** How far each stalk's inner edge stands from the column's centre. */
  readonly clear: number;
  /** A bracket cluster card's width in tiles, smallest and largest; other growths scale from it. */
  readonly brackets: readonly [number, number];
  /** How much of the sky colour at its height the body takes. */
  readonly shade: number;
  /** How much haze light the edges catch. */
  readonly rim: number;
  /** How bright the pores and beads glow, 0 to 1. */
  readonly glow: number;
  /** How soft the layer is, as a mip bias, as if a little out of focus. */
  readonly blur: number;
  /** Nothing of this layer draws within this many tiles of the column's centre, where it would project inside the column. */
  readonly keepOut: number;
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
uniform float time;
uniform float shade;
uniform float rim;
uniform float glowAmount;
uniform float blur;
uniform float keepOut;
varying vec2 vUv;
varying vec2 vWorld;
${BANDS_GLSL}
float hash(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}
void main() {
  if (abs(vWorld.x - ${(COLUMN_WIDTH / 2).toFixed(1)}) < keepOut) discard;
#ifdef STIPE
  // Each period of the stipe starts at a random height in the texture, and fades into its neighbours over a few
  // tiles either side of the seam, so the bark no longer repeats. The offsets break the derivatives: take them from vUv.
  float turn = floor(vUv.y);
  float side = step(0.5, vUv.x) * 31.0;
  float into = fract(vUv.y);
  float toward = into < 0.5 ? -1.0 : 1.0;
  float fade = 0.5 * smoothstep(0.5 - SEAM, 0.5, abs(into - 0.5));
  vec2 dx = dFdx(vUv) * exp2(blur);
  vec2 dy = dFdy(vUv) * exp2(blur);
  vec4 card = textureGrad(atlas, vec2(vUv.x, into + hash(turn + side)), dx, dy);
  if (fade > 0.0) card = mix(card, textureGrad(atlas, vec2(vUv.x, into + hash(turn + toward + side)), dx, dy), fade);
#else
  vec4 card = texture2D(atlas, vUv, blur);
#endif
  float h = vWorld.y;
  vec3 sky = skyAt(h);
  vec3 color = sky * shade + hazeAt(h) * card.r * card.r * rim;
  // Nothing in the scenery is as dark as the terrain fill, so the column checks can tell them apart.
  color = max(color, sky * 0.3 + 0.035);
  float breathe = 0.85 + 0.15 * sin(time * 0.7 + vWorld.y * 0.13);
  // Patches of the stalk glow brighter than others, out of step with the stipe's repeat, so repeats don't match.
  float patchy = 0.75 + 0.25 * sin(vWorld.y * 0.071 + vWorld.x * 0.4) * sin(vWorld.y * 0.029 + 1.3);
  // Faint glow is the hyphae on the bark: light runs up them in slow pulses.
  float pulse = 0.6 + 0.8 * pow(0.5 + 0.5 * sin(time * 0.9 - vWorld.y * 0.3), 6.0);
  float glow = mix(pulse, 1.0, smoothstep(0.2, 0.45, card.g)) * patchy * breathe;
  // The glow pass holds only what glows, so its faint threads ride a curve that keeps them, not one that crushes them.
  vec3 light = glowAt(h) * (1.0 - exp(-3.0 * card.g)) * glowAmount * glow;
  gl_FragColor = vec4(color * card.b + light, card.b);
}`;

function layerMesh(atlas: Texture, quads: readonly Quad[], layer: StalkLayer, bands: BandUniforms, time: { value: number }, defines: Record<string, string> = {}): Mesh {
  const positions = quads.flatMap((q) => q.positions);
  const uvs = quads.flatMap((q) => q.uvs);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines,
    uniforms: {
      atlas: { value: atlas },
      ...bandUniforms(bands),
      time,
      shade: { value: layer.shade },
      rim: { value: layer.rim },
      glowAmount: { value: layer.glow },
      blur: { value: layer.blur },
      keepOut: { value: layer.keepOut },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  windowQuads(mesh, layer.z, quads.map(({ bottom, top }) => [bottom, top]));
  return mesh;
}

interface Quad {
  readonly positions: number[];
  readonly uvs: number[];
  readonly bottom: number;
  readonly top: number;
  readonly centre: number;
}

/** A quad with corners in tiles and their texture coordinates, counter-clockwise from bottom left. */
function quad(z: number, corners: readonly (readonly [number, number, number, number])[]): Quad {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const k of [0, 1, 2, 0, 2, 3]) {
    const [x, y, u, v] = corners[k] ?? [0, 0, 0, 0];
    positions.push(x, y, z);
    uvs.push(u, v);
  }
  const ys = corners.map((corner) => corner[1]);
  const [bottom, top] = [Math.min(...ys), Math.max(...ys)];
  return { positions, uvs, bottom, top, centre: (bottom + top) / 2 };
}

/** The two sides' quads in one run ordered by height, so a window of heights is a contiguous range; each side keeps its own order. */
const byHeight = (sides: readonly (readonly Quad[])[]): Quad[] => sides.flat().sort((a, b) => a.centre - b.centre);

/**
 * The two near stalks: each a strip of the repeating stipe following a slow curve that now and then leans out of
 * the frame, the two sides out of step, so the column is rarely framed on both sides. Bracket clusters grow from
 * the inner edge toward the column.
 */
export function stalks(layer: StalkLayer, size: QualityProfile['stalkAtlas'], bottom: number, top: number, bands: BandUniforms, time: { value: number }): Group {
  const random = seeded(layer.seed);
  const stipe = new TextureLoader().load(ATLASES[size].stipe);
  stipe.wrapT = RepeatWrapping;
  const cards = new TextureLoader().load(ATLASES[size].cards);
  const strips: Quad[][] = [];
  const ornaments: Quad[][] = [];
  const period = layer.width * STIPE_ASPECT;
  for (const [variant, side] of [-1, 1].entries()) {
    const x = COLUMN_WIDTH / 2 + side * layer.clear;
    const s0 = (variant % stipeVariants) / stipeVariants;
    const s1 = s0 + 1 / stipeVariants;
    const phase = random() * period;
    const away = (y: number) => Math.max(0, Math.sin(y * 0.04 + (side > 0 ? 0 : Math.PI))) ** 2 * 16;
    const edge = (y: number) => x + side * (Math.sin(y * 0.031) * 2 + Math.sin(y * 0.13 + x) * 0.3 + away(y));
    const thick = (y: number) => layer.width * (1 + 0.3 * Math.sin(y * 0.023 + 1));
    const across = (y: number): [number, number] => {
      const inner = edge(y);
      const outer = inner + side * thick(y);
      return [Math.min(inner, outer), Math.max(inner, outer)];
    };
    const strip: Quad[] = [];
    const cluster: Quad[] = [];
    for (let y = bottom; y < top; y += 1) {
      const [a0, a1] = across(y);
      const [b0, b1] = across(y + 1);
      const v0 = (y + phase) / period;
      const v1 = (y + 1 + phase) / period;
      strip.push(quad(layer.z, [[a0, y, s0, v0], [a1, y, s1, v0], [b1, y + 1, s1, v1], [b0, y + 1, s0, v1]]));
    }
    for (let y = bottom + random() * 8; y < top; y += 7 + random() * 14) {
      const [small, large] = layer.brackets;
      const cell = Math.floor(random() * CARDS.length);
      const size = (small + random() * (large - small)) * (CARDS[cell]?.scale ?? 1);
      const u0 = (cell % cardColumns) / cardColumns;
      const v0 = Math.floor(cell / cardColumns) / CARD_ROWS;
      const [u1, v1] = [u0 + 1 / cardColumns, v0 + 1 / CARD_ROWS];
      // Rooted inside the stalk's silhouette over the cluster's whole height, so its feathered root never shows
      // where the stalk leans; a lean too hard for the stalk to hide the root gets no cluster.
      const span = Array.from({ length: Math.ceil(size) + 1 }, (_, k) => y - size / 2 + (k * size) / Math.ceil(size));
      const root = side * Math.max(...span.map((at) => side * edge(at))) + side * thick(y) * 0.3;
      if (span.some((at) => side * (edge(at) + side * thick(at) - root) < 0)) continue;
      const x0 = root + side * size * cardRoot;
      const x1 = x0 - side * size;
      cluster.push(quad(layer.z, [[x0, y - size / 2, u0, v0], [x1, y - size / 2, u1, v0], [x1, y + size / 2, u1, v1], [x0, y + size / 2, u0, v1]]));
    }
    strips.push(strip);
    ornaments.push(cluster);
  }
  const group = new Group();
  const stipeMesh = layerMesh(stipe, byHeight(strips), layer, bands, time, { STIPE: '', SEAM: '0.12' });
  const cardMesh = layerMesh(cards, byHeight(ornaments), layer, bands, time);
  stipeMesh.name = 'stipe';
  cardMesh.name = 'cards';
  group.add(stipeMesh, cardMesh);
  return group;
}
