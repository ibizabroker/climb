import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TALL_PROBE } from './tall.mjs';
import { brightness, diffPngs } from './pixels.mjs';

const CLOCK = { time: Date.UTC(2026, 0, 1), paused: true };
/** Test-tower ledges by their bottom-left tile: one joined to the column's left wall, one that touches nothing. */
const JOINED = [0, 104];
const FREE = [9, 59];

/**
 * Builds, over the paused game, a stage of its own from src/render as the dev server serves it, and exposes
 * `window.__pieces`: `show(variant, ledge)` swaps in a terrain of the test tower whose `ledge` is baked, a seated
 * piece, or gone, and `render()` draws one frame. The game's clock is paused, so every frame reads the same time.
 */
async function setUp(page) {
  await page.evaluate(async () => {
    const { createTerrain } = await import('/src/render/terrain.ts');
    const { createStage } = await import('/src/render/stage.ts');
    const { bandsFor } = await import('/src/render/bands.ts');
    const { QUALITY } = await import('/src/render/quality.ts');
    const { parseChunk } = await import('/src/level/chunk.ts');
    const { TEST_TOWER } = await import('/src/level/chunks/test-tower.ts');
    const { columnDrawHeight } = await import('/src/game/camera.ts');
    const tower = parseChunk(TEST_TOWER);
    const quality = QUALITY[window.__climb.getState().quality];
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;inset:0;z-index:10;background:#000';
    document.body.appendChild(container);
    const stage = createStage(container, columnDrawHeight(tower.height), bandsFor('test-tower', tower.height), quality, { value: [] });
    let terrain = null;
    window.__pieces = {
      stage,
      ledge: ([left, bottom]) => tower.solids.find((s) => s.left === left && s.bottom === bottom && s.top === bottom + 1),
      show(variant, rect) {
        for (const mesh of terrain ? [...terrain.strips, ...terrain.pieces.map((p) => p.mesh)] : []) mesh.removeFromParent();
        const solids = variant === 'baked' ? tower.solids : tower.solids.filter((s) => s !== rect);
        terrain = createTerrain(solids, variant === 'seated' ? [rect] : [], tower.height, columnDrawHeight(tower.height), stage.uniforms, quality);
        stage.scene.add(...terrain.strips, ...terrain.pieces.map((p) => p.mesh));
        return terrain.pieces[0] ?? null;
      },
      piece: () => terrain?.pieces[0] ?? null,
      strips: () => terrain?.strips ?? [],
      look(rect, light) {
        stage.setCameraY(rect.bottom + 0.5);
        stage.uniforms.light.value.set(light[0], light[1], 1);
      },
    };
  });
}

const frame = async (page, step, arg) => {
  await page.evaluate(step, arg);
  await page.evaluate(() => window.__pieces.stage.render());
  return (await page.screenshot()).toString('base64');
};

const save = (outDir, name, b64) => {
  const path = join(outDir, `${name}.png`);
  writeFileSync(path, Buffer.from(b64, 'base64'));
  return path;
};

/**
 * Draws a test-tower ledge baked, as a seated piece, and as a loose piece, and compares the frames. A seated piece
 * must draw what the baked ledge draws, and with the piece loose and hidden the terrain must draw what a tower without
 * the ledge draws. Then the loose piece, moved down three tiles: at opacity 0 it draws nothing, Umbo's light lights it
 * where it is and not where it was built, and dispose frees its field texture.
 */
async function pieceSwap({ page }, { outDir }) {
  await setUp(page);
  const cases = [];
  for (const [name, ledge] of [['joined', JOINED], ['free', FREE]]) {
    const light = [ledge[0] + 1.5, ledge[1] + 1.4];
    const show = (variant, loose) =>
      frame(page, ([variant, ledge, light, loose]) => {
        const rect = window.__pieces.ledge(ledge);
        window.__pieces.look(rect, light);
        const piece = window.__pieces.show(variant, rect);
        if (loose) {
          piece.seat(false);
          piece.mesh.visible = false;
        }
      }, [variant, ledge, light, loose]);
    const baked = await show('baked', false);
    const seated = await show('seated', false);
    const loose = await show('seated', true);
    const without = await show('without', false);
    const stat = async (a, b, label) => {
      const { diffPng, ...rest } = await diffPngs(page, a, b);
      if (rest.changed > 0) save(outDir, `piece-swap-${name}-${label}-diff`, diffPng);
      return rest;
    };
    save(outDir, `piece-swap-${name}-baked`, baked);
    save(outDir, `piece-swap-${name}-loose`, loose);
    cases.push({
      ledge: name,
      seatedVsBaked: await stat(seated, baked, 'seated'),
      looseVsWithout: await stat(loose, without, 'loose'),
      looseVsBaked: await stat(loose, baked, 'removed'),
    });
  }

  const ledge = FREE;
  const moved = (opacity, light, visible = true) =>
    frame(page, ([ledge, opacity, light, visible]) => {
      const rect = window.__pieces.ledge(ledge);
      window.__pieces.look({ bottom: rect.bottom - 3 }, light);
      for (const strip of window.__pieces.strips()) strip.visible = false;
      const piece = window.__pieces.piece();
      piece.seat(false);
      piece.mesh.position.set(0, -3, 0);
      piece.mesh.visible = visible;
      piece.setOpacity(opacity);
    }, [ledge, opacity, light, visible]);
  await page.evaluate((ledge) => window.__pieces.show('seated', window.__pieces.ledge(ledge)), ledge);
  const here = [ledge[0] + 2.5, ledge[1] - 2.5];
  const built = [ledge[0] + 2.5, ledge[1] + 0.5];
  const none = await moved(1, here, false);
  const faded = await diffPngs(page, await moved(0, here), none);
  const half = await diffPngs(page, await moved(0.5, here), none);
  const litHere = (await brightness(page, await moved(1, here))) - (await brightness(page, none));
  const litBuilt = (await brightness(page, await moved(1, built))) - (await brightness(page, await moved(1, built, false)));
  const textures = () => page.evaluate(() => window.__glMemory().textures.length);
  const before = await textures();
  await frame(page, () => window.__pieces.piece().dispose());
  const after = await textures();

  const loose = { opacity0Changed: faded.changed, opacity05Changed: half.changed, litHere, litBuilt, texturesBefore: before, texturesAfter: after };
  const pass =
    cases.every((c) => c.seatedVsBaked.changed === 0 && c.looseVsWithout.changed === 0 && c.looseVsBaked.changed > 0) &&
    faded.changed === 0 &&
    half.changed > 0 &&
    litHere > litBuilt &&
    after === before - 1;
  return { cases, loose, pass };
}
pieceSwap.clock = CLOCK;
pieceSwap.initScript = TALL_PROBE;

/**
 * A crumbler's life on the ledge joined to the left wall, one frame per moment: at rest, shaking, falling and fading,
 * gone, fading back in, and seated again. Umbo's light stays over the ledge, so the falling piece darkens as it drops.
 */
async function pieceLife({ page }, { outDir }) {
  await setUp(page);
  const moments = [
    ['rest', true, [0, 0], 1],
    ['shake-1', false, [0.06, -0.03], 1],
    ['shake-2', false, [-0.05, 0.02], 1],
    ['fall-1', false, [0, -0.6], 0.85],
    ['fall-2', false, [0, -2], 0.5],
    ['fall-3', false, [0, -3.5], 0.15],
    ['gone', false, [0, 0], 0],
    ['return-1', false, [0, 0], 0.35],
    ['return-2', false, [0, 0], 0.75],
    ['back', true, [0, 0], 1],
  ];
  await page.evaluate((ledge) => {
    const rect = window.__pieces.ledge(ledge);
    window.__pieces.show('seated', rect);
    window.__pieces.look({ bottom: rect.bottom + 1 }, [5, rect.top + 0.45]);
  }, JOINED);
  const shots = [];
  const frames = [];
  for (const [name, seated, [x, y], opacity] of moments) {
    const b64 = await frame(page, ([seated, x, y, opacity]) => {
      const piece = window.__pieces.piece();
      piece.seat(seated);
      piece.mesh.position.set(x, y, 0);
      piece.setOpacity(opacity);
    }, [seated, x, y, opacity]);
    frames.push(b64);
    shots.push(save(outDir, `piece-life-${name}`, b64));
  }
  const { changed } = await diffPngs(page, frames[0], frames.at(-1));
  return { shots, restVsBackChanged: changed, pass: changed === 0 };
}
pieceLife.clock = CLOCK;

export const pieceScenarios = { 'piece-swap': pieceSwap, 'piece-life': pieceLife };
