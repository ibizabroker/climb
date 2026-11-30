import { getState, scriptInput, shoot, waitFor, waitForMode } from './movement.mjs';
import { HIDDEN_TAB_EMULATION } from './browser.mjs';
import { fuzzScript, towerScenarios } from './tower.mjs';

const STEP_HZ = 120;
const JUMPS = 5;
const JUMP_GAP_STEPS = 150;
const HIDDEN_MS = 5000;
const FUZZ_STEPS = 60 * STEP_HZ;
const MAX_VOICES = 16;
const AUDIBLE_RMS = 0.01;

const readAudio = (page) => page.evaluate(() => window.__climb.audio());

/**
 * A real gesture, so the browser grants user activation: a key nothing binds on desktop, and a touch on the sky at
 * the top of the column on phones, away from the touch controls.
 */
async function gesture(page, device) {
  if (device === 'desktop') {
    await page.keyboard.press('KeyM');
    return 'key';
  }
  const { width } = page.viewportSize();
  await page.touchscreen.tap(width / 2, 40);
  return 'tap';
}

async function unlock(page, device) {
  const via = await gesture(page, device);
  await waitFor(page, () => window.__climb.audio().state === 'running');
  return via;
}

/** Samples `audio()` on every frame inside the page, so a short cue's loudness is not missed between round trips. */
function startAudioTracking(page) {
  return page.evaluate(() => {
    const seen = { maxRms: 0, maxVoices: 0, states: [], frames: 0 };
    let tracking = true;
    const sample = () => {
      const { state, voices, rms } = window.__climb.audio();
      seen.frames++;
      seen.maxRms = Math.max(seen.maxRms, rms);
      seen.maxVoices = Math.max(seen.maxVoices, voices);
      if (seen.states.at(-1) !== state) seen.states.push(state);
      if (tracking) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    window.__climbAudioTracking = () => {
      tracking = false;
      return seen;
    };
  });
}

const stopAudioTracking = (page) => page.evaluate(() => window.__climbAudioTracking());

const countsSince = (before, after) =>
  Object.fromEntries(Object.entries(after).map(([kind, n]) => [kind, n - (before[kind] ?? 0)]));

async function audioSilent({ page }, { outDir }) {
  await page.waitForTimeout(1500);
  const audio = await readAudio(page);
  const screenshot = await shoot(page, outDir, 'audio-silent');
  return { screenshot, audio, pass: audio.state === 'none' || audio.state === 'suspended' };
}

async function audioUnlock({ page }, { outDir, device }) {
  const before = await readAudio(page);
  const via = await unlock(page, device);
  const unlocked = await readAudio(page);
  await startAudioTracking(page);
  const events = [];
  for (let i = 0; i < JUMPS; i++) {
    events.push({ step: i * JUMP_GAP_STEPS, button: 'jump', down: true });
    events.push({ step: i * JUMP_GAP_STEPS + 20, button: 'jump', down: false });
  }
  const base = await scriptInput(page, events);
  await waitFor(page, (end) => window.__climb.getState().tick > end, base + JUMPS * JUMP_GAP_STEPS);
  const seen = await stopAudioTracking(page);
  const after = await readAudio(page);
  const played = countsSince(unlocked.cuesPlayed, after.cuesPlayed);
  const screenshot = await shoot(page, outDir, `audio-unlock-${device}`);
  return {
    screenshot,
    via,
    stateBeforeGesture: before.state,
    state: after.state,
    played,
    maxRms: seen.maxRms,
    maxVoices: seen.maxVoices,
    pass:
      (before.state === 'none' || before.state === 'suspended') &&
      after.state === 'running' &&
      played.jumped === JUMPS &&
      played.landed === JUMPS &&
      seen.maxRms > AUDIBLE_RMS &&
      seen.maxVoices <= MAX_VOICES,
  };
}

async function audioHidden({ page }, { outDir, device }) {
  await unlock(page, device);
  await page.evaluate(() => window.__emu.hide());
  await page.waitForTimeout(HIDDEN_MS);
  const hidden = await readAudio(page);
  await page.evaluate(() => window.__emu.show());
  await waitFor(page, () => window.__climb.audio().state === 'running');
  const shown = await readAudio(page);
  const screenshot = await shoot(page, outDir, 'audio-hidden');
  return {
    screenshot,
    whileHidden: hidden.state,
    afterShown: shown.state,
    pass: hidden.state === 'suspended' && shown.state === 'running',
  };
}
audioHidden.initScript = HIDDEN_TAB_EMULATION;

async function audioFuzz({ page }, { outDir, device }) {
  await unlock(page, device);
  const { cuesPlayed: before } = await readAudio(page);
  await startAudioTracking(page);
  const base = await scriptInput(page, fuzzScript(42, FUZZ_STEPS));
  await page.waitForFunction((end) => window.__climb.getState().tick > end, base + FUZZ_STEPS, {
    polling: 'raf',
    timeout: 2 * FUZZ_STEPS * (1000 / STEP_HZ),
  });
  const seen = await stopAudioTracking(page);
  const after = await readAudio(page);
  const screenshot = await shoot(page, outDir, 'audio-fuzz');
  return {
    screenshot,
    frames: seen.frames,
    maxVoices: seen.maxVoices,
    maxRms: seen.maxRms,
    states: seen.states,
    played: countsSince(before, after.cuesPlayed),
    pass: seen.frames > 0 && seen.maxVoices <= MAX_VOICES && after.state === 'running',
  };
}

/** Runs a tower scenario with audio live, so its own pass proves that sound changes nothing in the simulation. */
const withAudio = (name) =>
  async function (session, options) {
    await unlock(session.page, options.device);
    const { cuesPlayed: before } = await readAudio(session.page);
    const result = await towerScenarios[name](session, options);
    const after = await readAudio(session.page);
    return { ...result, audioState: after.state, played: countsSince(before, after.cuesPlayed) };
  };

async function audioReplay(session, options) {
  const result = await withAudio('tower-replay')(session, options);
  const heard = (result.played.jumped ?? 0) > 0 && (result.played.landed ?? 0) > 0;
  return { ...result, pass: result.pass && heard && result.audioState === 'running' };
}

async function audioDeath(session, options) {
  const result = await withAudio('fall-death')(session, options);
  const heard = result.played.died === 1 && result.played.respawned === 1;
  return { ...result, pass: result.pass && heard && result.audioState === 'running' };
}

/** What the slide hiss adds over the ambience; the hiss alone measured about 0.008. */
const QUIET_RMS = 0.003;
const SETTLE_MS = 3000;

/** Keeps the page's AudioContext reachable so a scenario can suspend and resume it like an iOS interruption. */
const CAPTURE_CONTEXT = `(() => {
  const Native = window.AudioContext || window.webkitAudioContext;
  if (!Native) return;
  const Wrapped = class extends Native {
    constructor(...args) {
      super(...args);
      window.__ctx = this;
    }
  };
  window.AudioContext = Wrapped;
  window.webkitAudioContext = Wrapped;
})();`;

async function slideOnLeftWall(page) {
  await page.keyboard.down('ArrowLeft');
  await waitFor(page, () => {
    const { pos, vel } = window.__climb.getState().player;
    return vel.x === 0 && pos.x < 2;
  });
  await page.keyboard.down('Space');
  await waitForMode(page, 'wallSlide');
  await waitFor(page, () => window.__climb.audio().voices === 1);
}

async function audioInterruptedSlide({ page }, { outDir, device }) {
  await unlock(page, device);
  await page.waitForTimeout(SETTLE_MS);
  const { rms: ambient } = await readAudio(page);
  await slideOnLeftWall(page);
  const sliding = await readAudio(page);
  await page.evaluate(() => window.__ctx.suspend());
  await waitFor(page, () => window.__climb.audio().state === 'suspended');
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowLeft');
  await waitForMode(page, 'grounded');
  await page.evaluate(() => window.__ctx.resume());
  await waitFor(page, () => window.__climb.audio().state === 'running');
  await page.waitForTimeout(SETTLE_MS);
  const after = await readAudio(page);
  const screenshot = await shoot(page, outDir, `audio-interrupted-slide-${device}`);
  return {
    screenshot,
    voicesWhileSliding: sliding.voices,
    voicesAfter: after.voices,
    ambientRms: ambient,
    rmsAfter: after.rms,
    pass: sliding.voices === 1 && after.voices === 0 && after.rms < ambient + QUIET_RMS,
  };
}
/** Music at 0, so what remains after the slide is the ambience the scenario measured before it. */
audioInterruptedSlide.initScript = `${CAPTURE_CONTEXT}\nlocalStorage.setItem('climb.settings.v1', JSON.stringify({ music: 0 }));`;

async function audioPlacedMidAir({ page }, { outDir, device }) {
  await unlock(page, device);
  const { tuning, world } = await getState(page);
  await page.keyboard.down('Space');
  await waitFor(page, () => window.__climb.getState().player.vel.y < -3);
  await page.keyboard.up('Space');
  const { cuesPlayed: before } = await readAudio(page);
  await page.evaluate(
    ({ tuning, spawn }) => window.__climb.loadReplay(JSON.stringify({ tuning, spawn, frames: [] })),
    { tuning, spawn: world.spawn },
  );
  await page.waitForTimeout(300);
  const after = await readAudio(page);
  const played = countsSince(before, after.cuesPlayed);
  const screenshot = await shoot(page, outDir, `audio-placed-mid-air-${device}`);
  return { screenshot, played, pass: (played.landed ?? 0) === 0 };
}

export const audioScenarios = {
  'audio-interrupted-slide': audioInterruptedSlide,
  'audio-placed-mid-air': audioPlacedMidAir,
  'audio-silent': audioSilent,
  'audio-unlock': audioUnlock,
  'audio-hidden': audioHidden,
  'audio-fuzz': audioFuzz,
  'audio-replay': audioReplay,
  'audio-death': audioDeath,
};
