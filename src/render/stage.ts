import {
  BufferGeometry,
  Color,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  canvasView,
  COLUMN_WIDTH,
  columnViewport,
  type ColumnViewport,
} from './layout';
import { createGlow, type Glow } from './glow';
import type { QualityProfile } from './quality';
import { createScenery } from './scenery';

const FOV_DEGREES = 40;
const MAX_PIXEL_RATIO = 2;
const COLUMN_CENTER_X = COLUMN_WIDTH / 2;

export interface Stage {
  scene: Scene;
  /** Uniforms the lit materials share. */
  glow: Glow;
  render: () => void;
  /** Height in tiles of the view's centre. */
  setCameraY: (y: number) => void;
  getViewport: () => ColumnViewport;
  /** Draw calls of the last render. */
  drawCalls: () => number;
}

function buildColumn(scene: Scene, columnHeight: number): void {
  const fill = new Mesh(
    new PlaneGeometry(COLUMN_WIDTH, columnHeight),
    new MeshBasicMaterial({ color: new Color(0x1d1d22) }),
  );
  fill.position.set(COLUMN_CENTER_X, columnHeight / 2, -0.01);
  scene.add(fill);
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
    new LineBasicMaterial({ color: 0x8a8a94, depthTest: false }),
  );
  scene.add(frame);
}

export function createStage(container: HTMLElement, columnHeight: number, quality: QualityProfile): Stage {
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(0x0b0b0f);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  container.appendChild(canvas);

  const glow = createGlow();
  const started = performance.now();
  const scenery = new Scene();
  scenery.add(createScenery(columnHeight, quality, glow));
  const frame = new Scene();
  buildFrame(frame, columnHeight);
  const scene = new Scene();
  buildColumn(scene, columnHeight);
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
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    glow,
    render() {
      glow.time.value = (performance.now() - started) / 1000;
      renderer.info.reset();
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
      glow.cameraY.value = y;
    },
    getViewport: () => viewport,
    drawCalls: () => renderer.info.render.calls,
  };
}
