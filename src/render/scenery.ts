import {
  Color,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Object3D,
} from 'three';
import { COLUMN_WIDTH } from './layout';
import type { PaintContext } from './paint/context';
import { NOISE_GLSL } from './paint/noise';
import { PAINT } from './paint/palette';

/** Camera distance for the shortest column view. Taller views sit further back and see less of each layer's sides. */
const NEAR_DISTANCE = 44;
/** Half the widest view at the column's depth, ultrawide 3440x1440, with room to spare. */
const HALF_VIEW = 44;
const HALF_HEIGHT = 24;
const CX = COLUMN_WIDTH / 2;

/** How far a layer at depth `z` must reach sideways and vertically to fill every screen. */
function reach(z: number): { halfWidth: number; halfHeight: number } {
  const grow = (NEAR_DISTANCE - z) / NEAR_DISTANCE;
  return { halfWidth: HALF_VIEW * grow, halfHeight: HALF_HEIGHT * grow };
}

/** Sky colour by tower height, shared so far layers can fade into the sky behind them. */
const SKY_GLSL = `
uniform vec3 uSky[4];
uniform float uColumnHeight;
vec3 skyAt(float y) {
  float t = clamp(y / uColumnHeight, 0.0, 1.0) * 3.0;
  vec3 a = mix(uSky[0], uSky[1], smoothstep(0.0, 1.0, t));
  vec3 b = mix(a, uSky[2], smoothstep(1.0, 2.0, t));
  return mix(b, uSky[3], smoothstep(2.0, 3.0, t));
}
`;

const WORLD_VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

function skyUniforms(context: PaintContext) {
  return {
    uSky: { value: PAINT.sky.map((hex) => new Color(hex)) },
    uColumnHeight: { value: context.columnHeight },
  };
}

const SKY_Z = -95;

function sky(context: PaintContext): Mesh {
  const { halfWidth, halfHeight } = reach(SKY_Z);
  const height = context.columnHeight + 2 * halfHeight;
  const geometry = new PlaneGeometry(2 * halfWidth, height);
  const material = new ShaderMaterial({
    defines: context.defines,
    uniforms: { ...context.uniforms, ...skyUniforms(context), uGlow: { value: new Color(PAINT.fogWarm) } },
    vertexShader: WORLD_VERTEX,
    fragmentShader: `
${NOISE_GLSL}
${SKY_GLSL}
uniform vec3 uGlow;
varying vec3 vWorld;
void main() {
  vec3 colour = skyAt(vWorld.y);
  vec2 p = vWorld.xy * vec2(0.025, 0.09) + vec2(uTime * 0.004, 0.0);
  float cloud = smoothstep(0.45, 0.8, fbm(p));
  colour = mix(colour, mix(colour, uGlow, 0.55), cloud * 0.5);
  float sun = 1.0 - smoothstep(0.0, 60.0, length(vWorld.xy - vec2(${CX + 40}.0, uColumnHeight * 0.12)));
  colour += uGlow * sun * sun * 0.35;
  colour += (grain(gl_FragCoord.xy) - 0.5) * 0.025;
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}`,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(CX, context.columnHeight / 2, SKY_Z);
  return mesh;
}

/**
 * The painted world around the tower, for now a sky graded by height with slow clouds and a low
 * warm glow. Parallax comes from the perspective camera: a layer at a greater depth moves less on
 * screen as the camera climbs.
 */
export function createScenery(context: PaintContext): Object3D {
  const scenery = new Group();
  scenery.name = 'painted-scenery';
  scenery.add(sky(context));
  return scenery;
}
