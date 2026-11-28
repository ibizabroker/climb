import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  type Scene,
} from 'three';
import type { Rect } from '../sim/types';
import { COLUMN_WIDTH } from './layout';
import type { PaintContext } from './paint/context';
import { NOISE_GLSL } from './paint/noise';
import { PAINT } from './paint/palette';

/** Empty tiles around the grid, so edges at the column's sides and floor have neighbours to blend with. */
const PAD = 2;
const BLUR = 2;

/**
 * One texel per tile: red is 1 where a solid fills the tile, green is the same blurred over a few
 * tiles, so the shader knows how deep inside the rock a point is. Tiles past the column's sides copy
 * the nearest column tile, so the walls have no painted outer edge.
 */
function solidGrid(solids: readonly Rect[], columnHeight: number): DataTexture {
  const width = COLUMN_WIDTH + 2 * PAD;
  const height = Math.ceil(columnHeight) + 2 * PAD;
  const filled = new Float32Array(width * height);
  for (const { left, bottom, right, top } of solids) {
    for (let y = Math.max(0, bottom); y < top; y++) {
      for (let x = Math.max(0, left); x < right; x++) filled[(y + PAD) * width + x + PAD] = 1;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < PAD; x++) {
      filled[y * width + x] = filled[y * width + PAD] ?? 0;
      filled[y * width + width - 1 - x] = filled[y * width + width - 1 - PAD] ?? 0;
    }
  }
  const at = (x: number, y: number) =>
    filled[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ?? 0;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = -BLUR; dy <= BLUR; dy++) for (let dx = -BLUR; dx <= BLUR; dx++) sum += at(x + dx, y + dy);
      const i = (y * width + x) * 4;
      data[i] = at(x, y) * 255;
      data[i + 1] = Math.round((sum / (2 * BLUR + 1) ** 2) * 255);
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const FRAGMENT = `
${NOISE_GLSL}
uniform sampler2D uGrid;
uniform vec2 uGridSize;
uniform vec3 uLightColor;
uniform vec3 uRock[3];
uniform vec3 uMoss[3];
uniform vec3 uCool;
varying vec2 vWorld;
vec4 grid(vec2 p) { return texture2D(uGrid, (p + ${PAD}.0) / uGridSize); }
void main() {
  vec2 p = vWorld;
  float rough = fbm(p * 1.7) - 0.5;
  float fill = grid(p).r + rough * 0.32;
  float alpha = smoothstep(0.44, 0.52, fill);
  if (alpha <= 0.0) discard;
  float depth = smoothstep(0.5, 1.0, grid(p).g);
  float above = grid(p + vec2(0.0, 0.42 + (noise1(p * vec2(1.3, 0.4)) - 0.5) * 0.5)).r;
  float below = grid(p - vec2(0.0, 0.5)).r;

  float patches = fbm(p * vec2(0.45, 0.9));
  float strokes = noise1(p * vec2(0.8, 4.5) + patches * 2.0);
  vec3 rock = mix(uRock[1], uRock[0], smoothstep(0.35, 0.75, patches + (strokes - 0.5) * 0.4));
  float strata = noise1(p * vec2(0.25, 1.1) + 5.0);
  rock = mix(rock, uCool, smoothstep(0.45, 0.8, fbm(p * 0.22 + 11.0)) * 0.45);
  rock *= 0.9 + smoothstep(0.35, 0.65, strata) * 0.15;
  rock = mix(rock, uRock[2], depth * 0.7);
  rock = mix(rock, uRock[2], smoothstep(0.6, 0.2, below) * 0.45);

  float moss = smoothstep(0.62, 0.3, above);
  vec3 mossColour = mix(uMoss[1], uMoss[0], smoothstep(0.55, 0.1, above) * 0.7 + (strokes - 0.5) * 0.5);
  mossColour = mix(uMoss[2], mossColour, smoothstep(0.62, 0.4, above));
  vec3 colour = mix(rock, mossColour, moss);
  colour *= 0.9 + smoothstep(0.52, 0.6, fill) * 0.1;

  vec2 toLight = uLight.xy - p;
  float falloff = uLight.z / (1.0 + dot(toLight, toLight) * 0.08);
  colour += uLightColor * falloff * (1.0 - depth * 0.6) * 0.3;
  colour += (grain(gl_FragCoord.xy) - 0.5) * 0.035;
  gl_FragColor = vec4(colour, alpha);
  #include <colorspace_fragment>
}`;

/** Paints the solids as mossy umber stone with soft rounded edges, lit by Umbo. Collision stays the plain rects. */
export function addTerrain(scene: Scene, solids: readonly Rect[], context: PaintContext): void {
  const grid = solidGrid(solids, context.columnHeight);
  const material = new ShaderMaterial({
    defines: context.defines,
    uniforms: {
      ...context.uniforms,
      uGrid: { value: grid },
      uGridSize: { value: new Vector2(grid.image.width, grid.image.height) },
      uLightColor: { value: new Color(PAINT.umboLight) },
      uRock: { value: [PAINT.rock.light, PAINT.rock.mid, PAINT.rock.deep].map((hex) => new Color(hex)) },
      uCool: { value: new Color(PAINT.rock.cool) },
      uMoss: { value: [PAINT.moss.light, PAINT.moss.mid, PAINT.moss.deep].map((hex) => new Color(hex)) },
    },
    vertexShader: `
varying vec2 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(COLUMN_WIDTH, context.columnHeight + 1), material);
  mesh.position.set(COLUMN_WIDTH / 2, context.columnHeight / 2 - 0.5, 0);
  scene.add(mesh);
}
