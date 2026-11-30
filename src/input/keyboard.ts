import type { Button, Intents } from './intents';

const BINDINGS: Readonly<Record<string, Button>> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  KeyZ: 'jump',
  KeyX: 'dash',
  ShiftLeft: 'dash',
};

export function bindKeyboard(target: Window, intents: Intents): void {
  target.addEventListener('keydown', (event) => {
    const button = BINDINGS[event.code];
    if (!button || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const isAutoRepeat = event.repeat;
    if (!isAutoRepeat) intents.hold(button, event.code, event.timeStamp);
  });

  target.addEventListener('keyup', (event) => {
    const button = BINDINGS[event.code];
    if (button) intents.release(button, event.code, event.timeStamp);
  });

  // A key released while the window is unfocused or the tab is hidden never sends keyup.
  target.addEventListener('blur', (event) => intents.releaseAll(event.timeStamp));
  target.document.addEventListener('visibilitychange', (event) => {
    if (target.document.visibilityState === 'hidden') intents.releaseAll(event.timeStamp);
  });
}
