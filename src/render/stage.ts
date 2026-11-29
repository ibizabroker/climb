import {
  BufferGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import { createGlow, type Glow } from './glow';
import { BANDS, BANDS_GLSL, bandAt, sharedUniforms, type SharedUniforms } from './glsl';
import { liveMarks } from './marks';
import { motes } from './motes';
import type { QualityProfile } from './quality';
import type { Umbo } from './umbo';
import {
  canvasView,
  COLUMN_WIDTH,
  columnViewport,
  FOV_DEGREES,
  type ColumnViewport,
} from './layout';
import { createScenery } from './scenery';

const MAX_PIXEL_RATIO = 2;
const COLUMN_CENTER_X = COLUMN_WIDTH / 2;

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
  /** Tracks Umbo, whose presence wakes the world around it. With `bloom`, its emissive parts glow softly. */
  setUmbo: (umbo: Umbo, bloom: boolean) => void;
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
  scene.add(frame);
}

const VIGNETTE_VERTEX = `
void main() {
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

const VIGNETTE_FRAGMENT = `
uniform vec4 column;
uniform float camera;
uniform float span;
${BANDS_GLSL}
void main() {
  vec3 color = skyAt(clamp(camera / span, 0.0, 1.0)) * 0.45;
  float outside = max(max(column.x - gl_FragCoord.x, gl_FragCoord.x - column.x - column.z), 0.0);
  float fade = smoothstep(0.0, column.z * 1.1, outside);
  gl_FragColor = vec4(color, 0.22 + 0.6 * fade);
}`;

/** Darkens the scenery beside the column towards the sky's own colour, more with distance, so the eye stays on the column. */
function vignette(column: Vector4, uniforms: SharedUniforms): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      vertexShader: VIGNETTE_VERTEX,
      fragmentShader: VIGNETTE_FRAGMENT,
      uniforms: { column: { value: column }, camera: uniforms.camera, span: uniforms.span },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return mesh;
}

export function createStage(
  container: HTMLElement,
  columnHeight: number,
  quality: QualityProfile,
  marks: { readonly value: readonly Vector4[] },
): Stage {
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(0x000000);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  container.appendChild(canvas);

  const uniforms = sharedUniforms(columnHeight);
  const pixelRatio = { value: 1 };
  const columnPx = new Vector4();
  let umbo: Umbo | null = null;
  let glow: Glow | null = null;
  const rimColor = new Vector3();
  const scenery = new Scene();
  scenery.add(createScenery(columnHeight, uniforms, quality, pixelRatio), vignette(columnPx, uniforms));
  const frame = new Scene();
  buildFrame(frame, columnHeight);
  const scene = new Scene();
  const frontMotes = motes({ count: quality.motesFront, near: 6, far: -4, seed: 6 }, uniforms, pixelRatio);
  frontMotes.renderOrder = 20;
  scene.add(frontMotes);
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 400);

  let viewport = columnViewport({ width: 1, height: 1 });
  let cameraY = 0;
  let columnRect = { x: 0, y: 0, width: 1, height: 1 };
  let halfView = 1;

  function resize(): void {
    const width = container.clientWidth;
    const height = container.clientHeight;
    viewport = columnViewport({ width, height });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height);
    pixelRatio.value = renderer.getPixelRatio();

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
    columnPx.set(x, y, w, h).multiplyScalar(pixelRatio.value);
    const view = canvasView({ width, height }, viewport);
    halfView = view.visibleHeight / 2;
    camera.fov = (2 * Math.atan(view.visibleHeight / 2 / distance) * 180) / Math.PI;
    camera.aspect = width / height;
    camera.position.set(COLUMN_CENTER_X, cameraY, distance);
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    uniforms,
    pixelRatio,
    setUmbo(next, bloom) {
      umbo = next;
      if (!bloom) return;
      glow = createGlow(next, uniforms, quality);
      // Between the terrain and Umbo: the bloom glows over the rock but leaves Umbo's own pixels crisp.
      glow.bloom.renderOrder = 0;
      scene.add(glow.bloom);
    },
    render() {
      const time = performance.now() / 1000;
      uniforms.time.value = time;
      uniforms.camera.value = cameraY;
      uniforms.markCount.value = liveMarks(marks.value, time, cameraY - halfView, cameraY + halfView, uniforms.marks.value);
      if (umbo) {
        const { x, y } = umbo.object.position;
        uniforms.light.value.set(x, y + CHEST, 1);
        umbo.setRimColor(bandAt(BANDS.glow, y / columnHeight, rimColor));
      }
      renderer.info.reset();
      glow?.render(renderer, scene);
      renderer.clear();
      renderer.render(scenery, camera);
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
    getViewport: () => viewport,
    drawCalls: () => renderer.info.render.calls,
    triangles: () => renderer.info.render.triangles,
  };
}
