import { join } from 'node:path';
import { NAVIGATION_TIMEOUT_MS } from './browser.mjs';

const TIERS = ['low', 'high'];

/**
 * Runs before the game's modules. three.js announces every renderer and scene it builds to
 * `__THREE_DEVTOOLS__`, so the harness reaches them without the game exporting anything.
 */
export function SHADER_PROBE() {
  const probe = { renderers: [], scenes: [], cameras: new Map(), links: 0, linksAtRender: [] };
  const link = WebGL2RenderingContext.prototype.linkProgram;
  WebGL2RenderingContext.prototype.linkProgram = function (program) {
    probe.links++;
    return link.call(this, program);
  };
  const devtools = new EventTarget();
  devtools.addEventListener('observe', (event) => {
    const object = event.detail;
    if (object.isWebGLRenderer) {
      probe.renderers.push(object);
      const render = object.render.bind(object);
      object.render = (scene, camera) => {
        if (probe.linksAtRender.length < 6) probe.linksAtRender.push(probe.links);
        probe.cameras.set(scene, camera);
        return render(scene, camera);
      };
    } else if (object.isScene) {
      probe.scenes.push(object);
    }
  });
  /**
   * Every renderable in every scene, labelled by the names on its path. Scenes and their direct
   * children must carry a name, set where the render code builds them; deeper parts fall back to
   * their index inside a named parent. `unnamed` lists the labels that break that rule or repeat.
   */
  probe.renderables = () => {
    const out = [];
    const unnamed = new Set();
    probe.scenes.forEach((scene, sceneIndex) => {
      const walk = (object, path, named) => {
        if (object.isMesh || object.isPoints || object.isLine || object.isSprite) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material, i) => {
            const label = materials.length > 1 ? `${path}#${i}` : path;
            if (!named || out.some((r) => r.label === label)) unnamed.add(label);
            out.push({ scene, object, material, label });
          });
        }
        object.children.forEach((child, i) =>
          walk(child, `${path}/${child.name || i}`, named && (child.name !== '' || object !== scene)),
        );
      };
      walk(scene, scene.name || `scene${sceneIndex}`, scene.name !== '');
    });
    out.unnamed = [...unnamed];
    return out;
  };
  window.__THREE_DEVTOOLS__ = devtools;
  window.__shaderProbe = probe;
}

const SHADER_CONSOLE = /shader|glsl|WebGLProgram|program info log/i;

/**
 * Compiles every material in every scene, then asks GL for each program's link status and each
 * shader's compile log. three.js checks a program only on first draw, so a culled or hidden
 * object's broken shader would otherwise never report.
 */
async function compileAll(page) {
  return page.evaluate(() => {
    const probe = window.__shaderProbe;
    const renderables = probe.renderables();
    const renderer = probe.renderers[0];
    const gl = renderer.getContext();
    const fallback = [...probe.cameras.values()][0];
    for (const scene of probe.scenes) renderer.compile(scene, probe.cameras.get(scene) ?? fallback);
    const failures = [];
    const programs = new Set();
    for (const { material, label } of renderables) {
      const program = renderer.properties.get(material).currentProgram;
      if (!program) {
        failures.push({ label, error: 'no program after renderer.compile' });
        continue;
      }
      programs.add(program);
      if (gl.getProgramParameter(program.program, gl.LINK_STATUS)) continue;
      const shaders = gl.getAttachedShaders(program.program).map((shader) => {
        const log = (gl.getShaderInfoLog(shader) || '').trim();
        const lines = gl.getShaderSource(shader).split('\n');
        const errorLines = new Set([...log.matchAll(/ERROR: \d+:(\d+)/g)].map((m) => Number(m[1])));
        const context = [...errorLines].map((n) => `${n}: ${(lines[n - 1] ?? '').trim()}`);
        const stage = gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.VERTEX_SHADER ? 'vertex' : 'fragment';
        return { stage, compiled: gl.getShaderParameter(shader, gl.COMPILE_STATUS), log, context };
      });
      failures.push({ label, programLog: (gl.getProgramInfoLog(program.program) || '').trim(), shaders: shaders.filter((s) => !s.compiled || s.log) });
    }
    return { materials: renderables.length, programs: programs.size, failures, unnamed: renderables.unnamed };
  });
}

/**
 * Draws each renderable alone, on a camera layer nothing else uses, into the default framebuffer
 * and counts the pixels it lit. An object three.js drew that lit nothing is a shader that ran and
 * output nothing; an object with no draw call was culled or empty here, which is not a failure.
 */
async function drawEachAlone(page, only = null) {
  return page.evaluate((only) => {
    const probe = window.__shaderProbe;
    const renderables = probe.renderables().filter((r) => !only || only.includes(r.label));
    const renderer = probe.renderers[0];
    const gl = renderer.getContext();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixels = new Uint8Array(width * height * 4);
    const ALONE = 1 << 31;
    const results = [];
    for (const { scene, object, label } of renderables) {
      const camera = probe.cameras.get(scene);
      if (!camera || !object.visible) {
        results.push({ label, drawn: false, lit: 0, reason: camera ? 'hidden' : 'scene never rendered' });
        continue;
      }
      const objectMask = object.layers.mask;
      const cameraMask = camera.layers.mask;
      object.layers.mask = ALONE;
      camera.layers.mask = ALONE;
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.info.reset();
      renderer.render(scene, camera);
      const calls = renderer.info.render.calls;
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      object.layers.mask = objectMask;
      camera.layers.mask = cameraMask;
      let lit = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 6) lit++;
      }
      results.push({ label, drawn: calls > 0, lit });
    }
    renderer.info.reset();
    return results;
  }, only);
}

/** The world players see, named in every tier: the base lanes cover it, and the tower lanes below cover the test tower. */
const BIOME_WORLD = 'biome-1';
const TOWER_WORLD = 'test-tower';
/** Draw calls with nothing of theirs in Biome 1's spawn view: its thorns and crumblers start higher. `materials-thorns` lights the thorns. */
const BIOME_SPAWN_OFFSCREEN = ['play/thorns', 'play/crumbler-cracks'];

async function loadTier(session, port, tier, world) {
  const { page } = session;
  const current = await page.evaluate(() => window.__climb.getState().quality);
  if (current !== tier || world) {
    await page.goto(`http://localhost:${port}/?world=${world}&quality=${tier}`);
    await page.waitForFunction(() => window.__climb !== undefined, null, { timeout: NAVIGATION_TIMEOUT_MS });
  }
  await page.waitForFunction(() => window.__climb.getState().tick > 0, null, { timeout: NAVIGATION_TIMEOUT_MS });
  await page.waitForTimeout(500);
}

/**
 * The spore puffs draw an empty pool at rest, and a hop's landing gives them spores. The spores
 * brighten only in the frames after the landing, and a loaded host can take longer to draw every
 * object than a spore lives, so a blank object is redrawn alone on later frames and later hops.
 */
async function hopForPuffs(page) {
  const wait = { timeout: NAVIGATION_TIMEOUT_MS };
  await page.waitForFunction(() => window.__climb.getState().player.mode.kind === 'grounded', null, wait);
  await page.evaluate(() =>
    window.__climb.scriptInput([
      { step: 0, button: 'jump', down: true },
      { step: 12, button: 'jump', down: false },
    ]),
  );
  await page.waitForFunction(() => window.__climb.getState().player.mode.kind === 'airborne', null, wait);
  await page.waitForFunction(() => window.__climb.getState().player.mode.kind === 'grounded', null, wait);
}

const nextFrame = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
const REDRAWS = 8;
const REDRAWS_PER_HOP = 4;

/** Shader lines the console logged at any level, first line only: a console error already prints in full. */
const shaderConsole = (session) =>
  session.consoleLog.filter((line) => SHADER_CONSOLE.test(line)).map((line) => line.split('\n')[0]);

/**
 * Labels that are not stable names, across tiers. A new layer added without a name lands here: set
 * `object.name` where the render code adds it to its scene or group.
 */
const unnamedLabels = (tiers) => [...new Set(TIERS.flatMap((tier) => tiers[tier].unnamed))];

async function shaders(session, { port }, world = BIOME_WORLD) {
  const tiers = {};
  for (const tier of TIERS) {
    await loadTier(session, port, tier, world);
    tiers[tier] = await compileAll(session.page);
  }
  const consoleShaderLines = shaderConsole(session);
  const failures = TIERS.flatMap((tier) => tiers[tier].failures.map((f) => ({ tier, ...f })));
  const unnamed = unnamedLabels(tiers);
  return {
    tiers: Object.fromEntries(TIERS.map((t) => [t, { materials: tiers[t].materials, programs: tiers[t].programs }])),
    failures,
    unnamed,
    consoleShaderLines,
    pass: failures.length === 0 && unnamed.length === 0 && consoleShaderLines.length === 0,
  };
}

async function materials(session, { port, outDir, device }, world = BIOME_WORLD) {
  const offscreen = world === BIOME_WORLD ? BIOME_SPAWN_OFFSCREEN : [];
  const tiers = {};
  const screenshots = [];
  for (const tier of TIERS) {
    await loadTier(session, port, tier, world);
    await hopForPuffs(session.page);
    const results = await drawEachAlone(session.page);
    const blankLabels = () => results.filter((r) => r.drawn && r.lit === 0).map((r) => r.label);
    for (let redraw = 0; redraw < REDRAWS && blankLabels().length > 0; redraw++) {
      if (redraw % REDRAWS_PER_HOP === 0) await hopForPuffs(session.page);
      await nextFrame(session.page);
      const again = new Map((await drawEachAlone(session.page, blankLabels())).map((r) => [r.label, r]));
      results.forEach((r, i) => {
        if (again.has(r.label)) results[i] = again.get(r.label);
      });
    }
    const path = join(outDir, `${device}-materials-${tier}.png`);
    await session.page.waitForTimeout(200);
    await session.page.screenshot({ path });
    screenshots.push(path);
    tiers[tier] = { results, unnamed: await session.page.evaluate(() => window.__shaderProbe.renderables().unnamed) };
  }
  const blank = TIERS.flatMap((tier) => tiers[tier].results.filter((r) => r.drawn && r.lit === 0 && !offscreen.includes(r.label)).map((r) => ({ tier, label: r.label })));
  const drawn = Object.fromEntries(TIERS.map((t) => [t, tiers[t].results.filter((r) => r.drawn).length]));
  const notDrawn = Object.fromEntries(TIERS.map((t) => [t, tiers[t].results.filter((r) => !r.drawn).map((r) => r.label)]));
  const consoleShaderLines = shaderConsole(session);
  const unnamed = unnamedLabels(tiers);
  return {
    screenshot: screenshots[screenshots.length - 1],
    screenshots,
    drawn,
    notDrawn,
    blank,
    unnamed,
    lit: Object.fromEntries(TIERS.map((t) => [t, tiers[t].results.map((r) => [r.label, r.lit])])),
    consoleShaderLines,
    pass: blank.length === 0 && unnamed.length === 0 && consoleShaderLines.length === 0,
  };
}

/**
 * `compileAll` runs before the first frame, so a frame that links a program is one it missed: a program compiled for a
 * render target the loop does not draw to. Counts links at the first render and at the sixth.
 */
async function warm(session, { port, device }) {
  // Phones are low tier, which scales the scenery at any pixel ratio; a retina desktop is high tier and scales it by the cap.
  const tier = device.startsWith('desktop') ? 'high' : 'low';
  await loadTier(session, port, tier, BIOME_WORLD);
  const { linksAtRender, links } = await session.page.evaluate(() => window.__shaderProbe);
  const atLoad = linksAtRender[0];
  const lateLinks = linksAtRender[5] - atLoad;
  const scaled = await session.page.evaluate(() => window.devicePixelRatio >= 2 || window.__climb.getState().quality === 'low');
  return { atLoad, lateLinks, totalLinks: links, scaled, pass: scaled && atLoad > 0 && lateLinks === 0 };
}

shaders.initScript = SHADER_PROBE;
warm.initScript = SHADER_PROBE;
materials.initScript = SHADER_PROBE;

const inTower = (scenario) => Object.assign((session, options) => scenario(session, options, TOWER_WORLD), { initScript: SHADER_PROBE });

/** A world with hazards, so the thorn shader compiles and draws too: Biome 1 and the tower have none. */
const THORN_WORLD = 'proving-thorns';
const inThorns = (scenario) => Object.assign((session, options) => scenario(session, options, THORN_WORLD), { initScript: SHADER_PROBE });

/** A world with a lantern, so the lantern shader compiles and draws too: the tower has none. */
const LANTERN_WORLD = 'proving-lanterns';
const inLanterns = (scenario) => Object.assign((session, options) => scenario(session, options, LANTERN_WORLD), { initScript: SHADER_PROBE });

/** Biome 3's section of cracked rock, so that rock's shader and the shadow's compile too. */
const CRACKED_WORLD = 'biome-3-g';
const inCracks = (scenario) => Object.assign((session, options) => scenario(session, options, CRACKED_WORLD), { initScript: SHADER_PROBE });
export const shaderScenarios = { 'shaders-warm': warm, shaders, materials, 'shaders-tower': inTower(shaders), 'materials-tower': inTower(materials), 'shaders-thorns': inThorns(shaders), 'materials-thorns': inThorns(materials), 'shaders-lanterns': inLanterns(shaders), 'materials-lanterns': inLanterns(materials), 'shaders-cracks': inCracks(shaders) };
