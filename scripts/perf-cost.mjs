// Logs one rendered frame draw by draw: pass, triangles, fragments shaded (rasterized on the CPU from the
// draw's own geometry and camera), and, with --time, each draw's GPU time measured by gl.finish() around it.
// Dev server only: it hooks three through Vite's pre-bundled module.
import { readFileSync, writeFileSync } from 'node:fs';
import { openPage, parseArgs } from './lib/browser.mjs';

const { flags } = parseArgs(process.argv.slice(2), {
  valueFlags: ['device', 'port', 'query', 'out', 'frames', 'y', 'marks'],
  boolFlags: ['time'],
});
const session = await openPage({ device: flags.device ?? 'desktop', port: flags.port ?? 5173, query: flags.query });
const { page } = session;
if (flags.device === 'desktop' || !flags.device) await page.setViewportSize({ width: 1280, height: 720 });
await page.waitForTimeout(2500);
if (flags.y) {
  await page.evaluate((json) => window.__climb.loadReplay(json), readFileSync(new URL('./replays/test-tower-clear.json', import.meta.url), 'utf8'));
  await page.waitForFunction((y) => window.__climb.getState().player.pos.y > y, Number(flags.y), { timeout: 600_000, polling: 250 });
}

const report = await page.evaluate(async ({ time, frames, maxMarks }) => {
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/.vite/deps/three.js'));
  const THREE = await import(url);
  const CELL = 2;
  let renderer = null;
  let frame = -1;
  let draws = [];
  const textures = new Map();
  const v = new THREE.Vector4();
  const m = new THREE.Matrix4();
  const p = new THREE.Vector4();

  const label = (object, material) => {
    const u = material.uniforms ?? {};
    const z = object.position.z;
    if (u.field) return 'terrain';
    if (u.depth) return `hero z=${u.depth.value}`;
    if (u.keepOut) return `stalk ${u.atlas.value.image?.width}x${u.atlas.value.image?.height}`;
    if (u.noise) return `mist z=${z}`;
    if (u.column) return 'vignette';
    if (u.size) return 'scenery upscale';
    if (u.source) return 'bloom blur';
    if (u.bloom) return 'bloom composite';
    if (object.geometry.attributes.ray) return 'rays';
    if (object.geometry.attributes.mote) return `motes x${object.geometry.attributes.mote.count}`;
    if (object.isPoints) return 'spores';
    if (object.isLine) return 'frame';
    if (u.emissiveOnly) return 'umbo';
    if (u.span) return 'sky';
    return material.type;
  };

  function clipOf(object, camera, material, x, y, z) {
    const vs = material.vertexShader ?? '';
    if (vs.includes('position.xy * 2.0')) return p.set(x * 2, y * 2, 0, 1);
    if (vs.includes('position.xy * side')) {
      const { light, side } = material.uniforms;
      p.set(x * side.value + light.value.x, y * side.value + light.value.y, z, 1);
    } else p.set(x, y, z, 1);
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(object.matrixWorld);
    return p.applyMatrix4(m);
  }

  function raster(rect, tri, grid) {
    const [a, b, c] = tri;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (area === 0) return 0;
    const x0 = Math.max(rect.x, Math.min(a[0], b[0], c[0]));
    const x1 = Math.min(rect.x + rect.w, Math.max(a[0], b[0], c[0]));
    const y0 = Math.max(rect.y, Math.min(a[1], b[1], c[1]));
    const y1 = Math.min(rect.y + rect.h, Math.max(a[1], b[1], c[1]));
    let n = 0;
    for (let py = Math.floor(y0 / CELL) * CELL + CELL / 2; py < y1; py += CELL) {
      for (let px = Math.floor(x0 / CELL) * CELL + CELL / 2; px < x1; px += CELL) {
        const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
        const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
        if (w0 < 0 || w1 < 0 || 1 - w0 - w1 < 0) continue;
        n++;
        if (grid) grid.data[Math.floor(py / CELL) * grid.w + Math.floor(px / CELL)]++;
      }
    }
    return n * CELL * CELL;
  }

  function fragments(object, camera, material, rect, grid) {
    const position = object.geometry.attributes.position;
    const toPx = (x, y, z) => {
      const c = clipOf(object, camera, material, x, y, z);
      return [rect.vx + ((c.x / c.w + 1) / 2) * rect.vw, rect.vy + ((c.y / c.w + 1) / 2) * rect.vh];
    };
    if (object.isPoints) {
      const u = material.uniforms;
      let total = 0;
      for (let i = 0; i < position.count; i++) {
        let [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        let size;
        const mote = object.geometry.attributes.mote;
        if (mote) {
          const wrap = 50 + Math.abs(z) * 1.4;
          y = ((((y * wrap + u.time.value * mote.getY(i) - u.camera.value + wrap * 0.5) % wrap) + wrap) % wrap) + u.camera.value - wrap * 0.5;
          size = (mote.getZ(i) * u.pixelRatio.value * 150) / (camera.position.z - z);
        } else size = ((0.6 + 0.6 * object.geometry.attributes.glow.getX(i)) * u.pixelRatio.value * 7 * 44) / (camera.position.z - z);
        const [cx, cy] = toPx(x, y, z);
        const h = size / 2;
        const quad = [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
        total += raster(rect, [quad[0], quad[1], quad[2]], grid) + raster(rect, [quad[0], quad[2], quad[3]], grid);
      }
      return total;
    }
    const index = object.geometry.index;
    const count = index ? index.count : position.count;
    const vertex = (k) => {
      const i = index ? index.getX(k) : k;
      return toPx(position.getX(i), position.getY(i), position.getZ(i));
    };
    let total = 0;
    for (let k = 0; k + 2 < count; k += 3) total += raster(rect, [vertex(k), vertex(k + 1), vertex(k + 2)], grid);
    return total;
  }

  const pixel = new Uint8Array(4);
  const sync = (r) => {
    const gl = r.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  };
  let grid = null;
  THREE.Object3D.prototype.onBeforeRender = function (r, scene, camera, geometry, material) {
    if (!material) return;
    if (!renderer) {
      renderer = r;
      const reset = r.info.reset.bind(r.info);
      r.info.reset = () => {
        frame++;
        reset();
      };
      return;
    }
    if (frame < 1 || frame > frames) return;
    const target = r.getRenderTarget();
    r.getCurrentViewport(v);
    const vp = { vx: v.x, vy: v.y, vw: v.z, vh: v.w };
    let rect = { x: v.x, y: v.y, w: v.z, h: v.w };
    if (r.getScissorTest()) {
      r.getScissor(v);
      const k = target ? 1 : r.getPixelRatio();
      rect = { x: v.x * k, y: v.y * k, w: v.z * k, h: v.w * k };
    }
    if (!target && !grid) grid = { w: Math.ceil(vp.vw / CELL), h: Math.ceil(vp.vh / CELL), data: new Uint16Array(Math.ceil(vp.vw / CELL) * Math.ceil(vp.vh / CELL)) };
    for (const u of Object.values(material.uniforms ?? {})) {
      const t = u.value;
      if (t?.isTexture && t.image) textures.set(t.uuid, { w: t.image.width, h: t.image.height, mips: t.generateMipmaps && t.minFilter !== THREE.LinearFilter, format: t.format, name: label(this, material) });
    }
    const draw = { frame, label: label(this, material), target: target ? `${target.width}x${target.height}` : 'screen', fragments: 0, ms: 0, triangles: (geometry.index ? geometry.index.count : geometry.attributes.position.count) / (this.isPoints ? 1 : 3) };
    if (frame === 1 && !this.isLine) draw.fragments = fragments(this, camera, material, { ...vp, ...rect }, target ? null : grid);
    if (material.uniforms?.markCount && maxMarks !== null) material.uniforms.markCount.value = Math.min(maxMarks, material.uniforms.markCount.value);
    if (material.uniforms?.field) draw.marks = material.uniforms.markCount?.value ?? material.uniforms.marks.value.length;
    draws.push(draw);
    if (time) {
      sync(r);
      draw.t0 = performance.now();
    }
  };
  THREE.Object3D.prototype.onAfterRender = function (r) {
    const draw = draws[draws.length - 1];
    if (this.isScene || !time || !draw || draw.t0 === undefined || draw.ms) return;
    sync(r);
    draw.ms = performance.now() - draw.t0;
  };
  await new Promise((resolve) => {
    const wait = () => (frame > frames ? resolve() : requestAnimationFrame(wait));
    wait();
  });
  delete THREE.Object3D.prototype.onBeforeRender;
  delete THREE.Object3D.prototype.onAfterRender;
  const gl = renderer.getContext();
  const canvas = document.createElement('canvas');
  canvas.width = grid.w;
  canvas.height = grid.h;
  const context = canvas.getContext('2d');
  const image = context.createImageData(grid.w, grid.h);
  const ramp = [[0, 0, 0], [20, 30, 120], [30, 140, 200], [60, 200, 90], [230, 220, 40], [240, 120, 30], [220, 30, 30], [255, 255, 255]];
  for (let j = 0; j < grid.h; j++) {
    for (let i = 0; i < grid.w; i++) {
      const n = grid.data[j * grid.w + i];
      const c = ramp[Math.min(ramp.length - 1, Math.floor(n / 2))];
      image.data.set([...c, 255], ((grid.h - 1 - j) * grid.w + i) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  const layers = [...grid.data].reduce((a, b) => a + b, 0) / grid.data.length;
  return {
    renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    timerQuery: Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2')),
    drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    meanLayersOnScreen: layers,
    draws: draws.map((d) => ({ ...d, t0: undefined })),
    textures: [...textures.values()],
    overdrawPng: canvas.toDataURL('image/png'),
  };
}, { time: Boolean(flags.time), frames: Number(flags.frames ?? (flags.time ? 20 : 1)), maxMarks: flags.marks === undefined ? null : Number(flags.marks) });

const byLabel = new Map();
for (const d of report.draws) {
  const row = byLabel.get(d.label) ?? { label: d.label, target: d.target, draws: 0, triangles: 0, fragments: 0, ms: [] };
  if (d.frame === 1) {
    row.draws++;
    row.triangles += d.triangles;
    row.fragments += d.fragments;
  }
  if (d.ms) row.ms.push(d.ms);
  byLabel.set(d.label, row);
}
const pixels = report.drawingBuffer[0] * report.drawingBuffer[1];
const frames = Number(flags.frames ?? (flags.time ? 20 : 1));
const rows = [...byLabel.values()].map((r) => ({
  ...r,
  layers: Math.round((r.fragments / pixels) * 100) / 100,
  ms: r.ms.length ? Math.round((r.ms.reduce((a, b) => a + b, 0) / frames) * 100) / 100 : undefined,
}));
const textureBytes = report.textures.map((t) => ({ ...t, gpuBytes: Math.round(t.w * t.h * (t.format === 1028 || t.format === 6403 ? 1 : 4) * (t.mips ? 4 / 3 : 1)) }));
const terrainMarks = report.draws.filter((d) => d.marks !== undefined).map((d) => d.marks);
const summary = { terrainMarks, renderer: report.renderer, timerQuery: report.timerQuery, drawingBuffer: report.drawingBuffer, meanLayersOnScreen: Math.round(report.meanLayersOnScreen * 100) / 100, draws: rows.reduce((a, r) => a + r.draws, 0), rows, textures: textureBytes };
if (flags.out) {
  writeFileSync(`${flags.out}.json`, JSON.stringify(summary, null, 2));
  writeFileSync(`${flags.out}-overdraw.png`, Buffer.from(report.overdrawPng.split(',')[1], 'base64'));
}
console.table(rows.map(({ label, target, draws, triangles, fragments, layers, ms }) => ({ label, target, draws, triangles, fragments, layers, ms })));
console.log(JSON.stringify({ terrainMarks: [Math.min(...terrainMarks), Math.max(...terrainMarks)], fragmentsPerPixel: Math.round((rows.reduce((a, r) => a + r.fragments, 0) / pixels) * 100) / 100, renderer: summary.renderer, timerQuery: summary.timerQuery, drawingBuffer: summary.drawingBuffer, meanLayersOnScreen: summary.meanLayersOnScreen, draws: summary.draws }));
await session.close();
