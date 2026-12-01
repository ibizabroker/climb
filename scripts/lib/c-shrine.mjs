import { readFileSync } from 'node:fs';
import { getState, shoot } from './movement.mjs';

const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');
const GOLDENS = JSON.parse(replayText('goldens'));
const SECTION_TOP = 400;
/** The thorns between these heights around the feet at a moment are the ones the player must see then. */
const THORNS_BELOW = 4;
const THORNS_ABOVE = 8;

const openSection = async (page) => {
  const url = new URL(page.url());
  url.searchParams.set('world', 'biome-1');
  url.searchParams.set('start', 'c-shrine:0');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
};

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

/**
 * Loads a replay and samples every frame until it ends. A moment is the first frame of the run, a lit lantern, the
 * unlock, or a dash starting, each with the camera's view and every thorn bed that view must hold then.
 */
function playWatching(page, text) {
  return page.evaluate(
    ({ json, below, above }) =>
      new Promise((resolve) => {
        const moments = [];
        let last = null;
        const inView = (state, bottom, top) => {
          const half = state.viewport.visibleHeight / 2;
          return bottom >= state.camera.y - half && top <= state.camera.y + half;
        };
        const band = (rect, feet) => [Math.max(rect.bottom, feet - below), Math.min(rect.top, feet + above)];
        const moment = (kind, state) => {
          const feet = state.player.pos.y;
          const thorns = state.world.entities.hazards
            .map(({ rect }) => rect)
            .filter((rect) => rect.top >= feet - below && rect.bottom <= feet + above);
          moments.push({ kind, tick: state.tick, pos: state.player.pos, camera: state.camera.y, thorns: thorns.length, hidden: thorns.filter((r) => !inView(state, ...band(r, feet))) });
          window.__shrineMoments = moments.length;
        };
        window.__shrineDone = false;
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          if (!last) moment('start', state);
          else {
            if (state.run.lit > last.run.lit) moment('lantern', state);
            if (state.run.powers.dash && !last.run.powers.dash) moment('unlock', state);
            if (state.player.mode.kind === 'dash' && last.player.mode.kind !== 'dash') moment('dash', state);
          }
          last = state;
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else {
            window.__shrineDone = true;
            resolve({ moments, state });
          }
        };
        requestAnimationFrame(sample);
      }),
    { json: text, below: THORNS_BELOW, above: THORNS_ABOVE },
  );
}

/** Screenshots each moment while the replay plays, a frame or two after it, since a round trip sits between. */
async function shootMoments(page, outDir, prefix) {
  const shots = [];
  for (let n = 1; ; n++) {
    const next = await page.waitForFunction(
      (count) => ((window.__shrineMoments ?? 0) >= count ? 'moment' : window.__shrineDone && 'done'),
      n,
      { polling: 'raf', timeout: 180_000 },
    );
    if ((await next.jsonValue()) === 'done') return shots;
    shots.push(await shoot(page, outDir, `${prefix}-${String(n).padStart(2, '0')}`));
  }
}

const sectionReplay = (kind) => async ({ page }, { outDir, device }) => {
  const name = `biome-1-c-shrine-${kind}`;
  await openSection(page);
  const started = (await getState(page)).run;
  const done = playWatching(page, replayText(name));
  const shots = kind === 'clear' ? await shootMoments(page, outDir, `c-shrine-moment-${device}`) : [];
  const { moments, state } = await done;
  const screenshot = await shoot(page, outDir, `c-shrine-${kind}-${device}`);
  const { pos, vel, mode } = state.player;
  const end = { x: floatBits(pos.x), y: floatBits(pos.y), vx: floatBits(vel.x), vy: floatBits(vel.y), mode: mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== GOLDENS[name][key]);
  const hidden = moments.filter((m) => m.hidden.length > 0);
  const seeds = state.run.seeds;
  const seedsWanted = kind === 'secrets' ? 2 : 0;
  return {
    screenshot,
    shots,
    startedAt: started.checkpoint,
    end: { pos, mode: mode.kind },
    drift,
    dash: state.run.powers.dash,
    seeds,
    moments: moments.map(({ kind: k, tick, pos: p, thorns, hidden: h }) => ({ kind: k, tick, at: [p.x, p.y], thorns, hidden: h.length })),
    pass: started.checkpoint === 'c-shrine:0' && drift.length === 0 && pos.y === SECTION_TOP && state.run.powers.dash && seeds >= seedsWanted && hidden.length === 0,
  };
};

export const shrineScenarios = { 'c-shrine-clear': sectionReplay('clear'), 'c-shrine-secrets': sectionReplay('secrets') };
