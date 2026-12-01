import { readFileSync } from 'node:fs';
import { getState, shoot } from './movement.mjs';
import { freezeClock } from './umbo.mjs';

const SECTION = 'a-floor';
const SECTION_TOP = 130;
const ENTRY = `${SECTION}:0`;
const FRAME_MS = 1000 / 60;
/** A hazard must be on screen once the player's body comes this near it, which is about one running jump. */
const REACT_TILES = 4;
const BODY = { halfWidth: 0.375, height: 0.875 };

const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');

async function openSection(page) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'biome-1');
  url.searchParams.set('start', ENTRY);
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
}

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

function playToEnd(page, text) {
  return page.evaluate(
    (json) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player: state.player, run: state.run });
        };
        requestAnimationFrame(sample);
      }),
    text,
  );
}

/** Plays one section replay in real time and compares where it ends with its golden. */
const replayAtGolden = (name) => async ({ page }, { outDir, device }) => {
  await openSection(page);
  const { player, run } = await playToEnd(page, replayText(name));
  const golden = JSON.parse(replayText('goldens'))[name];
  const end = { x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== golden[key]);
  const screenshot = await shoot(page, outDir, `${name}-${device}`);
  return { screenshot, at: player.pos, mode: player.mode.kind, seeds: run.seeds, lit: run.lit, drift, pass: drift.length === 0 };
};

/** The gap between the body and a rectangle, 0 when they touch. */
function gap({ x, y }, rect) {
  const dx = Math.max(rect.left - (x + BODY.halfWidth), x - BODY.halfWidth - rect.right, 0);
  const dy = Math.max(rect.bottom - (y + BODY.height), y - rect.top, 0);
  return Math.max(dx, dy);
}

/**
 * Steps the clear replay one frame at a time on a held clock. It shoots each lantern as the player reaches it, and each
 * thorn bed as the player first comes within REACT_TILES of it, and checks each is inside the camera's view then.
 */
async function look({ page }, { outDir, device }) {
  await openSection(page);
  await freezeClock(page);
  await page.evaluate((json) => window.__climb.loadReplay(json), replayText(`biome-1-${SECTION}-clear`));
  const { world } = await getState(page);
  const hazards = world.entities.hazards.filter((h) => h.rect.bottom < SECTION_TOP);
  const lanterns = world.entities.lanterns.filter((l) => l.base.y < SECTION_TOP);
  const moments = [];
  const done = new Set();
  for (let frame = 0; frame < 60 * 120; frame++) {
    await page.clock.runFor(FRAME_MS);
    const state = await getState(page);
    if (state.replay.mode !== 'playing') break;
    const { pos } = state.player;
    const half = state.viewport.visibleHeight / 2;
    const view = { bottom: state.camera.y - half, top: state.camera.y + half };
    for (const [i, hazard] of hazards.entries()) {
      if (done.has(`thorns-${i}`) || gap(pos, hazard.rect) > REACT_TILES) continue;
      done.add(`thorns-${i}`);
      const onScreen = hazard.rect.bottom >= view.bottom && hazard.rect.top <= view.top;
      const screenshot = await shoot(page, outDir, `${SECTION}-thorns-${i}-${device}`);
      moments.push({ moment: `thorns-${i}`, rect: hazard.rect, player: pos, view, onScreen, screenshot });
    }
    for (const lantern of lanterns) {
      if (done.has(lantern.id) || Math.abs(pos.x - lantern.base.x) > 1 || Math.abs(pos.y - lantern.base.y) > 0.5) continue;
      done.add(lantern.id);
      const onScreen = lantern.base.y >= view.bottom && lantern.base.y + 1 <= view.top;
      const screenshot = await shoot(page, outDir, `${SECTION}-lantern-${lantern.index}-${device}`);
      moments.push({ moment: lantern.id, player: pos, view, onScreen, screenshot });
    }
  }
  const missed = [...hazards.keys()].map((i) => `thorns-${i}`).concat(lanterns.map((l) => l.id)).filter((id) => !done.has(id));
  const late = moments.filter((m) => !m.onScreen).map((m) => m.moment);
  return { screenshot: moments.at(-1)?.screenshot ?? null, moments, missed, late, pass: missed.length === 0 && late.length === 0 };
}
look.clock = true;

export const biome1AScenarios = {
  [`${SECTION}-clear`]: replayAtGolden(`biome-1-${SECTION}-clear`),
  [`${SECTION}-secrets`]: replayAtGolden(`biome-1-${SECTION}-secrets`),
  [`${SECTION}-look`]: look,
};
