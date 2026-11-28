import { DataTexture, LinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { seeded } from './seeded';

const SIZE = 128;
/** Lattice cells across the texture for the red, green and blue channels. Alpha is per-texel grain. */
const PERIODS = [8, 16, 32] as const;

function valueNoise(period: number, random: () => number): Float32Array {
  const lattice = Array.from({ length: period * period }, random);
  const at = (x: number, y: number) => lattice[((y + period) % period) * period + ((x + period) % period)] ?? 0;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const fx = (x / SIZE) * period;
      const fy = (y / SIZE) * period;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = smooth(fx - ix);
      const ty = smooth(fy - iy);
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
      const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
      out[y * SIZE + x] = top + (bottom - top) * ty;
    }
  }
  return out;
}

/** A tiling noise texture every painted shader samples: three smooth value-noise scales and a grain channel. */
export function createNoiseTexture(): DataTexture {
  const random = seeded(7);
  const channels = PERIODS.map((period) => valueNoise(period, random));
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    channels.forEach((channel, c) => {
      data[i * 4 + c] = Math.round((channel[i] ?? 0) * 255);
    });
    data[i * 4 + 3] = Math.round(random() * 255);
  }
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The shared paint uniforms and GLSL helpers over the noise texture. `OCTAVES` must be defined by the material. */
export const NOISE_GLSL = `
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uLight;
float noise1(vec2 p) { return texture2D(uNoise, p / 8.0).r; }
float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  for (int i = 0; i < OCTAVES; i++) {
    sum += texture2D(uNoise, p / 8.0).r * amp;
    norm += amp;
    amp *= 0.5;
    p = p * 2.03 + vec2(1.7, 9.2);
  }
  return sum / norm;
}
float grain(vec2 p) { return texture2D(uNoise, p / 128.0).a; }
`;
