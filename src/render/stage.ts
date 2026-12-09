import {
  BufferGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  type Texture,
} from 'three';
import { createGlow, type Glow } from './glow';
import type { BandSet } from './bands';
import { BANDS_GLSL, bandAt, bandUniforms, sharedUniforms, type SharedUniforms } from './glsl';
import { cullMarks, type LiveMarks } from './marks';
import { motes } from './motes';
import type { QualityProfile } from './quality';
import type { Umbo } from './umbo';
import {
  canvasView,
  columnFill,
  COLUMN_WIDTH,
  columnViewport,
  FOV_DEGREES,
  type ColumnViewport,
} from './layout';
import { createScenery } from './scenery';

const COLUMN_CENTER_X = COLUMN_WIDTH / 2;
/**
 * The scenery's soft, layered shaders fill the screen around the column, and their cost grows with every pixel while a
 * dense screen shows them no sharper. They draw at most one pixel per CSS pixel and scale up; the column keeps the full ratio.
 */
const SCENERY_MAX_PIXEL_RATIO = 1;

export interface Stage {
  scene: Scene;
  render: () => void;
  /** Height in tiles of the view's centre. */
  setCameraY: (y: number) => void;
  getViewport: () => ColumnViewport;
  /** Draw calls of the last render. */
  drawCalls: () => number;
  /** Triangles of the last render. */
  triangles: () => number;
  readonly uniforms: SharedUniforms;
  /** The renderer's pixel ratio, for point sizes. */
  readonly pixelRatio: { value: number };
  /** Drawing-buffer pixels per tile at one tile from the camera, so a point `size` tiles wide at depth `d` is `size * pointScale / d` pixels. */
  readonly pointScale: { value: number };
  /** Tracks Umbo, whose presence wakes the world around it. With `bloom`, its emissive parts glow softly. */
  setUmbo: (umbo: Umbo, bloom: boolean) => void;
  /** Compiles every shader now, each into the render target it draws to, so the first frame and a thing first seen mid-climb compile nothing. Call once the scene is built. */
  compileAll: () => void;
}

/** Umbo's chest, where its presence is centred, this far above the feet in tiles. */
const CHEST = 0.45;

/** The frame straddles the column's edge, so it draws last, over the gameplay that covers its inner half. */
function buildFrame(scene: Scene, columnHeight: number): void {
  const frame = new Line(
    new BufferGeometry().setFromPoints([
      new Vector3(0, columnHeight, 0),
      new Vector3(0, 0, 0),
      new Vector3(COLUMN_WIDTH, 0, 0),
      new Vector3(COLUMN_WIDTH, columnHeight, 0),
      new Vector3(0, columnHeight, 0),
    ]),
    new LineBasicMaterial({ color: 0x8a8a94, depthTest: false }),
  );
  frame.name = 'outline';
  scene.add(frame);
}

const VIGNETTE_VERTEX = `
void main() {
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

const VIGNETTE_FRAGMENT = `
uniform vec4 column;
uniform float camera;
uniform float inColumn;
${BANDS_GLSL}
void main() {
  vec3 color = skyAt(camera) * 0.45;
  float outside = max(max(column.x - gl_FragCoord.x, gl_FragCoord.x - column.x - column.z), 0.0);
  float fade = smoothstep(0.0, column.z * 1.1, outside);
  gl_FragColor = vec4(color, inColumn + 0.6 * fade);
}`;

const UPSCALE_FRAGMENT = `
uniform sampler2D source;
uniform vec2 size;
// Catmull-Rom from five bilinear taps (the four corner taps weigh almost nothing), so the half-resolution scenery
// keeps crisp edges.
void main() {
  vec2 texels = vec2(textureSize(source, 0));
  vec2 p = gl_FragCoord.xy / size * texels;
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / texels;
  vec2 t3 = (c + 2.0) / texels;
  vec2 t12 = (c + w2 / w12) / texels;
  vec4 color = texture2D(source, t12) * w12.x * w12.y
    + texture2D(source, vec2(t12.x, t0.y)) * w12.x * w0.y + texture2D(source, vec2(t12.x, t3.y)) * w12.x * w3.y
    + texture2D(source, vec2(t0.x, t12.y)) * w0.x * w12.y + texture2D(source, vec2(t3.x, t12.y)) * w3.x * w12.y;
  float weight = w12.x * w12.y + w12.x * (w0.y + w3.y) + w12.y * (w0.x + w3.x);
  gl_FragColor = max(color / weight, 0.0);
}`;

/** Draws a smaller render of the scenery over the whole canvas. */
function upscale(source: Texture, size: Vector2): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({ vertexShader: VIGNETTE_VERTEX, fragmentShader: UPSCALE_FRAGMENT, uniforms: { source: { value: source }, size: { value: size } }, depthTest: false, depthWrite: false }),
  );
  mesh.frustumCulled = false;
  mesh.name = 'upscale';
  return mesh;
}

/** Darkens the scenery beside the column towards the sky's own colour, more with distance, so the eye stays on the column. `inColumn` is how much it darkens behind the column itself. */
function vignette(column: Vector4, inColumn: number, uniforms: SharedUniforms): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: VIGNETTE_VERTEX,
      fragmentShader: VIGNETTE_FRAGMENT,
      uniforms: { column: { value: column }, inColumn: { value: inColumn }, camera: uniforms.camera, ...bandUniforms(uniforms) },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.name = 'vignette';
  return mesh;
}

export function createStage(
  container: HTMLElement,
  columnHeight: number,
  bands: BandSet,
  quality: QualityProfile,
  marks: { readonly value: readonly Vector4[] },
): Stage {
  // Nothing drawn to the canvas reads depth: every material either skips the depth test or writes no depth, and the
  // frame line, which writes it, draws last. Without a depth buffer the GPU stores none of a dense screen's depth each frame.
  const renderer = new WebGLRenderer({ antialias: false, depth: false });
  renderer.setClearColor(0x000000);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  container.appendChild(canvas);

  const uniforms = sharedUniforms(bands);
  const pixelRatio = { value: 1 };
  const pointScale = { value: 1 };
  const columnPx = new Vector4();
  let umbo: Umbo | null = null;
  let glow: Glow | null = null;
  const rimColor = new Vector3();
  const scenery = new Scene();
  scenery.name = 'back';
  // Below full scale the scenery draws into a smaller target, so its points and its vignette's column shrink with it.
  const sceneryTarget = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  let sceneryScaled = false;
  const sceneryRatio = { value: 1 };
  const canvasPx = new Vector2();
  const upscaled = new Scene();
  upscaled.name = 'upscaled';
  upscaled.add(upscale(sceneryTarget.texture, canvasPx));
  const screen = { width: container.clientWidth, height: container.clientHeight };
  scenery.add(createScenery(columnHeight, uniforms, quality, sceneryRatio, screen, bands.veil === true), vignette(columnPx, bands.veil ? 0 : 0.22, uniforms));
  const frame = new Scene();
  frame.name = 'frame';
  buildFrame(frame, columnHeight);
  const scene = new Scene();
  scene.name = 'play';
  const frontMotes = motes({ count: quality.motesFront, near: 6, far: -4, seed: 6 }, uniforms, pixelRatio);
  frontMotes.renderOrder = 20;
  frontMotes.name = 'motes-front';
  scene.add(frontMotes);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 400);

  let viewport = columnViewport({ width: 1, height: 1 });
  let cameraY = 0;
  let columnRect = { x: 0, y: 0, width: 1, height: 1 };
  let halfView = 1;
  const live: LiveMarks = { value: uniforms.marks.value, count: 0, rings: 0 };

  function resize(): void {
    const width = container.clientWidth;
    const height = container.clientHeight;
    viewport = columnViewport({ width, height });
    uniforms.columnFill.value = columnFill({ width, height });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    renderer.setSize(width, height);
    pixelRatio.value = renderer.getPixelRatio();
    const scale = Math.min(quality.sceneryScale, SCENERY_MAX_PIXEL_RATIO / pixelRatio.value);
    sceneryScaled = scale < 1;
    sceneryRatio.value = pixelRatio.value * scale;
    renderer.getDrawingBufferSize(canvasPx);
    if (sceneryScaled) sceneryTarget.setSize(Math.ceil(canvasPx.x * scale), Math.ceil(canvasPx.y * scale));

    // The camera keeps the column's distance and pixels per tile. Only the field of view grows to
    // show the letterbox bars, so the column stays where columnViewport puts it.
    const distance = viewport.visibleHeight / 2 / Math.tan((FOV_DEGREES * Math.PI) / 360);
    const tilePx = width / viewport.visibleWidth;
    columnRect = {
      x: (width - COLUMN_WIDTH * tilePx) / 2,
      y: viewport.letterbox.bottom,
      width: COLUMN_WIDTH * tilePx,
      height: height - viewport.letterbox.top - viewport.letterbox.bottom,
    };
    const { x, y, width: w, height: h } = columnRect;
    columnPx.set(x, y, w, h).multiplyScalar(sceneryRatio.value);
    const view = canvasView({ width, height }, viewport);
    halfView = view.visibleHeight / 2;
    camera.fov = (2 * Math.atan(view.visibleHeight / 2 / distance) * 180) / Math.PI;
    camera.aspect = width / height;
    camera.position.set(COLUMN_CENTER_X, cameraY, distance);
    camera.updateProjectionMatrix();
    pointScale.value = canvasPx.y / 2 / Math.tan((camera.fov * Math.PI) / 360);
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    uniforms,
    pixelRatio,
    pointScale,
    setUmbo(next, bloom) {
      umbo = next;
      if (!bloom) return;
      glow = createGlow(next, uniforms, quality);
      // Between the terrain and Umbo: the bloom glows over the rock but leaves Umbo's own pixels crisp.
      glow.bloom.renderOrder = 0;
      glow.bloom.name = 'bloom';
      scene.add(glow.bloom);
    },
    render() {
      const time = performance.now() / 1000;
      uniforms.time.value = time;
      uniforms.camera.value = cameraY;
      cullMarks(marks.value, time, cameraY - halfView, cameraY + halfView, live);
      uniforms.markCount.value = live.count;
      uniforms.markRings.value = live.rings;
      if (umbo) {
        const { x, y } = umbo.object.position;
        uniforms.light.value.set(x, y + CHEST, 1);
        umbo.setRimColor(bandAt(uniforms.glowBand.value, y, bands, rimColor));
      }
      renderer.info.reset();
      glow?.render(renderer, scene);
      renderer.setRenderTarget(sceneryScaled ? sceneryTarget : null);
      renderer.clear();
      renderer.render(scenery, camera);
      if (sceneryScaled) {
        renderer.setRenderTarget(null);
        renderer.clear();
        renderer.render(upscaled, camera);
      }
      // The canvas shows more world than the column in the letterbox bars, so gameplay is clipped to the column and the frame line draws after it.
      renderer.setScissorTest(true);
      renderer.setScissor(columnRect.x, columnRect.y, columnRect.width, columnRect.height);
      renderer.render(scene, camera);
      // The frame draws over its own 1 px halo only, so it cannot show in the bars past the column's edge.
      const halo = 1 / renderer.getPixelRatio();
      renderer.setScissor(columnRect.x - halo, columnRect.y - halo, columnRect.width + 2 * halo, columnRect.height + 2 * halo);
      renderer.render(frame, camera);
      renderer.setScissorTest(false);
    },
    setCameraY(y) {
      cameraY = y;
      camera.position.y = y;
    },
    compileAll() {
      // three.js keys a program on the render target's colour space, so each root compiles into the target it draws to.
      renderer.setRenderTarget(sceneryScaled ? sceneryTarget : null);
      renderer.compile(scenery, camera);
      renderer.setRenderTarget(null);
      const roots = sceneryScaled ? [upscaled, scene, frame] : [scene, frame];
      for (const root of roots) renderer.compile(root, camera);
      glow?.compile(renderer, scene);
    },
    getViewport: () => viewport,
    drawCalls: () => renderer.info.render.calls,
    triangles: () => renderer.info.render.triangles,
  };
}
