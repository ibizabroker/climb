import { BufferAttribute, BufferGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { Star } from '../level/entities';
import { PLAYER_BODY } from '../sim/player';
import type { Tuning } from '../sim/tuning';
import { rgb } from './glsl';

/** Half the side of a star's quad, in tiles: the star and the halo that fades out before the quad's edge. */
const STAR_HALF = 0.9;
/** Half the width of the thread's quad, in tiles, which holds the dot at its end. */
const THREAD_HALF = 0.25;
/** Depth between the terrain and Umbo, so neither a star nor the thread draws over Umbo. */
const UNDER_UMBO = 0.005;

const STAR_VERTEX = `
attribute vec2 corner;
uniform vec2 aimed;
varying vec2 vAt;
varying float vAimed;
void main() {
  vAt = corner;
  vAimed = 1.0 - step(0.01, distance(position.xy, aimed));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + corner, 0.0, 1.0);
}`;

// Five points, upright and still: a spark has four and turns, a seed is a diamond, and pods and lantern pods are round.
// A dark edge keeps it, and the thread, clear of a pale backdrop.
const STAR_FRAGMENT = `
uniform vec3 mint;
varying vec2 vAt;
varying float vAimed;
void main() {
  float r = length(vAt);
  float turn = abs(mod(atan(vAt.x, vAt.y) + 0.62832, 1.25664) - 0.62832);
  // Distance past the straight edge from a point of the star, 0.34 tiles out, to the notch beside it, 0.16 tiles out.
  vec2 q = r * vec2(sin(turn), cos(turn)) - vec2(0.0, 0.34);
  vec2 edge = normalize(vec2(0.16 * sin(0.62832), 0.16 * cos(0.62832) - 0.34));
  float past = dot(q, vec2(-edge.y, edge.x));
  float aa = max(fwidth(vAt.x), 1e-4);
  float body = 1.0 - smoothstep(-aa, aa, past);
  float rim = (1.0 - smoothstep(0.03, 0.03 + 2.0 * aa, past)) * 0.6;
  float halo = exp(-r * 4.0) * (0.45 + 0.75 * vAimed) * (1.0 - smoothstep(0.5, ${STAR_HALF.toFixed(2)}, r));
  vec3 fill = mix(mint, vec3(1.0), 0.4 * vAimed);
  gl_FragColor = vec4(fill * body + mint * halo * (1.0 - max(body, rim)), max(body, rim));
}`;

const THREAD_VERTEX = `
uniform float reach;
varying vec2 vAt;
void main() {
  vAt = vec2(uv.x * (reach + ${THREAD_HALF}), position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 0.0, 1.0);
}`;

// The thread leaves Umbo's edge, fades past the star, and ends in a faint dot where the body's centre would stop. At
// full reach that dot is 0.46 tiles past the star's centre, so the star is small enough to leave it showing.
const THREAD_FRAGMENT = `
uniform vec3 mint;
uniform float reach;
uniform float star;
varying vec2 vAt;
void main() {
  float aa = max(fwidth(vAt.x) + fwidth(vAt.y), 1e-4) * 0.5;
  float fromLine = abs(vAt.y) - 0.03;
  float fromEnd = distance(vAt, vec2(reach, 0.0)) - 0.1;
  float span = smoothstep(0.4, 0.8, vAt.x) * step(vAt.x, reach) * mix(0.8, 0.45, step(star, vAt.x));
  float light = max((1.0 - smoothstep(-aa, aa, fromLine)) * span, (1.0 - smoothstep(-aa, aa, fromEnd)) * 0.6);
  float shade = max((1.0 - smoothstep(0.0, 0.05, fromLine)) * span, (1.0 - smoothstep(0.0, 0.05, fromEnd)) * 0.6) * 0.6;
  gl_FragColor = vec4(mint * light, max(light, shade));
}`;

const flat = { transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false } as const;

export interface StarsView {
  readonly object: Group;
  /** Brightens `aimed`, the star a dash press would use now, and draws the thread through it from Umbo, whose feet are drawn at `x`, `y`. */
  readonly frame: (aimed: Star | null, x: number, y: number, tuning: Tuning) => void;
}

/** Every star in one draw call, and the thread that shows where a sling would go. */
export function createStars(stars: readonly Star[]): StarsView {
  const mint = { value: rgb(Number.parseInt(UMBO.palettes.cap.spot.slice(1), 16)) };
  const corners = [[-STAR_HALF, STAR_HALF], [STAR_HALF, STAR_HALF], [-STAR_HALF, -STAR_HALF], [STAR_HALF, -STAR_HALF]] as const;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(stars.flatMap(({ at }) => corners.flatMap(() => [at.x, at.y, 0]))), 3));
  geometry.setAttribute('corner', new BufferAttribute(new Float32Array(stars.flatMap(() => corners.flat())), 2));
  geometry.setIndex(stars.flatMap((_, k) => [0, 2, 1, 2, 3, 1].map((v) => k * 4 + v)));
  const target = { value: new Vector2() };
  const starMesh = new Mesh(geometry, new ShaderMaterial({ vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, uniforms: { mint, aimed: target }, ...flat }));
  starMesh.name = 'all';
  starMesh.frustumCulled = false;

  const reach = { value: 0 };
  const along = { value: 0 };
  const thread = new Mesh(
    new PlaneGeometry(1, THREAD_HALF * 2),
    new ShaderMaterial({ vertexShader: THREAD_VERTEX, fragmentShader: THREAD_FRAGMENT, uniforms: { mint, reach, star: along }, ...flat }),
  );
  thread.name = 'thread';
  thread.frustumCulled = false;

  const object = new Group();
  object.name = 'stars';
  object.position.z = UNDER_UMBO;
  object.add(starMesh, thread);
  return {
    object,
    frame(aimed, x, y, tuning) {
      thread.visible = aimed !== null;
      if (!aimed) {
        target.value.set(-100, -100);
        return;
      }
      const centre = y + PLAYER_BODY.height / 2;
      const dx = aimed.at.x - x;
      const dy = aimed.at.y - centre;
      target.value.set(aimed.at.x, aimed.at.y);
      thread.position.set(x, centre, 0);
      thread.rotation.z = Math.atan2(dy, dx);
      along.value = Math.hypot(dx, dy);
      reach.value = (tuning.dashSpeed * tuning.dashMs) / 1000;
    },
  };
}
