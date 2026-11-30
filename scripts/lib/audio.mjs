import { scriptInput, shoot, waitFor } from './movement.mjs';
import { HIDDEN_TAB_EMULATION } from './browser.mjs';

const JUMPS = 5;
const JUMP_GAP_STEPS = 150;
const HIDDEN_MS = 5000;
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

export const audioScenarios = {
  'audio-silent': audioSilent,
  'audio-unlock': audioUnlock,
  'audio-hidden': audioHidden,
};
