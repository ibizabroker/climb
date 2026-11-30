import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { PLAYER_BODY, stepPlayer } from '../sim/player';
import { playReplay } from '../sim/replay';
import { TOWER } from '../sim/testkit';
import { IDLE_FRAME, STEP_HZ } from '../sim/types';
import { cameraView, followCamera, type CameraState } from './camera';

const load = (name: string) => parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), () => TOWER).replay;
const play = (name: string) => playReplay(load(name), TOWER).map((run) => run.player);

describe('the committed tower replays', () => {
  const clearReplay = load('test-tower-clear');
  const clear = playReplay(clearReplay, TOWER).map((run) => run.player);

  it('climb from spawn to the top row without dying', () => {
    expect(clear.some((p) => p.mode.kind === 'dead')).toBe(false);
    const last = clear.at(-1)!;
    expect(last.mode.kind).toBe('grounded');
    expect(last.pos.y).toBe(TOWER.height);
  });

  it('take a human-scale climb', () => {
    const seconds = clear.length / STEP_HZ;
    expect(seconds).toBeGreaterThan(45);
    expect(seconds).toBeLessThan(240);
  });

  it('stop the moment the player steps off the stair top and the shaft top', () => {
    for (const [name, top] of [['test-tower-stairs-edge', 69], ['test-tower-shaft-edge', 169]] as const) {
      const last = play(name).at(-1)!;
      expect(last.mode).toMatchObject({ kind: 'airborne', fallFrom: top });
    }
  });

  it('kill the fall off the shaft top that brushes the shaft wall once, 20 tiles down', () => {
    const edge = load('test-tower-shaft-edge');
    let player = playReplay(edge, TOWER).at(-1)!.player;
    const brushBelow = player.pos.y - 20;
    let slideSteps = 0;
    for (let step = 0; step < 10 * STEP_HZ && player.mode.kind !== 'grounded' && player.mode.kind !== 'dead'; step++) {
      const move = slideSteps === 0 && player.pos.y < brushBelow ? -1 : 0;
      player = stepPlayer(player, { ...IDLE_FRAME, move, jumpHeld: false, jumpPressed: false }, TOWER, edge.tuning);
      if (player.mode.kind === 'wallSlide') slideSteps++;
    }
    expect(slideSteps).toBe(1);
    expect(player.mode.kind).toBe('dead');
  });

  it('climb the corner band alone, from standing on the shaft top', () => {
    const corner = play('test-tower-corner');
    expect(corner.some((p) => p.mode.kind === 'dead')).toBe(false);
    expect([corner.at(-1)?.mode.kind, corner.at(-1)?.pos.y]).toEqual(['grounded', TOWER.height]);
  });

  it('fall off the shaft top, die once, respawn at the spawn, and climb 20 tiles again', () => {
    const runs = playReplay(load('test-tower-death'), TOWER);
    const died = runs.findIndex((run) => run.phase.kind === 'dying');
    expect(runs[died - 1]!.player.mode).toMatchObject({ kind: 'airborne', fallFrom: 169 });
    expect(runs.filter((run) => run.phase.kind === 'dying' && run.phase.steps === 0)).toHaveLength(1);
    expect(runs[died + 48]!.player.pos).toEqual(TOWER.spawn);
    const last = runs.at(-1)!;
    expect(last.player).toMatchObject({ mode: { kind: 'grounded' }, vel: { x: 0, y: 0 } });
    expect(last.player.pos.y - TOWER.spawn.y).toBeGreaterThanOrEqual(20);
    expect(last.phase.kind).toBe('playing');
  });

  for (const visibleHeight of [32, 42]) {
    it(`keep the player inside a ${visibleHeight} tile view the whole way`, () => {
      const view = cameraView(visibleHeight, TOWER.height, clearReplay.tuning);
      let camera: CameraState = { y: view.minY };
      let worst = Infinity;
      for (const player of clear) {
        camera = followCamera(camera, player, view);
        const bottom = camera.y - visibleHeight / 2;
        const top = camera.y + visibleHeight / 2;
        worst = Math.min(worst, player.pos.y - bottom, top - (player.pos.y + PLAYER_BODY.height));
      }
      expect(worst).toBeGreaterThan(0);
    });
  }
});
