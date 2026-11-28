import { BufferGeometry, Line, LineBasicMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { addBackwall } from './backwall';
import { createBloom, type GlowSource } from './bloom';
import {
  canvasView,
  COLUMN_WIDTH,
  columnViewport,
  type ColumnViewport,
} from './layout';
import { createBackdrop } from './paint/backdrop';
import type { PaintContext } from './paint/context';
import { createDrift, setDriftScale } from './particles';
import { createScenery } from './scenery';

const FOV_DEGREES = 40;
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
  /** Adds an object whose emissive parts bloom. */
  addGlow: (source: GlowSource) => void;
}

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
    new LineBasicMaterial({ color: 0x8a5a80, depthTest: false }),
  );
  scene.add(frame);
}

export function createStage(container: HTMLElement, paint: PaintContext): Stage {
  const { columnHeight } = paint;
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(0x0b0b0f);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  container.appendChild(canvas);

  const scenery = new Scene();
  scenery.add(createScenery(paint, renderer));
  const { particles } = paint.quality;
  const backDrift = createDrift(paint, { depth: [-2, -34], halfWidth: 60, count: particles.back, size: 0.35, seed: 11 });
  scenery.add(backDrift);
  const frame = new Scene();
  buildFrame(frame, columnHeight);
  const scene = new Scene();
  addBackwall(scene, columnHeight, paint);
  const frontDrift = createDrift(paint, { depth: [0.5, 6], halfWidth: 9, count: particles.front, size: 0.3, seed: 12 });
  scene.add(frontDrift);
  const bloom = createBloom(renderer, paint.quality);
  const backdrop = createBackdrop(renderer, paint.quality.sceneryScale);
  const glows: GlowSource[] = [];
  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.1, 200);

  let viewport = columnViewport({ width: 1, height: 1 });
  let cameraY = 0;
  let columnRect = { x: 0, y: 0, width: 1, height: 1 };

  function resize(): void {
    const width = container.clientWidth;
    const height = container.clientHeight;
    viewport = columnViewport({ width, height });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height);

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
    const view = canvasView({ width, height }, viewport);
    camera.fov = (2 * Math.atan(view.visibleHeight / 2 / distance) * 180) / Math.PI;
    camera.aspect = width / height;
    camera.position.set(COLUMN_CENTER_X, cameraY, distance);
    camera.updateProjectionMatrix();
    bloom.resize(width, height);
    backdrop.resize(width, height);
    const focalPx = (height * renderer.getPixelRatio()) / 2 / Math.tan((camera.fov * Math.PI) / 360);
    setDriftScale(backDrift, focalPx);
    setDriftScale(frontDrift, focalPx);
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    render() {
      renderer.info.reset();
      paint.uniforms.uTime.value = performance.now() / 1000;
      paint.uniforms.uCameraY.value = cameraY;
      bloom.prepare(glows, camera);
      renderer.clear();
      backdrop.render(scenery, camera);
      // The canvas shows more world than the column in the letterbox bars, so gameplay is clipped to the column and the frame line draws after it.
      renderer.setScissorTest(true);
      renderer.setScissor(columnRect.x, columnRect.y, columnRect.width, columnRect.height);
      renderer.render(scene, camera);
      bloom.composite();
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
    addGlow: (source) => glows.push(source),
  };
}
