export const TIERS = ['low', 'high'];

/**
 * Runs before the game's modules. three.js announces every renderer and scene it builds to
 * `__THREE_DEVTOOLS__`, so the harness reaches them without the game exporting anything.
 */
export function SHADER_PROBE() {
  const probe = { renderers: [], scenes: [], cameras: new Map() };
  const devtools = new EventTarget();
  devtools.addEventListener('observe', (event) => {
    const object = event.detail;
    if (object.isWebGLRenderer) {
      probe.renderers.push(object);
      const render = object.render.bind(object);
      object.render = (scene, camera) => {
        probe.cameras.set(scene, camera);
        return render(scene, camera);
      };
    } else if (object.isScene) {
      probe.scenes.push(object);
    }
  });
  /** Every renderable in every scene, labelled by scene, tree path, and the material's first uniforms. */
  probe.renderables = () => {
    const out = [];
    probe.scenes.forEach((scene, sceneIndex) => {
      const walk = (object, path) => {
        if (object.isMesh || object.isPoints || object.isLine || object.isSprite) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            const uniforms = Object.keys(material.uniforms ?? {}).slice(0, 6).join(',');
            const label = `${scene.name || `scene${sceneIndex}`}${path} ${object.type}/${material.type}${uniforms ? ` {${uniforms}}` : ''}`;
            out.push({ scene, object, material, label });
          }
        }
        object.children.forEach((child, i) => walk(child, `${path}/${child.name || i}`));
      };
      walk(scene, '');
    });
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
    return { materials: renderables.length, programs: programs.size, failures };
  });
}

async function loadTier(session, port, tier) {
  const { page } = session;
  const current = await page.evaluate(() => window.__climb.getState().quality);
  if (current !== tier) {
    await page.goto(`http://localhost:${port}/?quality=${tier}`);
    await page.waitForFunction(() => window.__climb !== undefined);
  }
  await page.waitForFunction(() => window.__climb.getState().tick > 0);
  await page.waitForTimeout(500);
}

/** Shader lines the console logged at any level, first line only: a console error already prints in full. */
const shaderConsole = (session) =>
  session.consoleLog.filter((line) => SHADER_CONSOLE.test(line)).map((line) => line.split('\n')[0]);

async function shaders(session, { port }) {
  const tiers = {};
  for (const tier of TIERS) {
    await loadTier(session, port, tier);
    tiers[tier] = await compileAll(session.page);
  }
  const consoleShaderLines = shaderConsole(session);
  const failures = TIERS.flatMap((tier) => tiers[tier].failures.map((f) => ({ tier, ...f })));
  return {
    tiers: Object.fromEntries(TIERS.map((t) => [t, { materials: tiers[t].materials, programs: tiers[t].programs }])),
    failures,
    consoleShaderLines,
    pass: failures.length === 0 && consoleShaderLines.length === 0,
  };
}

shaders.initScript = SHADER_PROBE;

export const shaderScenarios = { shaders };
