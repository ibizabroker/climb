import { shapeOf, type Film, type FilmSlot, type Shape } from '../films/films';
import './film.css';

export const FILM_FADE_MS = 600;
/**
 * How long a film gets to start, and how long its picture may stand still, before the game gives up on it. A pause from
 * outside the game, such as a media key or unplugged headphones, counts as standing still: the game never resumes it
 * against the player's wish, and never waits on it forever.
 */
const START_TIMEOUT_MS = 8000;
/** A skip waits this long for the last picture to load, then shows what it has rather than a long black screen. */
const SEEK_TIMEOUT_MS = 1500;
const STALL_MS = 6000;
/** How far before the end a skip seeks, to land on the last picture: two frames at 60 fps. */
const LAST_FRAME_S = 0.04;

export type FilmEnd = 'ended' | 'skipped' | 'failed';

/**
 * What the screen shows once the film is over: it fades back to the game, cuts to a black the game fades in from, stays
 * black for a page about to be replaced, or keeps the film's last picture until `clear`.
 */
export type FilmAfter = 'fade' | 'cut' | 'black' | 'still';

export interface FilmRun {
  readonly after: FilmAfter;
  /** The screen is already black, as on a page a crossing just booted, so the overlay starts opaque. */
  readonly fromBlack: boolean;
  /** 0 to 1, from the sound settings. */
  readonly volume: number;
}

export interface FilmDebug {
  readonly slot: FilmSlot | null;
  readonly currentTime: number;
  readonly paused: boolean;
  readonly muted: boolean;
  readonly source: string;
}

export interface FilmPlayer {
  /** Starts loading a film so it plays at once later. A film that cannot be played here loads nothing. */
  preload: (slot: FilmSlot, film: Film) => void;
  play: (slot: FilmSlot, film: Film, run: FilmRun) => Promise<FilmEnd>;
  /** Ends the film that is playing, with its fade. A film that ends `still` dips to black and back on its last picture. */
  skip: () => void;
  /** Takes away the last picture a `still` film left on screen, at once. */
  clear: () => void;
  debug: () => FilmDebug;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));

/**
 * Moves a skipped video to its last picture. WebKit draws no picture for a seek to the very end, so it stops a few
 * frames short. A seek that never lands gives up, and shows what it has.
 */
const seekToEnd = (video: HTMLVideoElement): Promise<void> =>
  new Promise((resolve) => {
    if (!Number.isFinite(video.duration)) return resolve();
    const timer = window.setTimeout(done, SEEK_TIMEOUT_MS);
    function done(): void {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    }
    video.addEventListener('seeked', done);
    video.currentTime = Math.max(0, video.duration - LAST_FRAME_S);
  });

function unload(video: HTMLVideoElement): void {
  video.pause();
  video.remove();
  video.removeAttribute('src');
  video.load();
}

/** The cut that fits the window now. A resize during a film keeps the cut it began with. */
const shapeNow = (): Shape => shapeOf(window.innerWidth, window.innerHeight);

function loaded(film: Film, shape: Shape): HTMLVideoElement | null {
  const video = document.createElement('video');
  const source = film.sources[shape];
  if (video.canPlayType(source.type) === '') return null;
  video.preload = 'auto';
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.src = source.src;
  return video;
}

export function createFilmPlayer(root: HTMLElement, doc: Document = document): FilmPlayer {
  const overlay = doc.createElement('div');
  overlay.className = 'film';
  overlay.hidden = true;
  root.append(overlay);
  const ready = new Map<string, HTMLVideoElement>();
  const keyOf = (slot: FilmSlot, shape: Shape): string => `${shape}/${slot}`;
  let skipNow: (() => void) | null = null;
  let current: { slot: FilmSlot; video: HTMLVideoElement } | null = null;
  /** The video a `still` film left on its last picture. */
  let still: HTMLVideoElement | null = null;

  const clear = (): void => {
    if (still) unload(still);
    still = null;
    overlay.hidden = true;
  };

  const fade = (el: HTMLElement, to: number, ms: number): void => {
    el.style.setProperty('--film-fade', `${ms}ms`);
    el.style.opacity = String(to);
  };

  /** Resolves when the video can play, or rejects when it errors or takes too long. */
  const canPlay = (video: HTMLVideoElement): Promise<void> =>
    new Promise((resolve, reject) => {
      if (video.error) return reject(video.error);
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return resolve();
      const timer = window.setTimeout(() => done(() => reject(new Error('film took too long to load'))), START_TIMEOUT_MS);
      const done = (settle: () => void): void => {
        window.clearTimeout(timer);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onError);
        settle();
      };
      const onReady = (): void => done(resolve);
      const onError = (): void => done(() => reject(video.error));
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onError);
    });

  /** Starts the video with sound. A page that may not play sound yet plays it muted, and unmutes on the first press. */
  async function start(video: HTMLVideoElement, volume: number): Promise<void> {
    video.volume = volume;
    video.muted = volume === 0;
    try {
      await video.play();
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') throw error;
      video.muted = true;
      await video.play();
      const unmute = (): void => {
        video.muted = volume === 0;
        for (const type of ['pointerdown', 'keydown']) window.removeEventListener(type, unmute, true);
      };
      for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, unmute, true);
    }
  }

  /** Resolves when the picture ends, errors, stands still too long, or a skip asks for the end. */
  function watch(video: HTMLVideoElement): Promise<FilmEnd> {
    return new Promise((resolve) => {
      let last = video.currentTime;
      let since = performance.now();
      const finish = (end: FilmEnd): void => {
        window.clearInterval(poll);
        video.removeEventListener('ended', onEnded);
        video.removeEventListener('error', onError);
        doc.removeEventListener('visibilitychange', onVisible);
        skipNow = null;
        resolve(end);
      };
      const onEnded = (): void => finish('ended');
      const onError = (): void => finish('failed');
      // A hidden tab holds the film where it was, so the film resumes and not the time it missed.
      const onVisible = (): void => {
        if (doc.visibilityState === 'hidden') video.pause();
        else void video.play().catch(() => undefined);
        since = performance.now();
      };
      const poll = window.setInterval(() => {
        const at = video.currentTime;
        if (at !== last || doc.visibilityState === 'hidden') {
          last = at;
          since = performance.now();
        } else if (performance.now() - since > STALL_MS) finish('failed');
      }, 500);
      skipNow = () => finish('skipped');
      video.addEventListener('ended', onEnded);
      video.addEventListener('error', onError);
      doc.addEventListener('visibilitychange', onVisible);
    });
  }

  return {
    preload(slot, film) {
      const key = keyOf(slot, shapeNow());
      if (ready.has(key) || current?.slot === slot) return;
      const video = loaded(film, shapeNow());
      if (video) ready.set(key, video);
    },
    async play(slot, film, { after, fromBlack, volume }) {
      const shape = shapeNow();
      const video = ready.get(keyOf(slot, shape)) ?? loaded(film, shape);
      ready.delete(keyOf(slot, shape));
      overlay.classList.toggle('film--wide', shape === 'wide');
      overlay.hidden = false;
      void overlay.offsetWidth;
      fade(overlay, 1, fromBlack ? 0 : FILM_FADE_MS);
      let end: FilmEnd = 'failed';
      if (video) {
        current = { slot, video };
        video.style.opacity = '0';
        overlay.append(video);
        try {
          await Promise.all([canPlay(video), wait(fromBlack ? 0 : FILM_FADE_MS)]);
          await start(video, volume);
          fade(video, 1, FILM_FADE_MS);
          end = await watch(video);
        } catch {
          end = 'failed';
        }
        const holds = after === 'still' && end !== 'failed';
        if (!holds || end === 'skipped') {
          fade(video, 0, FILM_FADE_MS);
          await wait(FILM_FADE_MS);
        }
        current = null;
        if (holds) {
          video.pause();
          if (end === 'skipped') {
            await seekToEnd(video);
            fade(video, 1, FILM_FADE_MS);
          }
          still = video;
          return end;
        }
        unload(video);
      }
      if (after === 'cut') overlay.hidden = true;
      // A failed film clears the screen whatever it was asked to hold, so the game goes on as if no film had played.
      else if (after === 'fade' || end === 'failed') {
        fade(overlay, 0, FILM_FADE_MS);
        await wait(FILM_FADE_MS);
        overlay.hidden = true;
      }
      return end;
    },
    skip: () => skipNow?.(),
    clear,
    debug: () => ({
      slot: current?.slot ?? null,
      currentTime: current?.video.currentTime ?? 0,
      paused: current?.video.paused ?? true,
      muted: current?.video.muted ?? true,
      source: current?.video.currentSrc ?? '',
    }),
  };
}
