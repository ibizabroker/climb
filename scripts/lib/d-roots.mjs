import { readFileSync } from 'node:fs';
import { getState, shoot } from './movement.mjs';

const SECTION = 'd-roots';
const ENTRY = `${SECTION}:0`;
const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');
/** A hazard must be in view this many steps before Umbo first comes near it: half a second to see it and react. */
const LOOK_AHEAD_STEPS = 60;
/** Near enough to a hazard that the player is reacting to it, in tiles between the body and the hazard. */
const NEAR_TILES = 2;

const view = new DataView(new ArrayBuffer(8));
function floatBits(value) {
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

async function openSection(page) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'biome-1');
  url.searchParams.set('start', ENTRY);
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(300);
}

/** Plays a replay to its end and samples every frame: the step since the replay began, the player, and the camera. */
function playSampled(page, json) {
  return page.evaluate(
    (text) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(text);
        const base = window.__climb.getState().tick;
        const samples = [];
        const sample = () => {
          const s = window.__climb.getState();
          samples.push({ step: s.tick - base, pos: s.player.pos, mode: s.player.mode.kind, cameraY: s.camera.y, visibleHeight: s.viewport.visibleHeight });
          if (s.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ samples, player: s.player, run: s.run });
        };
        requestAnimationFrame(sample);
      }),
    json,
  );
}

async function replayAtGolden(page, name, outDir, device) {
  await openSection(page);
  const golden = JSON.parse(replayText('goldens'))[name];
  const { player, run, samples } = await playSampled(page, replayText(name));
  const end = { x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== golden[key]);
  const screenshot = await shoot(page, outDir, `${name}-${device}`);
  const deaths = samples.filter((s, i) => s.mode === 'dead' && samples[i - 1]?.mode !== 'dead').length;
  return { screenshot, drift, final: player.pos, mode: player.mode.kind, deaths, seeds: run.seeds, lit: run.lit, pass: drift.length === 0 && deaths === 0 };
}

const sectionRects = (world) => {
  const { bottom, top } = world.entities.sections.find((s) => s.id === SECTION);
  const inside = (r) => r.bottom >= bottom && r.top <= top;
  return [
    ...world.entities.hazards.filter((h) => inside(h.rect)).map((h) => ({ kind: 'thorns', rect: h.rect })),
    ...world.entities.crumblers.filter((c) => inside(c.rect)).map((c) => ({ kind: 'crumbler', rect: c.rect })),
  ];
};

const viewBand = (sample) => [sample.cameraY - sample.visibleHeight / 2, sample.cameraY + sample.visibleHeight / 2];

function gap(pos, body, rect) {
  const dx = Math.max(rect.left - (pos.x + body.halfWidth), pos.x - body.halfWidth - rect.right, 0);
  const dy = Math.max(rect.bottom - (pos.y + body.height), pos.y - rect.top, 0);
  return Math.hypot(dx, dy);
}

/** Lane 4: every hazard the clear replay meets is in view half a second before Umbo comes near it, and every lantern and first meeting is screenshotted. */
async function look({ page }, { outDir, device }) {
  await openSection(page);
  const { world, body } = await getState(page);
  const { samples } = await playSampled(page, replayText('biome-1-d-roots-clear'));
  const moments = [];
  for (const { kind, rect } of sectionRects(world)) {
    const near = samples.findIndex((s) => gap(s.pos, body, rect) <= NEAR_TILES);
    if (near < 0) continue;
    const before = [...samples].reverse().find((s) => s.step <= samples[near].step - LOOK_AHEAD_STEPS) ?? samples[0];
    const [low, high] = viewBand(before);
    moments.push({ kind, rect, step: samples[near].step, inView: rect.bottom >= low && rect.top <= high, viewAt: [low, high] });
  }
  const lanterns = world.entities.lanterns.filter((l) => l.id.startsWith(`${SECTION}:`));
  for (const lantern of lanterns) {
    const near = samples.findIndex((s) => Math.abs(s.pos.x - lantern.base.x) < 1.5 && Math.abs(s.pos.y - lantern.base.y) < 1);
    const [low, high] = viewBand(samples[Math.max(near, 0)]);
    const inView = near >= 0 && lantern.base.y >= low && lantern.base.y <= high;
    moments.push({ kind: 'lantern', id: lantern.id, step: near < 0 ? 0 : samples[near].step, inView, viewAt: [low, high] });
  }
  moments.sort((a, b) => a.step - b.step);

  await openSection(page);
  const shots = [];
  const base = await page.evaluate((text) => {
    window.__climb.loadReplay(text);
    return window.__climb.getState().tick;
  }, replayText('biome-1-d-roots-clear'));
  for (const [i, moment] of moments.entries()) {
    await page.waitForFunction((tick) => window.__climb.getState().tick >= tick, base + moment.step, { polling: 'raf', timeout: 120_000 });
    shots.push(await shoot(page, outDir, `d-roots-look-${String(i).padStart(2, '0')}-${moment.kind}-${device}`));
  }
  const unseen = moments.filter((m) => !m.inView);
  return { screenshot: shots[0], shots, moments: moments.length, unseen, pass: unseen.length === 0 && moments.length > 0 };
}

export const dRootsScenarios = {
  'd-roots-clear': ({ page }, { outDir, device }) => replayAtGolden(page, 'biome-1-d-roots-clear', outDir, device),
  'd-roots-secrets': ({ page }, { outDir, device }) => replayAtGolden(page, 'biome-1-d-roots-secrets', outDir, device),
  'd-roots-look': look,
};
