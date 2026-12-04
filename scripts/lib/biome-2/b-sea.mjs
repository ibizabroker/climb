import { readFileSync } from 'node:fs';
import { getState, shoot } from '../movement.mjs';
import { freezeClock } from '../umbo.mjs';

const SECTION = '2b-sea';
const SECTION_BOTTOM = 150;
const SECTION_TOP = 340;
const FRAME_MS = 1000 / 60;
/** A hazard or pod must be on screen once the player's body comes this near it, which is about one running jump. */
const REACT_TILES = 4;
const BODY = { halfWidth: 0.375, height: 0.875 };

const REPLAYS = new URL('../../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');

async function openSection(page) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'biome-2');
  url.searchParams.set('start', `${SECTION}:0`);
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
        const kinds = new Map();
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          for (const { tick, event } of state.events) kinds.set(`${tick}:${JSON.stringify(event)}`, event.kind);
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player: state.player, events: [...kinds.values()] });
        };
        requestAnimationFrame(sample);
      }),
    text,
  );
}

/** Plays one section replay in real time and compares where it ends with the golden beside it. */
const replayAtGolden = (name) => async ({ page }, { outDir, device }) => {
  await openSection(page);
  const { player, events } = await playToEnd(page, replayText(name));
  const golden = JSON.parse(replayText(`${name}.golden`));
  const end = { x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== golden[key]);
  const count = (kind) => events.filter((k) => k === kind).length;
  const tally = { died: count('died'), potionTaken: count('potionTaken'), sparkTaken: count('sparkTaken'), lanternKindled: count('lanternKindled'), seedTaken: count('seedTaken') };
  const screenshot = await shoot(page, outDir, `${name}-${device}`);
  return { screenshot, at: player.pos, mode: player.mode.kind, drift, tally, pass: drift.length === 0 && tally.died === 0 };
};

/** The gap between the body and a rectangle, 0 when they touch. */
function gap({ x, y }, rect) {
  const dx = Math.max(rect.left - (x + BODY.halfWidth), x - BODY.halfWidth - rect.right, 0);
  const dy = Math.max(rect.bottom - (y + BODY.height), y - rect.top, 0);
  return Math.max(dx, dy);
}

const inSection = (y) => y >= SECTION_BOTTOM && y < SECTION_TOP;
const tileRect = ({ x, y }) => ({ left: x - 0.5, right: x + 0.5, bottom: y - 0.5, top: y + 0.5 });

/**
 * Steps the clear replay one frame at a time on a held clock. It shoots each lantern and socket as the player stands
 * by it, and each thorn bed and pod as the player first comes within REACT_TILES of it, and checks that the part of it
 * within REACT_TILES of the body is inside the camera's view then, since a thorn wall runs taller than the view.
 */
async function look({ page }, { outDir, device }) {
  await openSection(page);
  await freezeClock(page);
  await page.evaluate((json) => window.__climb.loadReplay(json), replayText('biome-2-b-sea-clear'));
  const { world } = await getState(page);
  const watched = [
    ...world.entities.hazards.filter((h) => inSection(h.rect.bottom)).map((h, i) => ({ id: `thorns-${i}`, rect: h.rect })),
    ...world.entities.potions.filter((p) => inSection(p.pos.y)).map((p, i) => ({ id: `pod-${i}-${p.kind}`, rect: tileRect(p.pos) })),
  ];
  const lanterns = world.entities.lanterns.filter((l) => inSection(l.base.y));
  const moments = [];
  const done = new Set();
  for (let frame = 0; frame < 60 * 180; frame++) {
    await page.clock.runFor(FRAME_MS);
    const state = await getState(page);
    if (state.replay.mode !== 'playing') break;
    const { pos } = state.player;
    const half = state.viewport.visibleHeight / 2;
    const view = { bottom: state.camera.y - half, top: state.camera.y + half };
    for (const { id, rect } of watched) {
      if (done.has(id) || gap(pos, rect) > REACT_TILES) continue;
      done.add(id);
      const near = { bottom: Math.max(rect.bottom, pos.y - REACT_TILES), top: Math.min(rect.top, pos.y + BODY.height + REACT_TILES) };
      const onScreen = near.bottom >= view.bottom && near.top <= view.top;
      const screenshot = await shoot(page, outDir, `${SECTION}-${id}-${device}`);
      moments.push({ moment: id, rect, player: pos, view, onScreen, screenshot });
    }
    for (const lantern of lanterns) {
      if (done.has(lantern.id) || Math.abs(pos.y - lantern.base.y) > 0.5 || Math.abs(pos.x - lantern.base.x) > 3) continue;
      done.add(lantern.id);
      const onScreen = lantern.base.y >= view.bottom && lantern.base.y + 1 <= view.top;
      const screenshot = await shoot(page, outDir, `${SECTION}-lantern-${lantern.index}-${device}`);
      moments.push({ moment: lantern.id, player: pos, view, onScreen, screenshot });
    }
  }
  const late = moments.filter((m) => !m.onScreen).map((m) => m.moment);
  return { screenshot: moments.at(-1)?.screenshot ?? null, moments, late, pass: late.length === 0 && moments.length > 0 };
}
look.clock = true;

export const bSeaScenarios = {
  'b-sea-clear': replayAtGolden('biome-2-b-sea-clear'),
  'b-sea-secrets': replayAtGolden('biome-2-b-sea-secrets'),
  'b-sea-look': look,
};
