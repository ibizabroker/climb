import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, RepeatWrapping, ShaderMaterial, TextureLoader, type Texture } from 'three';
import stipeUrl from '../art/fungi/stalk-stipe.png';
import { seeded } from './fungi';
import { BANDS_GLSL } from './glsl';
import { COLUMN_WIDTH } from './layout';

/**
 * Rendered by `scripts/art/stalk-fungi.py` and packed like the hero atlas: red is haze light, green glow light,
 * blue coverage. The stipe is one period of a stalk, four times as tall as wide, and repeats up the tower.
 */
const STIPE_ASPECT = 4;

/** The giant stalks either side of the column, too near to see whole. */
export interface StalkLayer {
  readonly seed: number;
  readonly z: number;
  /** The stalk's mean thickness, in tiles. */
  readonly width: number;
  /** How far each stalk's inner edge stands from the column's centre. */
  readonly clear: number;
  /** How much of the sky colour at its height the body takes. */
  readonly shade: number;
  /** How much haze light the edges catch. */
  readonly rim: number;
  /** How bright the specks glow, 0 to 1. */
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
uniform float span;
uniform float time;
uniform float shade;
uniform float rim;
uniform float glowAmount;
uniform float blur;
uniform float keepOut;
varying vec2 vUv;
varying vec2 vWorld;
${BANDS_GLSL}
void main() {
  if (abs(vWorld.x - ${(COLUMN_WIDTH / 2).toFixed(1)}) < keepOut) discard;
  vec4 card = texture2D(atlas, vUv, blur);
  float h = clamp(vWorld.y / span, 0.0, 1.0);
  vec3 sky = skyAt(h);
  vec3 color = sky * shade + hazeAt(h) * card.r * card.r * rim;
  // Nothing in the scenery is as dark as the terrain fill, so the column checks can tell them apart.
  color = max(color, sky * 0.3 + 0.035);
  float breathe = 0.85 + 0.15 * sin(time * 0.7 + vWorld.y * 0.13);
  vec3 light = glowAt(h) * (1.0 - exp(-10.0 * card.g * card.g)) * glowAmount * breathe;
  gl_FragColor = vec4(color * card.b + light, card.b);
}`;

function layerMesh(atlas: Texture, positions: number[], uvs: number[], layer: StalkLayer, span: number, time: { value: number }): Mesh {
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
  return mesh;
}

/** Push a quad with corners in tiles and their texture coordinates, counter-clockwise from bottom left. */
function quad(positions: number[], uvs: number[], z: number, corners: readonly (readonly [number, number, number, number])[]): void {
  for (const k of [0, 1, 2, 0, 2, 3]) {
    const [x, y, u, v] = corners[k] ?? [0, 0, 0, 0];
    positions.push(x, y, z);
    uvs.push(u, v);
  }
}

/**
 * The two near stalks: each a strip of the repeating stipe following a slow curve that now and then leans out of
 * the frame, the two sides out of step, so the column is rarely framed on both sides.
 */
export function stalks(layer: StalkLayer, bottom: number, top: number, span: number, time: { value: number }): Group {
  const random = seeded(layer.seed);
  const stipe = new TextureLoader().load(stipeUrl);
  stipe.wrapT = RepeatWrapping;
  const strip = { positions: [] as number[], uvs: [] as number[] };
  const period = layer.width * STIPE_ASPECT;
  for (const side of [-1, 1]) {
    const x = COLUMN_WIDTH / 2 + side * layer.clear;
    const phase = random() * period;
    const away = (y: number) => Math.max(0, Math.sin(y * 0.04 + (side > 0 ? 0 : Math.PI))) ** 2 * 16;
    const edge = (y: number) => x + side * (Math.sin(y * 0.031) * 2 + Math.sin(y * 0.13 + x) * 0.3 + away(y));
    const thick = (y: number) => layer.width * (1 + 0.3 * Math.sin(y * 0.023 + 1));
    const across = (y: number): [number, number] => {
      const inner = edge(y);
      const outer = inner + side * thick(y);
      return [Math.min(inner, outer), Math.max(inner, outer)];
    };
    for (let y = bottom; y < top; y += 1) {
      const [a0, a1] = across(y);
      const [b0, b1] = across(y + 1);
      const v0 = (y + phase) / period;
      const v1 = (y + 1 + phase) / period;
      quad(strip.positions, strip.uvs, layer.z, [[a0, y, 0, v0], [a1, y, 1, v0], [b1, y + 1, 1, v1], [b0, y + 1, 0, v1]]);
    }
  }
  const group = new Group();
  group.add(layerMesh(stipe, strip.positions, strip.uvs, layer, span, time));
  return group;
}
