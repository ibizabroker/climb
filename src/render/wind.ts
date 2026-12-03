import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import type { Wind } from '../level/entities';
import { WIND_DRIFT } from '../sim/wind';
import { BANDS_GLSL, bandUniforms, type SharedUniforms } from './glsl';

const WRAP_SECONDS = 600;

const VERTEX = `
attribute float side;
attribute vec4 rect;
varying vec2 vPos;
varying float vSide;
varying vec4 vRect;
void main() {
  vPos = position.xy;
  vSide = side;
  vRect = rect;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Each tile row holds three lanes of streaks. A streak is brightest and thickest at its head, which leads the way the
// wind blows, and thins to nothing at its tail, so a still frame shows the side as well as the motion does. Streaks
// travel near the drift, so the eye reads the speed the sim moves Umbo. Each lane runs a whole number of periods in one
// turn of the wrapped clock, so the streaks do not jump when it wraps.
const FRAGMENT = `
uniform float time;
varying vec2 vPos;
varying float vSide;
varying vec4 vRect;
${BANDS_GLSL}
float hash1(float n) { return fract(sin(n * 127.1 + 31.7) * 43758.5453); }
void main() {
  float laneF = vPos.y * 3.0;
  float lane = floor(laneF);
  float across = abs(fract(laneF) - 0.5) / 3.0;
  float h = hash1(lane + vSide * 17.0);
  float period = 2.4 + 2.2 * h;
  float speed = ${WIND_DRIFT.toFixed(1)} * (0.85 + 0.3 * h);
  float cycles = floor(speed / period * ${WRAP_SECONDS.toFixed(1)} + 0.5);
  float u = fract(vSide * vPos.x / period - cycles * (time / ${WRAP_SECONDS.toFixed(1)}) + h * 7.0);
  float len = (1.5 + 0.8 * hash1(lane * 3.1)) / period;
  float head = clamp(u / len, 0.0, 1.0) * step(u, len);
  float halfWidth = mix(0.01, 0.07, head * head);
  float line = 1.0 - smoothstep(halfWidth, halfWidth + max(0.012, fwidth(across)), across);
  float edge = min(min(vPos.x - vRect.x, vRect.z - vPos.x), min(vPos.y - vRect.y, vRect.w - vPos.y));
  float fade = smoothstep(0.0, 0.7, edge);
  float strength = head * head * line * fade * 0.6;
  gl_FragColor = vec4(glowAt(vPos.y) * strength, 1.0);
}`;

/** One quad per zone, two triangles, each vertex carrying the zone's side and rect. */
function zoneGeometry(winds: readonly Wind[]): BufferGeometry {
  const positions: number[] = [];
  const sides: number[] = [];
  const rects: number[] = [];
  for (const { rect, side } of winds) {
    const { left, bottom, right, top } = rect;
    positions.push(left, bottom, 0.01, right, bottom, 0.01, right, top, 0.01, left, bottom, 0.01, right, top, 0.01, left, top, 0.01);
    for (let i = 0; i < 6; i++) {
      sides.push(side);
      rects.push(left, bottom, right, top);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('side', new Float32BufferAttribute(sides, 1));
  geometry.setAttribute('rect', new Float32BufferAttribute(rects, 4));
  return geometry;
}

/**
 * The level's wind: thin streaks in the height band's glow that run the way each zone blows, added over the dark, so a
 * zone reads as moving air and never as something Umbo can use. One mesh, one draw call, no new hue.
 */
export function createWind(winds: readonly Wind[], uniforms: SharedUniforms): Mesh {
  const time = { value: 0 };
  const mesh = new Mesh(
    zoneGeometry(winds),
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { time, ...bandUniforms(uniforms) },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  // A streak's place is the drift times the time, which a 32-bit float loses once the clock runs long, so the streaks
  // read a clock that wraps every few minutes.
  mesh.onBeforeRender = () => {
    time.value = uniforms.time.value % WRAP_SECONDS;
  };
  mesh.name = 'wind';
  mesh.frustumCulled = false;
  return mesh;
}
