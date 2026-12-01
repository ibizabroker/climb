import { buttonFor, type Bindings } from './bindings';
import type { Intents } from './intents';

/** `bindings` is read on every key, so a rebind applies at once. */
export function bindKeyboard(target: Window, intents: Intents, bindings: () => Bindings): void {
  target.addEventListener('keydown', (event) => {
    const button = buttonFor(bindings(), event.code);
    if (!button || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const isAutoRepeat = event.repeat;
    if (!isAutoRepeat) intents.hold(button, event.code, event.timeStamp);
  });

  target.addEventListener('keyup', (event) => {
    const button = buttonFor(bindings(), event.code);
    if (button) intents.release(button, event.code, event.timeStamp);
  });

  // A key released while the window is unfocused or the tab is hidden never sends keyup.
  target.addEventListener('blur', (event) => intents.releaseAll(event.timeStamp));
  target.document.addEventListener('visibilitychange', (event) => {
    if (target.document.visibilityState === 'hidden') intents.releaseAll(event.timeStamp);
  });
}
