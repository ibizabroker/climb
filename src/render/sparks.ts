import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Spark } from '../level/entities';
import { stateAt, type RunState } from '../sim/run-types';
import { rgb, type SharedUniforms } from './glsl';

/** Half the side of a spark's quad, in tiles: the ember and the halo that fades out before the quad's edge. */
const HALF = 0.8;
/** Depth between the terrain and Umbo, as the pods have, so a spark never draws over Umbo. */
const UNDER_UMBO = 0.005;

const VERTEX = `
attribute vec2 corner;
attribute float seed;
attribute float shown;
uniform float time;
varying vec2 vAt;
varying float vSeed;
void main() {
  vAt = corner;
  vSeed = seed;
  vec3 p = position;
  p.y += sin(time * 1.7 + seed) * 0.08;
  // A taken spark's quad shrinks to a point and draws nothing.
  p.xy += corner * step(0.5, shown);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

// A spark is a small four-pointed ember of Umbo's mint that turns slowly and flickers, with a halo. Its points tell it
// from a seed's diamond, and it is the only mint thing that floats free, because a spark is a light Umbo carries.
const FRAGMENT = `
uniform vec3 mint;
uniform float time;
varying vec2 vAt;
varying float vSeed;
void main() {
  float turn = time * 0.6 + vSeed;
  vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vAt;
  float r = length(vAt);
  float star = abs(q.x) * abs(q.y) * 40.0 + r * 2.4;
  float body = 1.0 - smoothstep(0.55, 0.75, star);
  float flicker = 0.85 + 0.15 * sin(time * 9.0 + vSeed * 3.0) * sin(time * 5.3 + vSeed);
  float halo = exp(-r * 6.0) * 0.6 * flicker * (1.0 - smoothstep(0.45, ${HALF.toFixed(2)}, r));
  vec3 color = mint * (body * (1.1 + 0.4 * (1.0 - r * 4.0)) + halo * (1.0 - body));
  gl_FragColor = vec4(color, body);
}`;

export interface SparksView {
  readonly mesh: Mesh;
  /** Hides each spark `run` has taken. A gamer run takes none, so it shows every spark. */
  readonly frame: (run: RunState) => void;
}

/** Every spark where the level put it, in one draw call. */
export function createSparks(sparks: readonly Spark[], uniforms: SharedUniforms): SparksView {
  const positions = new Float32Array(sparks.length * 12);
  const corners = new Float32Array(sparks.length * 8);
  const seeds = new Float32Array(sparks.length * 4);
  const index: number[] = [];
  const quad = [[-HALF, HALF], [HALF, HALF], [-HALF, -HALF], [HALF, -HALF]] as const;
  sparks.forEach(({ pos }, k) => {
    quad.forEach(([cx, cy], v) => {
      positions.set([pos.x, pos.y, 0], (k * 4 + v) * 3);
      corners.set([cx, cy], (k * 4 + v) * 2);
      seeds[k * 4 + v] = k * 2.4;
    });
    index.push(k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 2, k * 4 + 3, k * 4 + 1);
  });
  const shown = new BufferAttribute(new Float32Array(sparks.length * 4).fill(1), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('corner', new BufferAttribute(corners, 2));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  geometry.setAttribute('shown', shown);
  geometry.setIndex(index);
  const mint = rgb(Number.parseInt(UMBO.palettes.cap.spot.slice(1), 16));
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { time: uniforms.time, mint: { value: mint } },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.name = 'sparks';
  mesh.position.z = UNDER_UMBO;
  mesh.frustumCulled = false;
  return {
    mesh,
    frame(run) {
      for (let k = 0; k < sparks.length; k++) {
        const value = run.mode === 'normal' && stateAt(run.sparkTaken, sparks[k]!.index) ? 0 : 1;
        if (shown.getX(k * 4) === value) continue;
        for (let v = 0; v < 4; v++) shown.setX(k * 4 + v, value);
        shown.needsUpdate = true;
      }
    },
  };
}
