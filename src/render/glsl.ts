import { Vector3 } from 'three';

/** A hex colour as raw sRGB, for shaders that write display colours directly. */
export function rgb(hex: number): Vector3 {
  return new Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

/** Uniforms every style material shares, updated once per frame by the stage. */
export interface SharedUniforms {
  /** Seconds since the page loaded. */
  readonly time: { value: number };
  /** Umbo's light: x and y in tiles, z its intensity. */
  readonly light: { value: Vector3 };
  readonly lightColor: { value: Vector3 };
  /** Height in tiles of the view's centre. */
  readonly camera: { value: number };
}

export function sharedUniforms(lightColor: string): SharedUniforms {
  return {
    time: { value: 0 },
    light: { value: new Vector3(0, -100, 0) },
    lightColor: { value: rgb(parseInt(lightColor.slice(1), 16)) },
    camera: { value: 0 },
  };
}

export const NOISE = `
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}`;
