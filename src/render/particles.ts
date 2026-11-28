import { BufferGeometry, Color, Float32BufferAttribute, Points, ShaderMaterial } from 'three';
import { COLUMN_WIDTH } from './layout';
import type { PaintContext } from './paint/context';
import { PAINT } from './paint/palette';
import { seeded } from './paint/seeded';

/** The height of the slab of air the particles wrap around in, centred on the camera. */
const WRAP_HEIGHT = 60;

export interface Drift {
  /** Depths in tiles, nearest and farthest. */
  readonly depth: readonly [number, number];
  /** Half the width in tiles the particles spread over, centred on the column. */
  readonly halfWidth: number;
  readonly count: number;
  /** Point size in tiles. */
  readonly size: number;
  readonly seed: number;
}

/**
 * Pollen and petals drifting slowly upward on a breeze. Each particle's path is a function of time
 * in the vertex shader, wrapped around the camera, so the CPU never touches them after load.
 */
export function createDrift(context: PaintContext, drift: Drift): Points {
  const random = seeded(drift.seed);
  const positions: number[] = [];
  const seeds: number[] = [];
  for (let i = 0; i < drift.count; i++) {
    const z = drift.depth[0] + random() * (drift.depth[1] - drift.depth[0]);
    positions.push(COLUMN_WIDTH / 2 + (random() * 2 - 1) * drift.halfWidth, random() * WRAP_HEIGHT, z);
    seeds.push(random(), random(), random() < 0.3 ? 1 : 0, 0.5 + random());
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seeds, 4));
  const material = new ShaderMaterial({
    uniforms: {
      uTime: context.uniforms.uTime,
      uCameraY: context.uniforms.uCameraY,
      uSize: { value: drift.size },
      uScale: { value: 1 },
      uPollen: { value: new Color(PAINT.pollen) },
      uPetal: { value: new Color(PAINT.petal) },
    },
    vertexShader: `
attribute vec4 aSeed;
uniform float uTime;
uniform float uCameraY;
uniform float uSize;
uniform float uScale;
varying vec4 vSeed;
varying float vAngle;
void main() {
  vSeed = aSeed;
  float t = uTime * (0.25 + aSeed.x * 0.35);
  vec3 p = position;
  p.x += sin(t * 0.7 + aSeed.y * 6.28) * 1.4 + sin(t * 0.23 + aSeed.x * 9.0) * 2.5;
  p.y += t * 0.8 + sin(t * 0.5 + aSeed.y * 12.0) * 0.8;
  p.y = mod(p.y - uCameraY + ${WRAP_HEIGHT / 2}.0, ${WRAP_HEIGHT}.0) + uCameraY - ${WRAP_HEIGHT / 2}.0;
  vAngle = t * (aSeed.y - 0.5) * 3.0 + aSeed.x * 6.28;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * aSeed.w * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform vec3 uPollen;
uniform vec3 uPetal;
varying vec4 vSeed;
varying float vAngle;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float a;
  vec3 colour;
  if (vSeed.z > 0.5) {
    float c = cos(vAngle);
    float s = sin(vAngle);
    uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);
    a = 1.0 - smoothstep(0.6, 1.0, length(uv * vec2(1.0, 2.2)));
    colour = uPetal * (0.8 + 0.3 * uv.x);
    a *= 0.75;
  } else {
    float r = length(uv);
    a = (1.0 - smoothstep(0.0, 1.0, r)) * 0.8;
    colour = uPollen * (1.0 + (1.0 - r) * 0.2);
  }
  if (a <= 0.01) discard;
  gl_FragColor = vec4(colour * a, a);
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

/** Point sprites are sized in pixels, so the drift needs the canvas's pixels per tile at unit distance. */
export function setDriftScale(points: Points, pixelsPerUnitAtUnitDistance: number): void {
  const material = points.material as ShaderMaterial;
  const uniform = material.uniforms.uScale;
  if (uniform) uniform.value = pixelsPerUnitAtUnitDistance;
}
