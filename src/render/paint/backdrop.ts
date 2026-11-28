import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';

export interface Backdrop {
  readonly resize: (width: number, height: number) => void;
  /** Draws the scene into the small buffer, then stretches it over the whole canvas. */
  readonly render: (scene: Scene, camera: Camera) => void;
}

/**
 * Draws the scenery at a fraction of the canvas resolution. It is all soft edges and mist, so
 * the upscale costs no detail, and every scenery pixel is several blended full-screen layers.
 */
export function createBackdrop(renderer: WebGLRenderer, scale: number): Backdrop {
  const target = new WebGLRenderTarget(1, 1, { colorSpace: SRGBColorSpace, depthBuffer: false });
  const quad = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { uMap: { value: target.texture } },
      vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
      fragmentShader: `
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0);
  #include <colorspace_fragment>
}`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  quad.frustumCulled = false;
  const quadCamera = new OrthographicCamera();
  return {
    resize(width, height) {
      const ratio = renderer.getPixelRatio() * scale;
      target.setSize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
    },
    render(scene, camera) {
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(quad, quadCamera);
    },
  };
}
