import { buttonFor, type Bindings } from './bindings';
import { BUTTONS, type Intents } from './intents';

/**
 * `bindings` is read on every keydown, so a rebind applies at once. A keyup releases its key code from every button,
 * so a key rebound while held still lets go.
 */
export function bindKeyboard(target: Window, intents: Intents, bindings: () => Bindings): void {
  const down = new Set<string>();

  const releaseHeld = (at: number): void => {
    for (const code of down) for (const button of BUTTONS) intents.release(button, code, at);
    down.clear();
  };

  target.addEventListener('keydown', (event) => {
    // macOS sends no keyup for a key let go while Cmd is down, so a key held into Cmd+Shift+4 would never lift.
    if (event.code === 'MetaLeft' || event.code === 'MetaRight') releaseHeld(event.timeStamp);
    const button = buttonFor(bindings(), event.code);
    if (!button || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (event.repeat) return;
    down.add(event.code);
    intents.hold(button, event.code, event.timeStamp);
  });

  target.addEventListener('keyup', (event) => {
    if (!down.delete(event.code)) return;
    for (const button of BUTTONS) intents.release(button, event.code, event.timeStamp);
  });

  // A key released while the window is unfocused or the tab is hidden never sends keyup.
  target.addEventListener('blur', (event) => {
    down.clear();
    intents.releaseAll(event.timeStamp);
  });
  target.document.addEventListener('visibilitychange', (event) => {
    if (target.document.visibilityState !== 'hidden') return;
    down.clear();
    intents.releaseAll(event.timeStamp);
  });
}
