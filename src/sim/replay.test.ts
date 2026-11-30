import { describe, expect, it } from 'vitest';
import { playReplay, recordReplay } from './replay';
import { stepRun } from './run';
import { HARDCORE_START, NEW_CLIMB, startRun, type RunStart, type RunState } from './run-types';
import { PIT, script, TOWER } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME, type InputFrame } from './types';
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
    const recorder = recordReplay('a world', NEW_CLIMB, tuning);
    let run: RunState = startRun(world, NEW_CLIMB);
    for (const frame of frames) {
      recorder.push(frame);
      run = stepRun(run, frame, world, tuning);
    }
    return { player: run.player, run, replay: recorder.finish() };
  }

  it('moves in the fuzz run, so the comparison below is not trivial', () => {
    const { player } = liveRun();
    expect(player.pos).not.toEqual(world.spawn);
  });

  it('ends a recorded 10-second run at the same position, to the bit', () => {
    const { player, run, replay } = liveRun();
    const trace = playReplay(replay, world);
    const last = trace[STEPS - 1];
    expect(trace).toHaveLength(STEPS);
    expect(Object.is(last?.player.pos.x, player.pos.x)).toBe(true);
    expect(Object.is(last?.player.pos.y, player.pos.y)).toBe(true);
    expect(last).toEqual(run);
  });

  it('replays with the recorded tuning, not the current one', () => {
    const tuned = { ...DEFAULT_TUNING, gravity: 30, runSpeed: 11 };
    const { run, replay } = liveRun(tuned);
    expect(playReplay(replay, world).at(-1)).toEqual(run);
  });

  it('survives a JSON round trip', () => {
    const { run, replay } = liveRun();
    const revived = JSON.parse(JSON.stringify(replay)) as typeof replay;
    expect(playReplay(revived, world).at(-1)).toEqual(run);
  });

  it('keeps the tuning it started with when the live tuning is edited', () => {
    const edited = { ...DEFAULT_TUNING };
    const recorder = recordReplay('a world', NEW_CLIMB, edited);
    (edited as { gravity: number }).gravity = 1;
    expect(recorder.finish().tuning.gravity).toBe(DEFAULT_TUNING.gravity);
  });
});

describe('a replay that dies', () => {
  const frames = script({ steps: 60, move: 1 }, { steps: 400 }, { steps: 30, jump: true }, { steps: 10 });

  it.each([
    ['normal', NEW_CLIMB],
    ['hardcore', HARDCORE_START],
  ] satisfies [string, RunStart][])('plays through the death and the respawn of a %s run, the same every time', (_, start) => {
    const replay = { world: 'pit', tuning: DEFAULT_TUNING, start, frames };
    const trace = playReplay(replay, PIT);
    const died = trace.findIndex((run) => run.phase.kind === 'dying');
    expect(died).toBeGreaterThan(0);
    expect(trace[died + 48]?.phase).toEqual({ kind: 'arriving', steps: 0 });
    expect(trace.at(-1)?.phase.kind).toBe('playing');
    expect(trace.at(-1)?.player.pos.y).toBeGreaterThan(PIT.spawn.y);
    expect(playReplay(replay, PIT)).toEqual(trace);
  });

  it('starts where its start says', () => {
    const at = { x: 20, y: 1 };
    const [first] = playReplay({ world: 'pit', tuning: DEFAULT_TUNING, start: { ...NEW_CLIMB, spawn: at }, frames: [IDLE_FRAME] }, PIT);
    expect(first?.player).toMatchObject({ pos: at, mode: { kind: 'grounded' } });
  });
});
