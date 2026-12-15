// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Film } from '../films/films';
import { createFilmPlayer, type FilmAfter, type FilmPlayer } from './film';

const DURATION = 33;
const source = { src: '/films/b.mp4', type: 'video/mp4' };
const film: Film = { sources: { tall: source, wide: source }, replacesScene: true, lockedFirstTime: true };

let root: HTMLElement;
let player: FilmPlayer;
/** Where each video's picture stands, since the test DOM decodes no film. */
const at = new WeakMap<HTMLMediaElement, number>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(DURATION);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(function (this: HTMLMediaElement) {
    return at.get(this) ?? 0;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation(function (this: HTMLMediaElement, time: number) {
    at.set(this, time);
    queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
  root = document.createElement('div');
  document.body.append(root);
  player = createFilmPlayer(root);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  root.remove();
});

const overlay = (): HTMLElement => root.querySelector<HTMLElement>('.film')!;
const video = (): HTMLVideoElement | null => overlay().querySelector('video');

/** Plays the film once it can play, ends it the way `finish` does, and lets every fade run out. */
async function run(after: FilmAfter, finish: () => void): Promise<string> {
  const end = player.play('biome3-end', film, { after, fromBlack: false, volume: 1 });
  video()?.dispatchEvent(new Event('canplay'));
  await vi.advanceTimersByTimeAsync(1000);
  finish();
  await vi.advanceTimersByTimeAsync(3000);
  return end;
}

describe('a film that ends still', () => {
  it('keeps its last picture on screen until it is cleared', async () => {
    const end = await run('still', () => {
      at.set(video()!, DURATION);
      video()!.dispatchEvent(new Event('ended'));
    });
    expect(end).toBe('ended');
    expect(overlay().hidden).toBe(false);
    expect(video()!.currentTime).toBe(DURATION);
    expect(video()!.style.opacity).toBe('1');

    player.clear();
    expect(overlay().hidden).toBe(true);
    expect(video()).toBeNull();
  });

  it('lands on its last picture when skipped', async () => {
    const end = await run('still', () => player.skip());
    expect(end).toBe('skipped');
    expect(overlay().hidden).toBe(false);
    expect(video()!.currentTime).toBeCloseTo(DURATION, 0);
    expect(video()!.style.opacity).toBe('1');
  });

  it('clears the screen when the film cannot play, so the scene it replaced shows', async () => {
    vi.mocked(HTMLMediaElement.prototype.canPlayType).mockReturnValue('');
    const end = await run('still', () => undefined);
    expect(end).toBe('failed');
    expect(overlay().hidden).toBe(true);
  });
});

it('fades back to the game after a film that ends with a fade', async () => {
  await run('fade', () => video()!.dispatchEvent(new Event('ended')));
  expect(overlay().hidden).toBe(true);
  expect(video()).toBeNull();
});
