import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, TextureLoader, type Texture } from 'three';
import atlasUrl from '../art/fungi/heroes.png';
import { seeded } from './fungi';
import { BANDS_GLSL } from './glsl';
import { COLUMN_WIDTH } from './layout';

/**
 * Cards in the atlas, rendered by `scripts/art/hero-fungi.py`: red is haze light, green glow light, blue coverage.
 * Each cell is 2 wide by 3 tall, the foot on its bottom edge.
 */
const CARDS = 3;
const CARD_ASPECT = 1.5;

/** One depth of hero mushrooms. */
export interface HeroLayer {
  readonly seed: number;
  readonly z: number;
  /** Card width in tiles, before each hero's own scale. */
  readonly width: number;
  /** Tiles climbed between heroes. */
  readonly spacing: number;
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

/** Giant mushrooms, few and far between: each a card from the atlas, alternating sides of the column as the tower climbs. */
export function heroLayer(layer: HeroLayer, atlas: Texture, bottom: number, top: number, span: number, time: { value: number }): Mesh {
  const random = seeded(layer.seed);
  const positions: number[] = [];
  const uvs: number[] = [];
  let side = random() < 0.5 ? -1 : 1;
  for (let y = bottom + random() * layer.spacing; y < top; y += layer.spacing * (0.7 + random() * 0.6)) {
    const width = layer.width * (0.75 + random() * 0.5);
    // Each giant stretched a little taller or squatter than its card, so three cards read as many mushrooms.
    const height = width * CARD_ASPECT * (0.8 + random() * 0.4);
    const [near, far] = layer.offset;
    const x = COLUMN_WIDTH / 2 + side * (near + random() * (far - near));
    const cell = Math.floor(random() * CARDS);
    const flip = random() < 0.5;
    const u0 = (cell + (flip ? 1 : 0)) / CARDS;
    const u1 = (cell + (flip ? 0 : 1)) / CARDS;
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
    side = random() < 0.75 ? -side : side;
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
