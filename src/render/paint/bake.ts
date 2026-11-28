import {
  Color,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

export interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

/**
 * Paints a static layer once into a texture and returns one quad that shows it, in the layer's
 * place. The camera only climbs, so a layer's look never changes, and drawing its many soft dabs
 * every frame would cost each pixel dozens of noise lookups instead of one texture read.
 */
export function bakeLayer(renderer: WebGLRenderer, layer: Mesh, bounds: Bounds, pxPerTile: number): Mesh {
  const max = renderer.capabilities.maxTextureSize;
  const width = bounds.right - bounds.left;
  const height = bounds.top - bounds.bottom;
  const target = new WebGLRenderTarget(
    Math.min(max, Math.ceil(width * pxPerTile)),
    Math.min(max, Math.ceil(height * pxPerTile)),
    { colorSpace: SRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false },
  );
  const camera = new OrthographicCamera(bounds.left, bounds.right, bounds.top, bounds.bottom, -1, 1);
  const z = layer.position.z;
  layer.position.z = 0;
  layer.updateMatrixWorld();
  const clear = new Color();
  renderer.getClearColor(clear);
  const clearAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(layer, camera);
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, clearAlpha);
  layer.geometry.dispose();

  const quad = new Mesh(
    new PlaneGeometry(width, height),
    new ShaderMaterial({
      uniforms: { uMap: { value: target.texture } },
      vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      // The texture holds colour already multiplied by alpha, as blending into a clear target leaves it.
      fragmentShader: `
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  vec4 texel = texture2D(uMap, vUv);
  gl_FragColor = vec4(texel.rgb / max(texel.a, 0.0001), texel.a);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a;
}`,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    }),
  );
  quad.position.set((bounds.left + bounds.right) / 2, (bounds.bottom + bounds.top) / 2, z);
  return quad;
}
