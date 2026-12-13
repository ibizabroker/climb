import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { worldNamed } from '../game/worlds';
import { loadWorld, type WorldId } from '../level/worlds';
import { runEvents } from '../sim/events';
import { parseFrameRows } from '../sim/replay-frames';
import { stepRun } from '../sim/run';
import { NEW_CLIMB, startRun, type RunState } from '../sim/run-types';
import { DEFAULT_TUNING } from '../sim/tuning';
import { parseRecording } from '../store/recording';
import { chainSteps } from './contract';
import { arrives, followChain, newChain, type ChainRecorder } from './record';

const ROUTE: readonly WorldId[] = ['biome-1', 'biome-2', 'biome-3'];

/** Plays a route replay into the chain as the game would, from the biome's spawn to the step that finishes it. */
function climb(chain: ChainRecorder, id: WorldId) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${id}-clear.json`, 'utf8'), worldNamed);
  const world = loadWorld(id);
  let run: RunState = startRun(world, NEW_CLIMB);
  let deaths = 0;
  for (const frame of replay.frames) {
    const next = stepRun(run, frame, world, DEFAULT_TUNING);
    const events = runEvents(run, next, world);
    deaths += events.filter((event) => event.kind === 'died').length;
    chain.step(frame, next, events);
    run = next;
    if (run.finishedAt !== null) break;
  }
  if (run.finishedAt === null) throw new Error(`${id}-clear never finishes`);
  return { frames: replay.frames.slice(0, run.finishedAt), finishedAt: run.finishedAt, deaths, seeds: run.taken.filter(Boolean).length };
}

describe('a whole Normal run from the route replays', () => {
  it('chains the three biomes through two gates and claims each biome at its finish', () => {
    let chain = newChain('normal');
    const climbs = [];
    for (const [index, id] of ROUTE.entries()) {
      if (index > 0) {
        // Each gate reloads the page: the next biome follows only what storage kept.
        const stored = parseRecording(JSON.stringify({ version: 1, ...chain.recording(climbs[index - 1]?.finishedAt ?? 0) }));
        expect(stored && arrives(stored, id, 'normal')).toBe(true);
        if (stored) chain = followChain(stored, 'gate', id);
      }
      climbs.push(climb(chain, id));
    }

    const upload = chain.upload([climbs[0]?.finishedAt ?? 0, climbs[1]?.finishedAt ?? 0, climbs[2]?.finishedAt ?? 0]);
    expect(upload?.claimed).toEqual({
      splits: climbs.map(({ finishedAt }) => finishedAt),
      deaths: climbs.reduce((sum, { deaths }) => sum + deaths, 0),
      collectibles: climbs.reduce((sum, { seeds }) => sum + seeds, 0),
    });
    expect(upload?.chain.rest.map(({ link }) => link)).toEqual(['gate', 'gate']);
    const pieces = upload ? [upload.chain.first, ...upload.chain.rest.map(({ frames }) => frames)] : [];
    expect(pieces.map(parseFrameRows)).toEqual(climbs.map(({ frames }) => frames));
    expect(upload && chainSteps(upload.chain)).toBe(climbs.reduce((sum, { finishedAt }) => sum + finishedAt, 0));
  });
});
