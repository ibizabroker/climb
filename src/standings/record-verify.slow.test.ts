import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { worldNamed } from '../game/worlds';
import { loadWorld, type WorldId } from '../level/worlds';
import { runEvents } from '../sim/events';
import { respawned, stepRun } from '../sim/run';
import { GAMER_START, NEW_CLIMB, startRun, type RunState } from '../sim/run-types';
import { DEFAULT_TUNING } from '../sim/tuning';
import type { InputFrame } from '../sim/types';
import { parseSave, saveOf } from '../store/save';
import { parseRecording } from '../store/recording';
import { arrives, followChain, newChain, saveLink, type ChainRecorder } from './record';
import { verdictOf } from './verify';

const framesOf = (id: string) => parseReplay(readFileSync(`scripts/replays/${id}.json`, 'utf8'), worldNamed).replay.frames;
const store = (chain: ChainRecorder, steps: number) => parseRecording(JSON.stringify({ version: 1, ...chain.recording(steps) }))!;
const RIGHT: InputFrame = { move: 1, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };

function play(chain: ChainRecorder, id: WorldId, run: RunState, frames: readonly InputFrame[]): RunState {
  const world = loadWorld(id);
  for (const frame of frames) {
    const next = stepRun(run, frame, world, DEFAULT_TUNING);
    chain.step(frame, next, runEvents(run, next, world));
    run = next;
    if (run.finishedAt !== null) break;
  }
  return run;
}

/** Climbs `ids` on their route replays through the gates, after `chain`'s own start. */
function climb(chain: ChainRecorder, mode: 'normal' | 'gamer', ids: WorldId[], suffix: string) {
  const splits: number[] = [];
  for (const [i, id] of ids.entries()) {
    if (i > 0) {
      const stored = store(chain, splits[i - 1]!);
      expect(arrives(stored, id, mode)).toBe(true);
      chain = followChain(stored, 'gate', id);
    }
    const run = play(chain, id, startRun(loadWorld(id), mode === 'gamer' ? GAMER_START : NEW_CLIMB), framesOf(`${id}-${suffix}`));
    splits.push(run.finishedAt!);
  }
  return { chain, splits };
}

it('a whole Normal chain verifies to the score it claims', () => {
  const { chain, splits } = climb(newChain('normal'), 'normal', ['biome-1', 'biome-2', 'biome-3'], 'clear');
  const upload = chain.upload([splits[0]!, splits[1]!, splits[2]!])!;
  expect(verdictOf(upload.chain)).toEqual({ ok: true, score: upload.claimed });
});

it('a chain with a Continue from a lantern save and a Restart is a chain the verifier follows', () => {
  const world = loadWorld('biome-1');
  const chain = newChain('normal');
  let run = play(chain, 'biome-1', startRun(world, NEW_CLIMB), framesOf('biome-1-clear').slice(0, 200));
  const save = saveOf(run, world, 'biome-1', 0)!;
  const stored = store(chain, save.steps);
  expect(saveLink(stored, 'biome-1', save.steps)).toBe('continue');
  const resumed = followChain(stored, 'continue', 'biome-1');
  run = play(resumed, 'biome-1', startRun(world, parseSave(JSON.stringify(save), world, 'biome-1')!.start), Array(90).fill(RIGHT));
  resumed.restart();
  play(resumed, 'biome-1', respawned(run, world), Array(30).fill(RIGHT));
  expect(verdictOf(resumed.recording(0)!.chain)).toEqual({ ok: false, reason: 'unfinished' });
});

it('a Gamer chain begun again by a Restart in Biome 1 is a chain the verifier follows', () => {
  const start = newChain('gamer');
  play(start, 'biome-1', startRun(loadWorld('biome-1'), GAMER_START), Array(120).fill(RIGHT));
  start.restart();
  const { chain } = climb(start, 'gamer', ['biome-1', 'biome-2'], 'gamer');
  expect(chain.recording(0)!.chain.rest.map(({ link }) => link)).toEqual(['gate']);
  expect(verdictOf(chain.recording(0)!.chain)).toEqual({ ok: false, reason: 'unfinished' });
});
