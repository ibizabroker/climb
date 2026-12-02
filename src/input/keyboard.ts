import { buttonFor, type Bindings } from './bindings';
import { BUTTONS, type Button, type Intents } from './intents';

/**
 * `bindings` is read on every keydown, so a rebind applies at once. A keyup releases its key code from every button,
 * so a key rebound while held still lets go.
 */
export function bindKeyboard(target: Window, intents: Intents, bindings: () => Bindings): void {
  const down = new Set<string>();

  const releaseCode = (code: string, at: number): void => {
    for (const button of BUTTONS) intents.release(button, code, at);
  };
  const isDirection = (button: Button | undefined): boolean => button === 'left' || button === 'right';
  const releaseDirections = (at: number): void => {
    for (const code of down) {
      if (!isDirection(buttonFor(bindings(), code))) continue;
      releaseCode(code, at);
      down.delete(code);
    }
  };

  target.addEventListener('keydown', (event) => {
    // macOS sends no keyup for a key let go while Cmd is down, so a direction held into Cmd+Shift+4 would walk on. A
    // jump keeps its arc: if its keyup is lost, its next press lets go of it.
    if (event.key === 'Meta') releaseDirections(event.timeStamp);
    const button = buttonFor(bindings(), event.code);
    if (!button || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    // A repeat proves a key is down, so a direction whose hold was dropped picks up again. Jump and dash wait for a press.
    if (event.repeat && !isDirection(button)) return;
    // A fresh press of a key still down means its keyup never came, so it lets go first and the press counts.
    if (!event.repeat && down.has(event.code)) releaseCode(event.code, event.timeStamp);
    down.add(event.code);
    intents.hold(button, event.code, event.timeStamp);
  });

  target.addEventListener('keyup', (event) => {
    if (down.delete(event.code)) releaseCode(event.code, event.timeStamp);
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
