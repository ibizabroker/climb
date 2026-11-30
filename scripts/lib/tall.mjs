import { readFileSync } from 'node:fs';
import { getState, shoot } from './movement.mjs';

const FRAME_MS = 1000 / 60;
const CLOCK_START = Date.UTC(2026, 0, 1);
const COPY_HEIGHT = 250;
/** The resting screens of a test-tower climb, in metres climbed, from `docs/art/style-guide.md`. Below the top copy the next copy's floor caps the tower, so its last hold is out of reach. */
const HOLDS = [0, 113, 179, 224, 248];
const CAPPED_HOLDS = HOLDS.slice(0, -1);
const CLEAR = readFileSync(new URL('../replays/test-tower-clear.json', import.meta.url), 'utf8');

/**
 * Runs in the page before the game. It seeds Math.random, so spore puffs land the same on every run, and tallies the
 * bytes the page hands to WebGL for textures, buffers and renderbuffers, as `window.__glMemory()`.
 */
export function TALL_PROBE() {
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gl = WebGL2RenderingContext;
  const texel = { [gl.R8]: 1, [gl.RG8]: 2, [gl.RGB8]: 4, [gl.RGBA8]: 4, [gl.SRGB8_ALPHA8]: 4, [gl.R16F]: 2, [gl.RGBA16F]: 8, [gl.RGBA32F]: 16, [gl.DEPTH_COMPONENT24]: 4, [gl.DEPTH24_STENCIL8]: 4, [gl.DEPTH_COMPONENT16]: 2 };
  const sized = { [gl.RED]: 1, [gl.RGB]: 4, [gl.RGBA]: 4, [gl.LUMINANCE]: 1 };
  const owned = { texture: new Map(), buffer: new Map(), renderbuffer: new Map() };
  const sizes = new Map();
  const bound = { texture: new Map(), buffer: new Map(), renderbuffer: null };
  let unit = 0;
  const proto = gl.prototype;
  const wrap = (name, after) => {
    const original = proto[name];
    proto[name] = function (...args) {
      const result = original.apply(this, args);
      after(args);
      return result;
    };
  };
  const textureOf = (target) => bound.texture.get(`${unit}:${target}`);
  const addTexture = (target, level, bytes, width, height) => {
    const texture = textureOf(target);
    if (!texture) return;
    owned.texture.set(texture, (level === 0 ? 0 : owned.texture.get(texture) ?? 0) + bytes);
    if (level === 0) sizes.set(texture, [width, height]);
  };
  wrap('activeTexture', ([u]) => (unit = u));
  wrap('bindTexture', ([target, texture]) => bound.texture.set(`${unit}:${target}`, texture));
  wrap('texStorage2D', ([target, levels, format, width, height]) => {
    let bytes = 0;
    for (let l = 0; l < levels; l++) bytes += Math.max(1, width >> l) * Math.max(1, height >> l) * (texel[format] ?? 4);
    addTexture(target, 0, bytes, width, height);
  });
  wrap('texImage2D', (args) => {
    const [target, level, format] = args;
    const source = args.length === 6 ? args[5] : null;
    const width = source ? source.width ?? source.videoWidth : args[3];
    const height = source ? source.height ?? source.videoHeight : args[4];
    addTexture(target, level, width * height * (texel[format] ?? sized[format] ?? 4), width, height);
  });
  wrap('generateMipmap', ([target]) => {
    const texture = textureOf(target);
    if (texture) owned.texture.set(texture, Math.round((owned.texture.get(texture) ?? 0) * (4 / 3)));
  });
  wrap('deleteTexture', ([texture]) => owned.texture.delete(texture));
  wrap('bindBuffer', ([target, buffer]) => bound.buffer.set(target, buffer));
  wrap('bufferData', ([target, data]) => {
    const buffer = bound.buffer.get(target);
    if (buffer) owned.buffer.set(buffer, typeof data === 'number' ? data : data.byteLength);
  });
  wrap('deleteBuffer', ([buffer]) => owned.buffer.delete(buffer));
  wrap('bindRenderbuffer', ([, renderbuffer]) => (bound.renderbuffer = renderbuffer));
  const storage = ([, format, width, height]) => bound.renderbuffer && owned.renderbuffer.set(bound.renderbuffer, width * height * (texel[format] ?? 4));
  wrap('renderbufferStorage', storage);
  wrap('renderbufferStorageMultisample', ([target, samples, format, width, height]) => storage([target, format, width * Math.max(1, samples), height]));
  wrap('deleteRenderbuffer', ([renderbuffer]) => owned.renderbuffer.delete(renderbuffer));
  const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);
  window.__glMemory = () => ({
    textureBytes: sum(owned.texture),
    bufferBytes: sum(owned.buffer),
    renderbufferBytes: sum(owned.renderbuffer),
    textures: [...owned.texture.keys()].map((t) => ({ size: sizes.get(t), bytes: owned.texture.get(t) })).sort((a, b) => b.bytes - a.bytes),
  });
}

const sample = (page) =>
  page.evaluate(() => {
    const s = window.__climb.getState();
    return { step: s.replay.step, mode: s.replay.mode, meter: s.meter.height, grounded: s.player.mode.kind === 'grounded', cameraY: s.camera.y, drawCalls: s.drawCalls, triangles: s.triangles };
  });

/**
 * Plays the tower's clear replay from copy `copy` of the level and stops on a frozen clock at each resting screen: the
 * first frame Umbo stands at or above the hold's height. The same build always takes the same pixels there.
 */
async function climbCopy(page, outDir, prefix, copy, holds) {
  const replay = JSON.parse(CLEAR);
  replay.spawn.y += copy * COPY_HEIGHT;
  await page.evaluate((json) => window.__climb.loadReplay(json), JSON.stringify(replay));
  const shots = [];
  for (const hold of holds) {
    const target = copy * COPY_HEIGHT + hold;
    await page.clock.runFor(FRAME_MS);
    let state = await sample(page);
    while (hold > 0 && !(state.grounded && state.meter >= target)) {
      if (state.mode !== 'playing') throw new Error(`holds: the replay ended below ${target} m`);
      await page.clock.runFor(state.meter < target - 20 ? FRAME_MS * 8 : FRAME_MS);
      state = await sample(page);
    }
    const screenshot = await shoot(page, outDir, `${prefix}-${String(target).padStart(3, '0')}m`);
    shots.push({ hold: target, screenshot, ...state });
  }
  return shots;
}

/** Screenshots the resting screens of every tower copy in the world, with draw calls, triangles and GL memory. */
async function holds({ page }, { outDir, device }) {
  // The paused clock starts performance.now at the real milliseconds between Playwright's install and pauseAt calls,
  // which vary by run, and it fires animation frames on multiples of 16 of that clock. Rebased so the next frame reads
  // 1000, every run draws its frames at the same times; that first frame is one long gap the loop drops.
  const toFrame = await page.evaluate(() => {
    const now = performance.now.bind(performance);
    const frame = now() + 16 - (now() % 16);
    performance.now = () => now() - frame + 1000;
    return frame - now();
  });
  await page.clock.runFor(toFrame);
  const { world, parseMs, quality } = await getState(page);
  const worldId = new URL(page.url()).searchParams.get('world') ?? 'test-tower';
  const copies = Math.max(1, Math.floor(world.height / COPY_HEIGHT));
  const shots = [];
  for (let copy = 0; copy < copies; copy++) {
    shots.push(...(await climbCopy(page, outDir, `${worldId}-${quality}-${device}`, copy, copy === copies - 1 ? HOLDS : CAPPED_HOLDS)));
  }
  const memory = await page.evaluate(() => window.__glMemory());
  return { world: worldId, height: world.height, quality, parseMs, memory: { ...memory, textures: memory.textures.slice(0, 8) }, shots, pass: shots.length === copies * HOLDS.length - (copies - 1) };
}
holds.clock = { time: CLOCK_START, paused: true };
holds.initScript = TALL_PROBE;

export const tallScenarios = { holds };
