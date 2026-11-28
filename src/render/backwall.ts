import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Scene } from 'three';
import { COLUMN_WIDTH } from './layout';
import type { PaintContext } from './paint/context';
import { NOISE_GLSL } from './paint/noise';
import { PAINT } from './paint/palette';

/**
 * The column's back wall: a cool translucent wash over the scenery, so the climb reads in front of
 * the painted world without hiding it, and Umbo's warm light pools on it.
 */
export function addBackwall(scene: Scene, columnHeight: number, context: PaintContext): void {
  const material = new ShaderMaterial({
    defines: context.defines,
    uniforms: {
      ...context.uniforms,
      uVeil: { value: new Color(PAINT.veil) },
      uLightColor: { value: new Color(PAINT.umboLight) },
    },
    vertexShader: `
varying vec2 vWorld;
void main() {
  vWorld = position.xy + modelMatrix[3].xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
${NOISE_GLSL}
uniform vec3 uVeil;
uniform vec3 uLightColor;
varying vec2 vWorld;
void main() {
  float wash = fbm(vWorld * vec2(0.18, 0.06));
  vec2 toLight = uLight.xy - vWorld;
  float d2 = dot(toLight, toLight);
  float pool = uLight.z * (0.75 / (1.0 + d2 * 0.12) + 0.25 * exp(-d2 * 0.02));
  vec3 colour = uVeil * (0.85 + wash * 0.3) + uLightColor * pool * 0.55;
  float alpha = 0.48 + (wash - 0.5) * 0.2 + pool * 0.2;
  gl_FragColor = vec4(colour, clamp(alpha, 0.0, 1.0));
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const wall = new Mesh(new PlaneGeometry(COLUMN_WIDTH, columnHeight), material);
  wall.position.set(COLUMN_WIDTH / 2, columnHeight / 2, -0.02);
  wall.renderOrder = -1;
  scene.add(wall);
}
