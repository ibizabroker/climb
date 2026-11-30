import { describe, expect, it } from 'vitest';
import { spawnPlayer, stepPlayer } from './player';
import { playReplay, recordReplay } from './replay';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME, type InputFrame } from './types';
import { TOWER } from './testkit';
import { TEST_ROOM } from './world';

const STEPS = 1200;

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fuzzFrames(seed: number, count: number): InputFrame[] {
  const random = rng(seed);
  const frames: InputFrame[] = [];
  let move: -1 | 0 | 1 = 0;
  let held = false;
  for (let i = 0; i < count; i++) {
    if (random() < 0.05) move = (Math.floor(random() * 3) - 1) as -1 | 0 | 1;
    const wasHeld = held;
    if (random() < 0.08) held = !held;
    frames.push({ ...IDLE_FRAME, move, jumpHeld: held, jumpPressed: held && !wasHeld });
  }
  return frames;
}

describe.each([
  ['the test room', TEST_ROOM],
  ['the test tower', TOWER],
])('replay in %s', (_, world) => {
  const frames = fuzzFrames(42, STEPS);

  function liveRun(tuning = DEFAULT_TUNING) {
    const recorder = recordReplay(world, tuning);
    let player = spawnPlayer(world);
    for (const frame of frames) {
      recorder.push(frame);
      player = stepPlayer(player, frame, world, tuning);
    }
    return { player, replay: recorder.finish() };
  }

  it('moves in the fuzz run, so the comparison below is not trivial', () => {
    const { player } = liveRun();
    expect(player.pos).not.toEqual(world.spawn);
  });

  it('ends a recorded 10-second run at the same position, to the bit', () => {
    const { player, replay } = liveRun();
    const trace = playReplay(replay, world);
    const last = trace[STEPS - 1];
    expect(trace).toHaveLength(STEPS);
    expect(Object.is(last?.pos.x, player.pos.x)).toBe(true);
    expect(Object.is(last?.pos.y, player.pos.y)).toBe(true);
    expect(last).toEqual(player);
  });

  it('replays with the recorded tuning, not the current one', () => {
    const tuned = { ...DEFAULT_TUNING, gravity: 30, runSpeed: 11 };
    const { player, replay } = liveRun(tuned);
    expect(playReplay(replay, world).at(-1)).toEqual(player);
  });

  it('survives a JSON round trip', () => {
    const { player, replay } = liveRun();
    const revived = JSON.parse(JSON.stringify(replay)) as typeof replay;
    expect(playReplay(revived, world).at(-1)).toEqual(player);
  });

  it('keeps the tuning it started with when the live tuning is edited', () => {
    const edited = { ...DEFAULT_TUNING };
    const recorder = recordReplay(world, edited);
    (edited as { gravity: number }).gravity = 1;
    expect(recorder.finish().tuning.gravity).toBe(DEFAULT_TUNING.gravity);
  });
});
