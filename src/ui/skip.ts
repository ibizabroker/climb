import './skip.css';

/** How long a press must hold, so the presses that end a climb never cost its ending. It matches `skip-fill` in skip.css. */
export const SKIP_HOLD_MS = 900;

/** Holding any key or a finger while `offered` fills a small ring, then runs `onSkip`. Any press shows the ring. */
export function createHoldToSkip(root: HTMLElement, offered: () => boolean, onSkip: () => void): void {
  const ring = document.createElement('div');
  ring.className = 'skip';
  ring.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><circle cx="12" cy="12" r="9"/><circle class="skip-fill" cx="12" cy="12" r="9" pathLength="1"/><path d="M9 8.5l4 3.5-4 3.5M14 8.5v7"/></svg>';
  ring.hidden = true;
  root.append(ring);
  let timer = 0;

  const start = (event: Event): void => {
    if (!offered() || (event instanceof KeyboardEvent && event.repeat)) return;
    window.clearTimeout(timer);
    ring.hidden = true;
    void ring.offsetWidth;
    ring.hidden = false;
    timer = window.setTimeout(() => {
      ring.hidden = true;
      if (offered()) onSkip();
    }, SKIP_HOLD_MS);
  };
  const stop = (): void => {
    window.clearTimeout(timer);
    ring.hidden = true;
  };
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, start, { capture: true });
  for (const type of ['keyup', 'pointerup', 'pointercancel', 'blur']) window.addEventListener(type, stop, { capture: true });
}
