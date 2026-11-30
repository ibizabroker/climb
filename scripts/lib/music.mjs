import { scriptInput, shoot, waitFor } from './movement.mjs';

const MAX_VOICES = 16;
/** The score fades in over 4 seconds; sampling starts after it. */
const FADE_IN_MS = 5000;
const LISTEN_MS = 20_000;
const MUSIC_RMS = 0.005;
const AMBIENCE_RMS = 0.0005;

const readAudio = (page) => page.evaluate(() => window.__climb.audio());
const appState = (page) => page.evaluate(() => window.__climb.getState().app);

async function press(page, key, holdMs = 40) {
  await page.keyboard.down(key);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up(key);
  await page.waitForTimeout(80);
}

/** A real gesture so the browser grants user activation: a key nothing binds, or a touch on the sky above the column's controls. */
async function unlock(page, device) {
  if (device === 'desktop') await page.keyboard.press('KeyM');
  else await page.touchscreen.tap(page.viewportSize().width / 2, 40);
  await waitFor(page, () => window.__climb.audio().state === 'running');
}

/** Samples `audio()` every frame inside the page until `until` settles, and returns the extremes. */
async function listenUntil(page, until) {
  await page.evaluate(() => {
    const seen = { frames: 0, minRms: Infinity, maxRms: 0, maxVoices: 0, minDuck: 1, keys: [] };
    let listening = true;
    const sample = () => {
      const { rms, voices, duck, music } = window.__climb.audio();
      seen.frames++;
      seen.minRms = Math.min(seen.minRms, rms);
      seen.maxRms = Math.max(seen.maxRms, rms);
      seen.maxVoices = Math.max(seen.maxVoices, voices);
      seen.minDuck = Math.min(seen.minDuck, duck);
      if (seen.keys.at(-1) !== music) seen.keys.push(music);
      if (listening) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    window.__climbListened = () => {
      listening = false;
      return seen;
    };
  });
  const result = await until;
  return { result, seen: await page.evaluate(() => window.__climbListened()) };
}

const listen = async (page, ms) => (await listenUntil(page, page.waitForTimeout(ms))).seen;

/** Puts Umbo on a Biome 1 ledge at height `y` through a replay of idle frames, which `loadReplay` checks like any file. */
async function placeAt(page, y) {
  await page.evaluate((y) => {
    const { tuning } = window.__climb.getState();
    const start = { mode: 'normal', checkpoint: null, powers: { dash: false }, taken: [], spawn: { x: 3.5, y } };
    window.__climb.loadReplay(JSON.stringify({ version: 2, world: 'biome-1', tuning, start, frames: [[600, 0, 0, 0, 0, 0]] }));
  }, y);
}

/** Feet on a left ledge of the Biome 1 placeholder in each music key's span. */
const BIOME_1_HEIGHTS = [
  { y: 7, key: 'floor' },
  { y: 199, key: 'climb' },
  { y: 601, key: 'gauntlet' },
  { y: 691, key: 'crown' },
];

async function openBiome1(page, port) {
  await page.goto(`http://localhost:${port}/?world=biome-1&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
}

async function musicClimb({ page }, { outDir, device }) {
  await unlock(page, device);
  await page.waitForTimeout(FADE_IN_MS);
  const before = await readAudio(page);
  const seen = await listen(page, LISTEN_MS);
  const after = await readAudio(page);
  const screenshot = await shoot(page, outDir, `music-climb-${device}`);
  const notes = after.notes - before.notes;
  return {
    screenshot,
    music: after.music,
    notes,
    seen,
    pass: after.music === 'climb' && seen.minRms > MUSIC_RMS && seen.maxVoices < MAX_VOICES && notes > 0,
  };
}

/** The title plays only the ambience; New Climb starts the score, pause keeps it, and Quit stops it. */
async function musicTitle({ page }, { outDir, device }) {
  await unlock(page, device);
  await page.waitForTimeout(3000);
  const onTitle = await readAudio(page);
  const titleSeen = await listen(page, 1000);
  await press(page, 'Space');
  await press(page, 'Space', 250);
  await waitFor(page, () => window.__climb.audio().music === 'climb');
  await page.waitForTimeout(3000);
  const climbing = await readAudio(page);
  await press(page, 'Escape');
  const paused = { app: await appState(page), ...(await readAudio(page)) };
  for (let i = 0; i < 3; i++) await press(page, 'ArrowDown');
  await press(page, 'Space');
  await page.waitForTimeout(500);
  const quit = { app: await appState(page), ...(await readAudio(page)) };
  const screenshot = await shoot(page, outDir, `music-title-${device}`);
  return {
    screenshot,
    title: { music: onTitle.music, notes: onTitle.notes, minRms: titleSeen.minRms },
    climbing: { music: climbing.music, notes: climbing.notes },
    paused: { app: paused.app, music: paused.music },
    quit: { app: quit.app, music: quit.music },
    pass:
      onTitle.music === null &&
      onTitle.notes === 0 &&
      titleSeen.minRms > AMBIENCE_RMS &&
      climbing.notes > 0 &&
      paused.app === 'paused' &&
      paused.music === 'climb' &&
      quit.app === 'title' &&
      quit.music === null,
  };
}
musicTitle.title = true;

/** Music at 0 from Settings: the bus reads 0 while the score keeps time and cues still sound. */
async function musicVolume({ page }, { outDir, device }) {
  await page.waitForTimeout(800);
  await press(page, 'ArrowDown');
  await press(page, 'Space');
  for (let i = 0; i < 10; i++) await press(page, 'ArrowLeft');
  const settings = await page.evaluate(() => window.__climb.getState().settings);
  await press(page, 'Escape');
  await press(page, 'ArrowUp');
  await press(page, 'Space');
  await press(page, 'Space', 250);
  await waitFor(page, () => window.__climb.audio().music === 'climb');
  const before = await readAudio(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'jump', down: true },
    { step: 20, button: 'jump', down: false },
  ]);
  await waitFor(page, (end) => window.__climb.getState().tick > end, base + 150);
  const after = await readAudio(page);
  const screenshot = await shoot(page, outDir, `music-volume-${device}`);
  const jumped = (after.cuesPlayed.jumped ?? 0) - (before.cuesPlayed.jumped ?? 0);
  return {
    screenshot,
    setting: settings.music,
    buses: after.buses,
    jumped,
    notes: after.notes,
    pass: settings.music === 0 && after.buses.music === 0 && after.buses.sfx > 0 && jumped === 1 && after.notes > 0,
  };
}
musicVolume.title = true;

async function musicSections({ page }, { outDir, device, port }) {
  await openBiome1(page, port);
  await unlock(page, device);
  const heard = [];
  for (const { y, key } of BIOME_1_HEIGHTS) {
    await placeAt(page, y);
    await page.waitForTimeout(800);
    const { music } = await readAudio(page);
    const { player } = await page.evaluate(() => window.__climb.getState());
    heard.push({ y: player.pos.y, expected: key, music, screenshot: await shoot(page, outDir, `music-key-${key}-${device}`) });
  }
  return { heard, pass: heard.every((h) => h.music === h.expected) };
}

export const musicScenarios = {
  'music-climb': musicClimb,
  'music-title': musicTitle,
  'music-volume': musicVolume,
  'music-sections': musicSections,
};
